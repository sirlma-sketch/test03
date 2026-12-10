import { AlertCircle, CheckCircle2, Layers, Loader2, RotateCcw } from 'lucide-react';
import {
  DEPTH_FILTER_OPTIONS,
  MIN_MAGNITUDE_OPTIONS,
  PERIOD_OPTIONS,
  getDepthFilterLabel,
  getPeriodInfo,
  type DepthFilter,
  type TimePeriod,
} from '../utils/usgs';
import {
  PLATE_KIND_ORDER,
  getPlateStyle,
  type PlateBoundaryKind,
} from '../utils/plates';

export type PlateLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface FilterBarProps {
  period: TimePeriod;
  minMagnitude: number;
  depthFilter: DepthFilter;
  filteredCount: number;
  hasLoadedData: boolean;
  isError: boolean;
  isLoading: boolean;
  platesEnabled: boolean;
  plateStatus: PlateLoadStatus;
  plateFeatureCount: number;
  plateErrorMessage: string | null;
  visiblePlateKinds: Record<PlateBoundaryKind, boolean>;
  onPeriodChange: (period: TimePeriod) => void;
  onMinMagnitudeChange: (minMag: number) => void;
  onDepthFilterChange: (depthFilter: DepthFilter) => void;
  onResetFilters: () => void;
  onTogglePlates: () => void;
  onRetryPlates: () => void;
  onTogglePlateKind: (kind: PlateBoundaryKind) => void;
}

export function FilterBar({
  period,
  minMagnitude,
  depthFilter,
  filteredCount,
  hasLoadedData,
  isError,
  isLoading,
  platesEnabled,
  plateStatus,
  plateFeatureCount,
  plateErrorMessage,
  visiblePlateKinds,
  onPeriodChange,
  onMinMagnitudeChange,
  onDepthFilterChange,
  onResetFilters,
  onTogglePlates,
  onRetryPlates,
  onTogglePlateKind,
}: FilterBarProps) {
  const activePeriod = getPeriodInfo(period);
  const activeDepthLabel = getDepthFilterLabel(depthFilter);

  return (
    <section
      aria-label="지진 검색 조건 및 판 경계 설정"
      className="rounded-xl border border-slate-200 bg-white px-4 py-4 sm:px-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid gap-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end lg:gap-5">
          <div className="sm:col-span-2 lg:col-span-1">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              기간 선택
            </span>
            <div
              role="group"
              aria-label="기간 선택"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
            >
              {PERIOD_OPTIONS.map((option) => {
                const isActive = option.value === period;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onPeriodChange(option.value)}
                    className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:text-sm ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="min-magnitude-select"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              최소 규모
            </label>
            <select
              id="min-magnitude-select"
              value={minMagnitude.toFixed(1)}
              onChange={(event) => onMinMagnitudeChange(Number(event.target.value))}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:w-40"
            >
              {MIN_MAGNITUDE_OPTIONS.map((mag) => (
                <option key={mag} value={mag.toFixed(1)}>
                  규모 {mag.toFixed(1)} 이상
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="depth-filter-select"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              깊이 구간
            </label>
            <select
              id="depth-filter-select"
              value={depthFilter}
              onChange={(event) =>
                onDepthFilterChange(event.target.value as DepthFilter)
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:w-44"
            >
              {DEPTH_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors duration-150 hover:border-sky-600 hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            <RotateCcw className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <span>조건 초기화</span>
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-1 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:text-sm">
        <div>
          <span>현재 조건: </span>
          <strong className="font-medium text-slate-900">
            {activePeriod.label}
          </strong>
          <span aria-hidden="true" className="mx-1.5 text-slate-300">
            ·
          </span>
          <strong className="font-mono-tabular font-medium text-slate-900">
            규모 {minMagnitude.toFixed(1)} 이상
          </strong>
          <span aria-hidden="true" className="mx-1.5 text-slate-300">
            ·
          </span>
          <strong className="font-medium text-slate-900">
            깊이 {activeDepthLabel}
          </strong>
        </div>

        <div>
          {isLoading ? (
            <span className="text-sky-700">선택한 기간의 자료를 불러오는 중...</span>
          ) : isError ? (
            <span className="text-red-700">
              자료를 불러오지 못해 조건별 지진 수를 계산할 수 없습니다.
            </span>
          ) : hasLoadedData ? (
            <span>
              조건 전체 지진 수{' '}
              <strong className="font-mono-tabular font-semibold text-slate-900">
                {filteredCount}건
              </strong>
              <span className="ml-1.5 text-xs text-slate-500">
                (현재 지도 화면 안쪽이 아니라 선택한 기간·규모·깊이 조건 전체 기준)
              </span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 border-t border-slate-200 pt-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-pressed={platesEnabled}
              onClick={onTogglePlates}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:text-sm ${
                platesEnabled
                  ? 'border-sky-700 bg-sky-50 text-sky-900 hover:bg-sky-100'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-sky-600 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-4 w-4 text-sky-700" aria-hidden="true" />
              <span>판 경계 표시: {platesEnabled ? '켜짐' : '끄기(꺼짐)'}</span>
            </button>

            <div className="text-xs text-slate-600 sm:text-sm">
              {!platesEnabled && plateStatus !== 'error' && (
                <span>판 경계를 켜면 경계 종류별 선택이 열립니다.</span>
              )}
              {platesEnabled && plateStatus === 'loading' && (
                <span className="inline-flex items-center gap-1.5 font-medium text-sky-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>USGS 판 경계 자료를 불러오는 중...</span>
                </span>
              )}
              {platesEnabled && plateStatus === 'ready' && (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    판 경계 표시 중 (총{' '}
                    <strong className="font-mono-tabular">{plateFeatureCount}</strong>
                    개 구간)
                  </span>
                </span>
              )}
              {plateStatus === 'error' && (
                <span className="inline-flex flex-wrap items-center gap-2 font-medium text-red-700">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {plateErrorMessage ?? '판 경계 자료를 불러오지 못했습니다.'}
                  </span>
                  <button
                    type="button"
                    onClick={onRetryPlates}
                    className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    다시 시도
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>

        {platesEnabled && (
          <div
            role="group"
            aria-label="판 경계 종류별 표시 선택"
            className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2.5"
          >
            <span className="text-xs font-semibold text-slate-700">
              경계 종류 선택:
            </span>
            {PLATE_KIND_ORDER.map((kind) => {
              const style = getPlateStyle(kind);
              const checked = visiblePlateKinds[kind];
              return (
                <label
                  key={kind}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-slate-300"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onTogglePlateKind(kind)}
                    className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                  />
                  <svg
                    width="24"
                    height="10"
                    viewBox="0 0 24 10"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <line
                      x1="1"
                      y1="5"
                      x2="23"
                      y2="5"
                      stroke={style.color}
                      strokeWidth="2.5"
                      strokeDasharray={style.dashArray}
                      strokeOpacity={style.opacity}
                    />
                  </svg>
                  <span className="whitespace-nowrap">{style.labelKo}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
