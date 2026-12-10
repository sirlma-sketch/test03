export type TimePeriod = 'day' | 'week' | 'month';

export type DepthFilter =
  | 'all'
  | 'shallow'
  | 'intermediate'
  | 'deep'
  | 'unknown';

export const PERIOD_OPTIONS: Array<{
  value: TimePeriod;
  label: string;
  url: string;
}> = [
  {
    value: 'day',
    label: '최근 24시간',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
  },
  {
    value: 'week',
    label: '최근 7일',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson',
  },
  {
    value: 'month',
    label: '최근 30일',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_month.geojson',
  },
];

export const MIN_MAGNITUDE_OPTIONS: number[] = [
  2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0,
];

export const DEPTH_FILTER_OPTIONS: Array<{
  value: DepthFilter;
  label: string;
}> = [
  { value: 'all', label: '전체' },
  { value: 'shallow', label: '70km 미만' },
  { value: 'intermediate', label: '70~300km 미만' },
  { value: 'deep', label: '300km 이상' },
  { value: 'unknown', label: '정보 없음' },
];

export const DEFAULT_PERIOD: TimePeriod = 'week';
export const DEFAULT_MIN_MAGNITUDE = 2.5;
export const DEFAULT_DEPTH_FILTER: DepthFilter = 'all';

export function getPeriodInfo(period: TimePeriod): {
  value: TimePeriod;
  label: string;
  url: string;
} {
  return (
    PERIOD_OPTIONS.find((option) => option.value === period) ?? PERIOD_OPTIONS[1]
  );
}

export function getDepthFilterLabel(depthFilter: DepthFilter): string {
  return (
    DEPTH_FILTER_OPTIONS.find((option) => option.value === depthFilter)?.label ??
    '전체'
  );
}

export interface EarthquakeItem {
  id: string;
  lat: number;
  lng: number;
  depthKm: number | null;
  mag: number | null;
  magType: string | null;
  place: string | null;
  timeMs: number | null;
  usgsUrl: string | null;
}

export interface UsgsParseResult {
  earthquakes: EarthquakeItem[];
  excludedInvalidCount: number;
  generatedAtMs: number | null;
}

export interface DepthCategoryInfo {
  label: string;
  fillColor: string;
  strokeColor: string;
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function matchesDepthFilter(
  depthKm: number | null,
  depthFilter: DepthFilter,
): boolean {
  if (depthFilter === 'all') return true;
  if (depthFilter === 'unknown') return depthKm === null;
  if (!isFiniteNumber(depthKm)) return false;

  if (depthFilter === 'shallow') return depthKm < 70;
  if (depthFilter === 'intermediate') return depthKm >= 70 && depthKm < 300;
  return depthKm >= 300;
}

export function filterEarthquakes(
  earthquakes: EarthquakeItem[],
  minMagnitude: number,
  depthFilter: DepthFilter,
): EarthquakeItem[] {
  return earthquakes.filter((eq) => {
    if (!isFiniteNumber(eq.mag)) {
      if (minMagnitude > DEFAULT_MIN_MAGNITUDE) {
        return false;
      }
    } else if (eq.mag < minMagnitude) {
      return false;
    }
    return matchesDepthFilter(eq.depthKm, depthFilter);
  });
}

export function getMagnitudeRadius(mag: number | null): number {
  if (!isFiniteNumber(mag)) {
    return 4;
  }
  return Math.max(4, Math.min(22, 4 + (mag - 2.5) * 3));
}

export function getDepthCategory(depthKm: number | null): DepthCategoryInfo {
  if (!isFiniteNumber(depthKm)) {
    return {
      label: '깊이 정보 없음',
      fillColor: '#64748b',
      strokeColor: '#475569',
    };
  }
  if (depthKm < 70) {
    return {
      label: '70km 미만',
      fillColor: '#f97316',
      strokeColor: '#c2410c',
    };
  }
  if (depthKm < 300) {
    return {
      label: '70km 이상 300km 미만',
      fillColor: '#2563eb',
      strokeColor: '#1d4ed8',
    };
  }
  return {
    label: '300km 이상',
    fillColor: '#9333ea',
    strokeColor: '#7e22ce',
  };
}

export function getMaxValidMagnitude(earthquakes: EarthquakeItem[]): number | null {
  let maxMag: number | null = null;
  for (const eq of earthquakes) {
    if (isFiniteNumber(eq.mag)) {
      if (maxMag === null || eq.mag > maxMag) {
        maxMag = eq.mag;
      }
    }
  }
  return maxMag;
}

export function validateUsgsHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;

