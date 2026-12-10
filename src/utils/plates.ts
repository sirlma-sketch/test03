import type { Feature, FeatureCollection, LineString, MultiLineString } from 'geojson';
import { isFiniteNumber } from './usgs';

export const PLATE_BOUNDARIES_QUERY_URL =
  'https://earthquake.usgs.gov/arcgis/rest/services/eq/map_plateboundaries/MapServer/1/query?where=1%3D1&outFields=NAME%2CLABEL&outSR=4326&f=geojson';

export const PLATE_SERVICE_OFFICIAL_URL =
  'https://earthquake.usgs.gov/arcgis/rest/services/eq/map_plateboundaries/MapServer';

export type PlateBoundaryKind =
  | 'convergent'
  | 'divergent'
  | 'transform'
  | 'other';

export interface PlateBoundaryProperties {
  name: string | null;
  rawLabel: string | null;
  kind: PlateBoundaryKind;
  kindLabelKo: string;
}

export interface PlateStyleInfo {
  kind: PlateBoundaryKind;
  labelKo: string;
  color: string;
  weight: number;
  opacity: number;
  dashArray?: string;
}

export type PlateFeatureCollection = FeatureCollection<
  LineString | MultiLineString,
  PlateBoundaryProperties
>;

export const PLATE_KIND_ORDER: PlateBoundaryKind[] = [
  'convergent',
  'divergent',
  'transform',
  'other',
];

const PLATE_STYLE_MAP: Record<PlateBoundaryKind, PlateStyleInfo> = {
  convergent: {
    kind: 'convergent',
    labelKo: '수렴 경계',
    color: '#991b1b',
    weight: 2.2,
    opacity: 0.9,
  },
  divergent: {
    kind: 'divergent',
    labelKo: '발산 경계',
    color: '#0f766e',
    weight: 2.2,
    opacity: 0.9,
    dashArray: '10 6',
  },
  transform: {
    kind: 'transform',
    labelKo: '보존 경계',
    color: '#334155',
    weight: 2,
    opacity: 0.9,
    dashArray: '4 4',
  },
  other: {
    kind: 'other',
    labelKo: '기타·미분류 경계',
    color: '#94a3b8',
    weight: 1.8,
    opacity: 0.85,
    dashArray: '2 5',
  },
};

export function classifyPlateLabel(label: unknown): PlateBoundaryKind {
  if (typeof label !== 'string') return 'other';
  const normalized = label.trim();
  if (normalized === 'Convergent Boundary') return 'convergent';
  if (normalized === 'Divergent Boundary') return 'divergent';
  if (normalized === 'Transform Boundary') return 'transform';
  return 'other';
}

export function getPlateStyle(kind: PlateBoundaryKind): PlateStyleInfo {
  return PLATE_STYLE_MAP[kind];
}

function getSafeString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isValidCrsIfPresent(raw: Record<string, unknown>): boolean {
  if (!raw.crs) return true;
  if (typeof raw.crs !== 'object') return false;
  const crsObj = raw.crs as Record<string, unknown>;
  const props =
    crsObj.properties && typeof crsObj.properties === 'object'
      ? (crsObj.properties as Record<string, unknown>)
      : null;
  const name = typeof props?.name === 'string' ? props.name.toUpperCase() : '';
  if (!name) return true;
  return (
    name.includes('4326') ||
    name.includes('CRS84') ||
    name.includes('WGS84')
  );
}

