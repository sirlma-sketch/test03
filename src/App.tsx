import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  ExternalLink,
  Info,
  Loader2,
  LocateFixed,
  RefreshCw,
} from 'lucide-react';
import { FilterBar, type PlateLoadStatus } from './components/FilterBar';
import { MapLegend } from './components/MapLegend';
import { WorldMap, type MapViewState, type WorldMapHandle } from './components/WorldMap';
import {
  DEFAULT_DEPTH_FILTER,
  DEFAULT_MIN_MAGNITUDE,
  DEFAULT_PERIOD,
  filterEarthquakes,
  formatDepthKm,
  formatKstDateTime,
  formatMagnitude,
  getDepthCategory,
  getDepthFilterLabel,
  getMaxValidMagnitude,
  getPeriodInfo,
  parseUsgsGeoJson,
  type DepthFilter,
  type EarthquakeItem,
  type TimePeriod,
} from './utils/usgs';
import {
  PLATE_SERVICE_OFFICIAL_URL,
  fetchAllPlateBoundaries,
  type PlateBoundaryKind,
  type PlateFeatureCollection,
} from './utils/plates';

const INITIAL_CENTER: [number, number] = [20, 0];
const INITIAL_ZOOM = 2;
const CACHE_TTL_MS = 3 * 60 * 1000;

type FetchStatus = 'loading' | 'ready' | 'error';

interface CachedPeriodData {
  earthquakes: EarthquakeItem[];
  excludedInvalidCount: number;
  generatedAtMs: number | null;
  fetchedAtMs: number;
}

interface InFlightRequest {
  period: TimePeriod;
  seq: number;
  controller: AbortController;
}

const DEFAULT_VISIBLE_PLATE_KINDS: Record<PlateBoundaryKind, boolean> = {
  convergent: true,
  divergent: true,
  transform: true,
  other: true,
};