    const hostname = parsed.hostname.toLowerCase();
    const isAllowedHost =
      hostname === 'earthquake.usgs.gov' || hostname.endsWith('.usgs.gov');
    if (!isAllowedHost) return null;

    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatKstDateTime(timestampMs: number | null): string {
  if (!isFiniteNumber(timestampMs)) {
    return '시각 정보 없음';
  }

  const formatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return `${formatter.format(new Date(timestampMs))} (한국시간 KST)`;
}

export function formatMagnitude(mag: number | null): string {
  if (!isFiniteNumber(mag)) return '값 없음';
  return Number.isInteger(mag) ? mag.toFixed(1) : String(mag);
}

export function formatDepthKm(depthKm: number | null): string {
  if (!isFiniteNumber(depthKm)) return '깊이 정보 없음';
  const rounded = Math.round(depthKm * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded)} km`;
}

function getSafeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseUsgsGeoJson(raw: unknown): UsgsParseResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('올바른 GeoJSON 형식이 아닙니다.');
  }

  const root = raw as Record<string, unknown>;
  if (!Array.isArray(root.features)) {
    throw new Error('지진 목록(features)을 찾을 수 없습니다.');
  }

  let generatedAtMs: number | null = null;
  if (root.metadata && typeof root.metadata === 'object') {
    const meta = root.metadata as Record<string, unknown>;
    if (isFiniteNumber(meta.generated)) {
      generatedAtMs = meta.generated;
    }
  }

  const earthquakes: EarthquakeItem[] = [];
  let excludedInvalidCount = 0;

  root.features.forEach((feature, index) => {
    if (!feature || typeof feature !== 'object') return;
    const f = feature as Record<string, unknown>;
    const props =
      f.properties && typeof f.properties === 'object'
        ? (f.properties as Record<string, unknown>)
        : null;

    if (!props || props.type !== 'earthquake') {
      return;
    }

    const geometry =
      f.geometry && typeof f.geometry === 'object'
        ? (f.geometry as Record<string, unknown>)
        : null;

    const coords =
      geometry && geometry.type === 'Point' && Array.isArray(geometry.coordinates)
        ? geometry.coordinates
        : null;

    if (!coords || coords.length < 2) {
      excludedInvalidCount += 1;
      return;
    }

    const lng = coords[0];
    const lat = coords[1];
    const rawDepth = coords.length >= 3 ? coords[2] : null;

    if (
      !isFiniteNumber(lng) ||
      !isFiniteNumber(lat) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      excludedInvalidCount += 1;
      return;
    }

    const id =
      typeof f.id === 'string' && f.id.trim().length > 0
        ? f.id.trim()
        : `eq-${index}`;

    earthquakes.push({
      id,
      lat,
      lng,
      depthKm: isFiniteNumber(rawDepth) ? rawDepth : null,
      mag: isFiniteNumber(props.mag) ? props.mag : null,
      magType: getSafeText(props.magType),
      place: getSafeText(props.place),
      timeMs: isFiniteNumber(props.time) ? props.time : null,
      usgsUrl: validateUsgsHttpsUrl(props.url),
    });
  });

  return {
    earthquakes,
    excludedInvalidCount,
    generatedAtMs,
  };
}