function isValidCoordPair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const lng = coord[0];
  const lat = coord[1];
  return (
    isFiniteNumber(lng) &&
    isFiniteNumber(lat) &&
    lng >= -180 &&
    lng <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

// Splits a polyline at the antimeridian (±180° longitude) so Leaflet never draws
// an erroneous straight line across the whole world map.
function splitLineAtAntimeridian(coords: unknown[]): [number, number][][] {
  const segments: [number, number][][] = [];
  let current: [number, number][] = [];

  for (const rawPoint of coords) {
    if (!isValidCoordPair(rawPoint)) {
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [];
      continue;
    }

    const point: [number, number] = [rawPoint[0], rawPoint[1]];
    if (current.length === 0) {
      current.push(point);
      continue;
    }

    const prev = current[current.length - 1];
    const deltaLng = point[0] - prev[0];

    if (Math.abs(deltaLng) > 180) {
      const crossesEast = deltaLng < -180;
      const edgeFrom = crossesEast ? 180 : -180;
      const edgeTo = crossesEast ? -180 : 180;
      const adjustedNextLng = crossesEast ? point[0] + 360 : point[0] - 360;
      const denom = adjustedNextLng - prev[0];
      const t = denom !== 0 ? (edgeFrom - prev[0]) / denom : 0.5;
      const clampedT = Math.max(0, Math.min(1, t));
      const crossLat = prev[1] + clampedT * (point[1] - prev[1]);

      current.push([edgeFrom, crossLat]);
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [
        [edgeTo, crossLat],
        point,
      ];
    } else {
      current.push(point);
    }
  }

  if (current.length >= 2) {
    segments.push(current);
  }

  return segments;
}

function normalizePlateFeatures(rawFeatures: unknown[]): Feature<
  LineString | MultiLineString,
  PlateBoundaryProperties
>[] {
  const result: Feature<
    LineString | MultiLineString,
    PlateBoundaryProperties
  >[] = [];

  for (const rawFeature of rawFeatures) {
    if (!rawFeature || typeof rawFeature !== 'object') continue;
    const f = rawFeature as Record<string, unknown>;
    const geometry =
      f.geometry && typeof f.geometry === 'object'
        ? (f.geometry as Record<string, unknown>)
        : null;

    if (!geometry || !Array.isArray(geometry.coordinates)) continue;

    const props =
      f.properties && typeof f.properties === 'object'
        ? (f.properties as Record<string, unknown>)
        : {};

    const name = getSafeString(props.NAME);
    const rawLabel = getSafeString(props.LABEL);
    const kind = classifyPlateLabel(rawLabel);
    const kindLabelKo = getPlateStyle(kind).labelKo;

    const allSplitLines: [number, number][][] = [];

    if (geometry.type === 'LineString') {
      allSplitLines.push(...splitLineAtAntimeridian(geometry.coordinates));
    } else if (geometry.type === 'MultiLineString') {
      for (const line of geometry.coordinates) {
        if (Array.isArray(line)) {
          allSplitLines.push(...splitLineAtAntimeridian(line));
        }
      }
    } else {
      continue;
    }

    if (allSplitLines.length === 0) continue;

    const normalizedGeometry: LineString | MultiLineString =
      allSplitLines.length === 1
        ? { type: 'LineString', coordinates: allSplitLines[0] }
        : { type: 'MultiLineString', coordinates: allSplitLines };

    result.push({
      type: 'Feature',
      geometry: normalizedGeometry,
      properties: {
        name,
        rawLabel,
        kind,
        kindLabelKo,
      },
    });
  }

  return result;
}

function hasExceededTransferLimit(raw: Record<string, unknown>): boolean {
  if (raw.exceededTransferLimit === true) return true;
  if (
    raw.properties &&
    typeof raw.properties === 'object' &&
    (raw.properties as Record<string, unknown>).exceededTransferLimit === true
  ) {
    return true;
  }
  return false;
}

export interface PlateFetchResult {
  featureCollection: PlateFeatureCollection;
  featureCount: number;
  pageCount: number;
}

export async function fetchAllPlateBoundaries(
  signal?: AbortSignal,
): Promise<PlateFetchResult> {
  const MAX_PAGES = 20;
  const allFeatures: Feature<
    LineString | MultiLineString,
    PlateBoundaryProperties
  >[] = [];

  let offset = 0;
  let pageCount = 0;
  let pageSize = 1000;

  while (pageCount < MAX_PAGES) {
    const requestUrl =
      pageCount === 0
        ? PLATE_BOUNDARIES_QUERY_URL
        : `${PLATE_BOUNDARIES_QUERY_URL}&resultOffset=${offset}&resultRecordCount=${pageSize}`;

    const response = await fetch(requestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/geo+json, application/json',
      },
      signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const rawJson: unknown = await response.json();
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (!rawJson || typeof rawJson !== 'object') {
      throw new Error('올바른 판 경계 GeoJSON 응답이 아닙니다.');
    }

    const root = rawJson as Record<string, unknown>;

    if (root.error && typeof root.error === 'object') {
      const errObj = root.error as Record<string, unknown>;
      const msg =
        typeof errObj.message === 'string' && errObj.message.trim()
          ? errObj.message.trim()
          : 'USGS 서비스 오류 응답을 받았습니다.';
      throw new Error(msg);
    }

    if (root.type !== 'FeatureCollection' || !Array.isArray(root.features)) {
      throw new Error('판 경계 GeoJSON 형식이 올바르지 않습니다.');
    }

    if (!isValidCrsIfPresent(root)) {
      throw new Error('지원하지 않는 좌표계 응답입니다.');
    }

    const normalized = normalizePlateFeatures(root.features);
    allFeatures.push(...normalized);
    pageCount += 1;

    const exceeded = hasExceededTransferLimit(root);
    if (!exceeded || root.features.length === 0) {
      break;
    }

    if (pageCount === 1) {
      pageSize = root.features.length;
    }
    offset += root.features.length;
  }

  return {
    featureCollection: {
      type: 'FeatureCollection',
      features: allFeatures,
    },
    featureCount: allFeatures.length,
    pageCount,
  };
}