export default function App() {
  const mapHandleRef = useRef<WorldMapHandle | null>(null);
  const periodCacheRef = useRef<Partial<Record<TimePeriod, CachedPeriodData>>>({});
  const inFlightRef = useRef<InFlightRequest | null>(null);
  const requestSeqRef = useRef(0);
  const activePeriodRef = useRef<TimePeriod>(DEFAULT_PERIOD);

  const plateAbortRef = useRef<AbortController | null>(null);
  const plateFetchingRef = useRef(false);

  const [viewState, setViewState] = useState<MapViewState>({
    lat: INITIAL_CENTER[0],
    lng: INITIAL_CENTER[1],
    zoom: INITIAL_ZOOM,
  });

  const [period, setPeriod] = useState<TimePeriod>(DEFAULT_PERIOD);
  const [minMagnitude, setMinMagnitude] = useState<number>(DEFAULT_MIN_MAGNITUDE);
  const [depthFilter, setDepthFilter] = useState<DepthFilter>(DEFAULT_DEPTH_FILTER);

  const [fetchStatus, setFetchStatus] = useState<FetchStatus>('loading');
  const [rawEarthquakes, setRawEarthquakes] = useState<EarthquakeItem[]>([]);
  const [excludedInvalidCount, setExcludedInvalidCount] = useState(0);
  const [generatedAtMs, setGeneratedAtMs] = useState<number | null>(null);
  const [lastFetchedAtMs, setLastFetchedAtMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedEarthquake, setSelectedEarthquake] = useState<EarthquakeItem | null>(
    null,
  );

  // Plate boundary state (default OFF; loaded lazily on first enable and cached thereafter)
  const [platesEnabled, setPlatesEnabled] = useState(false);
  const [visiblePlateKinds, setVisiblePlateKinds] = useState<
    Record<PlateBoundaryKind, boolean>
  >(DEFAULT_VISIBLE_PLATE_KINDS);
  const [plateStatus, setPlateStatus] = useState<PlateLoadStatus>('idle');
  const [plateData, setPlateData] = useState<PlateFeatureCollection | null>(null);
  const [plateFeatureCount, setPlateFeatureCount] = useState(0);
  const [platePageCount, setPlatePageCount] = useState(0);
  const [plateErrorMessage, setPlateErrorMessage] = useState<string | null>(null);

  const loadPeriodData = useCallback(
    async (targetPeriod: TimePeriod, options?: { forceRefresh?: boolean }) => {
      const forceRefresh = options?.forceRefresh ?? false;

      if (inFlightRef.current && inFlightRef.current.period === targetPeriod) {
        return;
      }

      if (inFlightRef.current && inFlightRef.current.period !== targetPeriod) {
        inFlightRef.current.controller.abort();
        inFlightRef.current = null;
      }

      if (!forceRefresh) {
        const cached = periodCacheRef.current[targetPeriod];
        if (cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
          requestSeqRef.current += 1;
          setRawEarthquakes(cached.earthquakes);
          setExcludedInvalidCount(cached.excludedInvalidCount);
          setGeneratedAtMs(cached.generatedAtMs);
          setLastFetchedAtMs(cached.fetchedAtMs);
          setErrorMessage(null);
          setFetchStatus('ready');
          return;
        }
      }

      const seq = ++requestSeqRef.current;
      const controller = new AbortController();
      inFlightRef.current = {
        period: targetPeriod,
        seq,
        controller,
      };

      setFetchStatus('loading');
      setErrorMessage(null);

      try {
        const periodInfo = getPeriodInfo(targetPeriod);
        const response = await fetch(periodInfo.url, {
          method: 'GET',
          headers: {
            Accept: 'application/geo+json, application/json',
          },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const rawJson: unknown = await response.json();
        if (
          controller.signal.aborted ||
          seq !== requestSeqRef.current ||
          activePeriodRef.current !== targetPeriod
        ) {
          return;
        }

        const parsed = parseUsgsGeoJson(rawJson);
        const fetchedAtMs = Date.now();

        periodCacheRef.current[targetPeriod] = {
          earthquakes: parsed.earthquakes,
          excludedInvalidCount: parsed.excludedInvalidCount,
          generatedAtMs: parsed.generatedAtMs,
          fetchedAtMs,
        };

        setRawEarthquakes(parsed.earthquakes);
        setExcludedInvalidCount(parsed.excludedInvalidCount);
        setGeneratedAtMs(parsed.generatedAtMs);
        setLastFetchedAtMs(fetchedAtMs);
        setFetchStatus('ready');
      } catch (error) {
        if (
          controller.signal.aborted ||
          seq !== requestSeqRef.current ||
          activePeriodRef.current !== targetPeriod
        ) {
          return;
        }

        delete periodCacheRef.current[targetPeriod];
        setRawEarthquakes([]);
        setExcludedInvalidCount(0);
        setGeneratedAtMs(null);
        setSelectedEarthquake(null);
        setFetchStatus('error');
        setErrorMessage(
          error instanceof Error && error.message.startsWith('HTTP ')
            ? `USGS 서버 응답 오류가 발생했습니다 (${error.message}). 잠시 후 다시 시도해 주세요.`
            : '네트워크 연결 또는 데이터 형식 문제로 USGS 지진 데이터를 불러오지 못했습니다.',
        );
      } finally {
        if (inFlightRef.current?.seq === seq) {
          inFlightRef.current = null;
        }
      }
    },
    [],
  );

  const loadPlateBoundaries = useCallback(async () => {
    if (plateFetchingRef.current) return;

    plateAbortRef.current?.abort();
    const controller = new AbortController();
    plateAbortRef.current = controller;
    plateFetchingRef.current = true;
    setPlateStatus('loading');
    setPlateErrorMessage(null);

    try {
      const result = await fetchAllPlateBoundaries(controller.signal);
      if (controller.signal.aborted) return;

      setPlateData(result.featureCollection);
      setPlateFeatureCount(result.featureCount);
      setPlatePageCount(result.pageCount);
      setPlateStatus('ready');
    } catch (error) {
      if (controller.signal.aborted) return;

      setPlateData(null);
      setPlateFeatureCount(0);
      setPlatePageCount(0);
      setPlateStatus('error');
      setPlateErrorMessage(
        error instanceof Error && error.message
          ? `USGS 판 경계 자료를 불러오지 못했습니다 (${error.message}). 기존 지진 지도와 필터는 계속 사용할 수 있습니다.`
          : 'USGS 판 경계 자료를 불러오지 못했습니다. 기존 지진 지도와 필터는 계속 사용할 수 있습니다.',
      );
    } finally {
      if (!controller.signal.aborted) {
        plateFetchingRef.current = false;
      }
    }
  }, []);

  useEffect(() => {
    activePeriodRef.current = DEFAULT_PERIOD;
    void loadPeriodData(DEFAULT_PERIOD);

    return () => {
      if (inFlightRef.current) {
        inFlightRef.current.controller.abort();
        inFlightRef.current = null;
      }
      if (plateAbortRef.current) {
        plateAbortRef.current.abort();
        plateAbortRef.current = null;
        plateFetchingRef.current = false;
      }
    };
  }, [loadPeriodData]);

  const filteredEarthquakes = useMemo(() => {
    if (fetchStatus !== 'ready') return [];
    return filterEarthquakes(rawEarthquakes, minMagnitude, depthFilter);
  }, [fetchStatus, rawEarthquakes, minMagnitude, depthFilter]);

  const visibleSelectedEarthquake = useMemo(() => {
    if (!selectedEarthquake) return null;
    return (
      filteredEarthquakes.find((item) => item.id === selectedEarthquake.id) ?? null
    );
  }, [selectedEarthquake, filteredEarthquakes]);

  const maxValidMagnitude = useMemo(
    () => getMaxValidMagnitude(filteredEarthquakes),
    [filteredEarthquakes],
  );

  const handleViewChange = useCallback((nextView: MapViewState) => {
    setViewState(nextView);
  }, []);

  const handleSelectEarthquake = useCallback((eq: EarthquakeItem) => {
    setSelectedEarthquake(eq);
  }, []);

  const handleResetView = () => {
    mapHandleRef.current?.resetView();
  };

  const handlePeriodChange = (nextPeriod: TimePeriod) => {
    activePeriodRef.current = nextPeriod;
    setPeriod(nextPeriod);
    void loadPeriodData(nextPeriod);
  };

  const handleManualRefresh = () => {
    void loadPeriodData(activePeriodRef.current, { forceRefresh: true });
  };

  const handleResetFilters = () => {
    setMinMagnitude(DEFAULT_MIN_MAGNITUDE);
    setDepthFilter(DEFAULT_DEPTH_FILTER);
    if (activePeriodRef.current !== DEFAULT_PERIOD) {
      activePeriodRef.current = DEFAULT_PERIOD;
      setPeriod(DEFAULT_PERIOD);
      void loadPeriodData(DEFAULT_PERIOD);
    }
  };

  const handleTogglePlates = () => {
    const nextEnabled = !platesEnabled;
    setPlatesEnabled(nextEnabled);

    if (nextEnabled && plateData === null && plateStatus !== 'loading') {
      void loadPlateBoundaries();
    }
  };

  const handleRetryPlates = () => {
    setPlatesEnabled(true);
    void loadPlateBoundaries();
  };

  const handleTogglePlateKind = (kind: PlateBoundaryKind) => {
    setVisiblePlateKinds((prev) => ({
      ...prev,
      [kind]: !prev[kind],
    }));
  };

  const isLoading = fetchStatus === 'loading';
  const isError = fetchStatus === 'error';
  const isEmpty = fetchStatus === 'ready' && filteredEarthquakes.length === 0;
  const activePeriodInfo = getPeriodInfo(period);
  const activeDepthLabel = getDepthFilterLabel(depthFilter);
  const selectedDepthInfo = visibleSelectedEarthquake
    ? getDepthCategory(visibleSelectedEarthquake.depthKm)
    : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="mb-2 text-sm font-medium text-sky-700">
              <span>중학교 과학</span>
              <span aria-hidden="true" className="mx-2 text-slate-300">
                ·
              </span>
              <span>USGS {activePeriodInfo.label} · 규모 2.5 이상 자료</span>
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance] sm:text-3xl">
              지구는 지금 어디서 흔들릴까?
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
              미국 지질조사국(USGS)에서 제공하는 규모 2.5 이상 지진 관측 자료를
              기간·규모·깊이 조건으로 살펴보고, 필요할 때 USGS 판 경계 레이어를 함께 겹쳐
              비교해 보세요.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isLoading}
              aria-busy={isLoading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-sky-700 bg-sky-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors duration-150 hover:bg-sky-800 disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isLoading ? '불러오는 중...' : '데이터 새로고침'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors duration-150 hover:border-sky-600 hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              <LocateFixed className="h-4 w-4 text-sky-700" aria-hidden="true" />
              <span>처음 위치로</span>
            </button>
          </div>
        </header>

        <main className="flex-1 space-y-5">
          <FilterBar
            period={period}
            minMagnitude={minMagnitude}
            depthFilter={depthFilter}
            filteredCount={filteredEarthquakes.length}
            hasLoadedData={fetchStatus === 'ready'}
            isError={isError}
            isLoading={isLoading}
            platesEnabled={platesEnabled}
            plateStatus={plateStatus}
            plateFeatureCount={plateFeatureCount}
            plateErrorMessage={plateErrorMessage}
            visiblePlateKinds={visiblePlateKinds}
            onPeriodChange={handlePeriodChange}
            onMinMagnitudeChange={setMinMagnitude}
            onDepthFilterChange={setDepthFilter}
            onResetFilters={handleResetFilters}
            onTogglePlates={handleTogglePlates}
            onRetryPlates={handleRetryPlates}
            onTogglePlateKind={handleTogglePlateKind}
          />

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-stretch">
            <section
              aria-label="세계 지도"
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Compass className="h-4 w-4 text-sky-700" aria-hidden="true" />
                  <span>세계 지도 보기</span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 sm:text-sm">
                  <span>
                    중심 좌표{' '}
                    <strong className="font-mono-tabular font-medium text-slate-900">
                      {viewState.lat.toFixed(2)}°, {viewState.lng.toFixed(2)}°
                    </strong>
                  </span>
                  <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
                    |
                  </span>
                  <span>
                    확대 수준{' '}
                    <strong className="font-mono-tabular font-medium text-slate-900">
                      {viewState.zoom} / 18
                    </strong>
                  </span>
                </div>
              </div>

              <WorldMap
                ref={mapHandleRef}
                initialCenter={INITIAL_CENTER}
                initialZoom={INITIAL_ZOOM}
                earthquakes={filteredEarthquakes}
                plateData={plateData}
                platesEnabled={platesEnabled}
                visiblePlateKinds={visiblePlateKinds}
                onViewChange={handleViewChange}
                onSelectEarthquake={handleSelectEarthquake}
              />

              <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 sm:px-5">
                <span>지진 원 · 판 경계 클릭: 상세 정보 보기</span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span>드래그: 지도 이동</span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span>마우스 휠 / + − 버튼 / 핀치: 확대 및 축소</span>
              </div>
            </section>

            <MapLegend />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section
              aria-label="선택한 지진 정보"
              className="rounded-xl border border-slate-200 bg-white px-4 py-4 sm:px-6 sm:py-5"
            >
              <h2 className="text-sm font-semibold text-slate-900">선택한 지진 정보</h2>

              {visibleSelectedEarthquake && selectedDepthInfo ? (
                <dl className="mt-3 divide-y divide-slate-100 text-sm">
                  <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                    <dt className="text-slate-500 shrink-0">위치 설명</dt>
                    <dd className="font-medium text-slate-900 sm:text-right">
                      {visibleSelectedEarthquake.place ?? '위치 설명 없음'}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                    <dt className="text-slate-500 shrink-0">규모</dt>
                    <dd className="font-mono-tabular font-medium text-slate-900 sm:text-right">
                      {formatMagnitude(visibleSelectedEarthquake.mag)}
                      {visibleSelectedEarthquake.mag !== null &&
                      visibleSelectedEarthquake.magType
                        ? ` (규모 종류: ${visibleSelectedEarthquake.magType})`
                        : ''}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                    <dt className="text-slate-500 shrink-0">깊이 및 구간</dt>
                    <dd className="sm:text-right">
                      <span className="font-mono-tabular font-medium text-slate-900">
                        {formatDepthKm(visibleSelectedEarthquake.depthKm)}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span className="font-medium text-slate-800">
                        {selectedDepthInfo.label}
                      </span>
                      {visibleSelectedEarthquake.depthKm !== null &&
                        visibleSelectedEarthquake.depthKm < 0 && (
                          <p className="mt-1 text-xs text-slate-500">
                            참고: 음수 깊이는 기준면 설정이나 위치 추정값과 관련될 수 있습니다.
                          </p>
                        )}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                    <dt className="text-slate-500 shrink-0">발생 시각</dt>
                    <dd className="font-mono-tabular font-medium text-slate-900 sm:text-right">
                      {formatKstDateTime(visibleSelectedEarthquake.timeMs)}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-1 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <dt className="text-slate-500 shrink-0">상세 자료</dt>
                    <dd className="sm:text-right">
                      {visibleSelectedEarthquake.usgsUrl ? (
                        <a
                          href={visibleSelectedEarthquake.usgsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-sky-700 underline underline-offset-2 hover:text-sky-900"
                        >
                          <span>USGS 상세 페이지 열기</span>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-slate-500">
                          유효한 USGS 상세 페이지 링크가 없습니다.
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  {isError
                    ? '데이터를 불러오지 못해 표시할 지진 정보가 없습니다.'
                    : isEmpty
                      ? '현재 조건에 맞는 지진이 없습니다. 기간을 늘리거나 최소 규모를 낮춰 보세요.'
                      : '지도 위의 지진 원을 누르면 위치 설명, 규모, 깊이, 발생 시각(한국시간 KST), USGS 상세 페이지 링크를 볼 수 있습니다.'}
                </p>
              )}
            </section>

            <section
              aria-label="데이터 상태"
              className="rounded-xl border border-slate-200 bg-white px-4 py-4 sm:px-6 sm:py-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-slate-900">데이터 연결 상태</h2>
                {isLoading && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>지진 자료 불러오는 중</span>
                  </span>
                )}
                {fetchStatus === 'ready' && !isEmpty && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>지진 자료 수신 완료</span>
                  </span>
                )}
                {isEmpty && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>지진 결과 0건</span>
                  </span>
                )}
                {isError && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>지진 자료 연결 실패</span>
                  </span>
                )}
              </div>

              <div className="mt-3 text-sm leading-relaxed">
                {isLoading && (
                  <p className="text-slate-700">
                    USGS {activePeriodInfo.label} · 규모 2.5 이상 지진 자료를 불러오는 중입니다.
                  </p>
                )}
                {fetchStatus === 'ready' && !isEmpty && (
                  <p className="text-slate-700">
                    현재 조건({activePeriodInfo.label} · 규모 {minMagnitude.toFixed(1)} 이상 · 깊이{' '}
                    {activeDepthLabel}) 전체에 해당하는 지진은{' '}
                    <strong className="font-mono-tabular font-semibold text-slate-900">
                      {filteredEarthquakes.length}건
                    </strong>
                    입니다. (수신된 유효 지진 총 {rawEarthquakes.length}건, 좌표 이상 제외{' '}
                    {excludedInvalidCount}건)
                  </p>
                )}
                {isEmpty && (
                  <p className="text-amber-800">
                    현재 조건에 맞는 지진이 없습니다. 기간을 늘리거나 최소 규모를 낮춰 보세요.
                    {excludedInvalidCount > 0
                      ? ` (좌표 이상으로 제외된 항목: ${excludedInvalidCount}건)`
                      : ''}
                  </p>
                )}
                {isError && (
                  <p className="text-red-700">
                    {errorMessage ??
                      '네트워크 오류로 USGS 지진 데이터를 불러오지 못했습니다.'}
                  </p>
                )}
              </div>

              <dl className="mt-4 divide-y divide-slate-100 border-t border-slate-100 text-xs sm:text-sm">
                <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-slate-500 shrink-0">조건 내 유효한 규모 최댓값</dt>
                  <dd className="font-mono-tabular font-medium text-slate-900 sm:text-right">
                    {isError ? '데이터 없음' : formatMagnitude(maxValidMagnitude)}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-slate-500 shrink-0">USGS 데이터 생성 시각</dt>
                  <dd className="font-mono-tabular font-medium text-slate-900 sm:text-right">
                    {generatedAtMs !== null
                      ? formatKstDateTime(generatedAtMs)
                      : '정보 없음'}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-slate-500 shrink-0">앱에서 마지막으로 받은 시각</dt>
                  <dd className="font-mono-tabular font-medium text-slate-900 sm:text-right">
                    {lastFetchedAtMs !== null
                      ? formatKstDateTime(lastFetchedAtMs)
                      : '아직 수신 기록 없음'}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 pt-2 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-slate-500 shrink-0">판 경계 레이어 상태</dt>
                  <dd className="font-medium sm:text-right">
                    {plateStatus === 'idle' && (
                      <span className="text-slate-600">끄기(꺼짐 · 기본 상태)</span>
                    )}
                    {plateStatus === 'loading' && (
                      <span className="text-sky-700">판 경계 자료 불러오는 중...</span>
                    )}
                    {plateStatus === 'ready' && (
                      <span className="text-slate-900">
                        {platesEnabled ? '켜짐' : '끄기(보관된 레이어 유지)'} ·{' '}
                        <span className="font-mono-tabular">{plateFeatureCount}</span>개 구간
                        {platePageCount > 1
                          ? ` (${platePageCount}페이지 전체 수신)`
                          : ''}
                      </span>
                    )}
                    {plateStatus === 'error' && (
                      <span className="text-red-700">
                        불러오기 실패 (지진 지도는 정상 작동)
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </main>

        <footer className="mt-8 flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500 lg:flex-row lg:items-center lg:justify-between">
          <p>지구는 지금 어디서 흔들릴까? · USGS {activePeriodInfo.label} · 규모 2.5 이상 자료</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              배경 지도:{' '}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-700 underline underline-offset-2 hover:text-sky-900"
              >
                © OpenStreetMap contributors
              </a>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              판 경계:{' '}
              <a
                href={PLATE_SERVICE_OFFICIAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-700 underline underline-offset-2 hover:text-sky-900"
              >
                USGS Tectonic Plate Boundaries
              </a>{' '}
              (원자료: Peter Bird, 2003)
            </span>
          </p>
        </footer>
      </div>
    </div>
  );
}
