import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import L from 'leaflet';
import {
  formatDepthKm,
  formatKstDateTime,
  formatMagnitude,
  getDepthCategory,
  getMagnitudeRadius,
  type EarthquakeItem,
} from '../utils/usgs';
import {
  PLATE_KIND_ORDER,
  getPlateStyle,
  type PlateBoundaryKind,
  type PlateBoundaryProperties,
  type PlateFeatureCollection,
} from '../utils/plates';

export interface MapViewState {
  lat: number;
  lng: number;
  zoom: number;
}

export interface WorldMapHandle {
  resetView: () => void;
}

interface WorldMapProps {
  ref?: Ref<WorldMapHandle>;
  initialCenter?: [number, number];
  initialZoom?: number;
  earthquakes: EarthquakeItem[];
  plateData: PlateFeatureCollection | null;
  platesEnabled: boolean;
  visiblePlateKinds: Record<PlateBoundaryKind, boolean>;
  onViewChange?: (view: MapViewState) => void;
  onSelectEarthquake?: (earthquake: EarthquakeItem) => void;
}

const DEFAULT_CENTER: [number, number] = [20, 0];
const DEFAULT_ZOOM = 2;
const MIN_ZOOM = 2;
const MAX_ZOOM = 18;
const ZOOM_SNAP = 1;
const PLATE_BOUNDARIES_PANE = 'plateBoundariesPane';

function createLabeledRow(label: string, value: string): HTMLDivElement {
  const row = document.createElement('div');
  row.style.display = 'flex';
  row.style.justifyContent = 'space-between';
  row.style.gap = '12px';
  row.style.fontSize = '12px';
  row.style.lineHeight = '1.45';

  const labelEl = document.createElement('span');
  labelEl.style.color = '#64748b';
  labelEl.style.flexShrink = '0';
  labelEl.textContent = label;

  const valueEl = document.createElement('span');
  valueEl.style.color = '#0f172a';
  valueEl.style.fontWeight = '500';
  valueEl.style.textAlign = 'right';
  valueEl.textContent = value;

  row.appendChild(labelEl);
  row.appendChild(valueEl);
  return row;
}

function buildEarthquakePopupNode(eq: EarthquakeItem): HTMLElement {
  const depthInfo = getDepthCategory(eq.depthKm);

  const wrapper = document.createElement('div');
  wrapper.style.minWidth = '230px';
  wrapper.style.maxWidth = '290px';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.gap = '6px';

  const title = document.createElement('div');
  title.style.fontSize = '13px';
  title.style.fontWeight = '700';
  title.style.color = '#0f172a';
  title.style.lineHeight = '1.4';
  title.textContent = eq.place ?? '위치 설명 없음';
  wrapper.appendChild(title);

  const divider = document.createElement('div');
  divider.style.height = '1px';
  divider.style.backgroundColor = '#e2e8f0';
  wrapper.appendChild(divider);

  const magText =
    eq.mag !== null
      ? eq.magType
        ? `${formatMagnitude(eq.mag)} (${eq.magType})`
        : formatMagnitude(eq.mag)
      : '값 없음';
  wrapper.appendChild(createLabeledRow('규모', magText));

  if (eq.magType) {
    wrapper.appendChild(createLabeledRow('규모 종류', eq.magType));
  }

  wrapper.appendChild(createLabeledRow('깊이', formatDepthKm(eq.depthKm)));
  wrapper.appendChild(createLabeledRow('깊이 구간', depthInfo.label));

  if (eq.depthKm !== null && eq.depthKm < 0) {
    const negNote = document.createElement('div');
    negNote.style.fontSize = '11px';
    negNote.style.lineHeight = '1.4';
    negNote.style.color = '#475569';
    negNote.textContent =
      '참고: 음수 깊이는 기준면 설정이나 위치 추정값과 관련될 수 있습니다.';
    wrapper.appendChild(negNote);
  }

  wrapper.appendChild(createLabeledRow('발생 시각', formatKstDateTime(eq.timeMs)));

  const linkWrap = document.createElement('div');
  linkWrap.style.marginTop = '4px';
  linkWrap.style.paddingTop = '6px';
  linkWrap.style.borderTop = '1px solid #e2e8f0';
  linkWrap.style.fontSize = '12px';

  if (eq.usgsUrl) {
    const anchor = document.createElement('a');
    anchor.href = eq.usgsUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.color = '#0369a1';
    anchor.style.fontWeight = '600';
    anchor.style.textDecoration = 'underline';
    anchor.textContent = 'USGS 상세 페이지 열기';
    linkWrap.appendChild(anchor);
  } else {
    const noLink = document.createElement('span');
    noLink.style.color = '#64748b';
    noLink.textContent = '유효한 USGS 상세 페이지 링크가 없습니다.';
    linkWrap.appendChild(noLink);
  }

  wrapper.appendChild(linkWrap);
  return wrapper;
}

function buildPlatePopupNode(props: PlateBoundaryProperties): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.style.minWidth = '200px';
  wrapper.style.maxWidth = '270px';
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.gap = '6px';

  const title = document.createElement('div');
  title.style.fontSize = '13px';
  title.style.fontWeight = '700';
  title.style.color = '#0f172a';
  title.textContent = '판 경계 정보';
  wrapper.appendChild(title);

  const divider = document.createElement('div');
  divider.style.height = '1px';
  divider.style.backgroundColor = '#e2e8f0';
  wrapper.appendChild(divider);

  wrapper.appendChild(createLabeledRow('경계 종류', props.kindLabelKo));

  if (props.name) {
    wrapper.appendChild(createLabeledRow('NAME', props.name));
  } else {
    wrapper.appendChild(createLabeledRow('NAME', '이름 정보 없음'));
  }

  return wrapper;
}

export function WorldMap({
  ref,
  initialCenter = DEFAULT_CENTER,
  initialZoom = DEFAULT_ZOOM,
  earthquakes,
  plateData,
  platesEnabled,
  visiblePlateKinds,
  onViewChange,
  onSelectEarthquake,
}: WorldMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const plateLayersByKindRef = useRef<
    Partial<Record<PlateBoundaryKind, L.GeoJSON>>
  >({});
  const onViewChangeRef = useRef(onViewChange);
  const onSelectEarthquakeRef = useRef(onSelectEarthquake);

  useEffect(() => {
    onViewChangeRef.current = onViewChange;
  }, [onViewChange]);

  useEffect(() => {
    onSelectEarthquakeRef.current = onSelectEarthquake;
  }, [onSelectEarthquake]);

  useImperativeHandle(
    ref,
    () => ({
      resetView: () => {
        if (!mapRef.current) return;
        mapRef.current.setView(initialCenter, initialZoom);
      },
    }),
    [initialCenter, initialZoom],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const handleWheelCapture = (event: WheelEvent) => {
      const currentMap = mapRef.current;
      if (!currentMap) return;

      const zoomSnap =
        typeof currentMap.options.zoomSnap === 'number'
          ? currentMap.options.zoomSnap
          : ZOOM_SNAP;
      const nextZoom = currentMap.getZoom() - zoomSnap;

      if (event.deltaY > 0 && nextZoom < currentMap.getMinZoom()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    container.addEventListener('wheel', handleWheelCapture, {
      capture: true,
      passive: false,
    });

    const map = L.map(container, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      zoomSnap: ZOOM_SNAP,
      zoomDelta: ZOOM_SNAP,
      scrollWheelZoom: true,
      attributionControl: true,
      zoomControl: true,
    });

    mapRef.current = map;

    // Render plate boundaries in a dedicated pane below overlayPane (400) so earthquake circles always sit on top.
    const platesPane = map.createPane(PLATE_BOUNDARIES_PANE);
    platesPane.style.zIndex = '350';

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    const notifyViewChange = () => {
      if (!onViewChangeRef.current) return;
      const center = map.getCenter();
      onViewChangeRef.current({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
    };

    notifyViewChange();
    map.on('moveend zoomend', notifyViewChange);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ pan: false });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      container.removeEventListener('wheel', handleWheelCapture, {
        capture: true,
      });

      for (const kind of PLATE_KIND_ORDER) {
        const layer = plateLayersByKindRef.current[kind];
        if (layer) {
          layer.remove();
        }
      }
      plateLayersByKindRef.current = {};

      markersLayer.clearLayers();
      markersLayerRef.current = null;
      map.off();
      map.remove();
      mapRef.current = null;
    };
  }, [initialCenter, initialZoom]);

  // Build and cache one L.geoJSON layer per boundary kind when plateData changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const kind of PLATE_KIND_ORDER) {
      const existing = plateLayersByKindRef.current[kind];
      if (existing) {
        existing.remove();
        delete plateLayersByKindRef.current[kind];
      }
    }

    if (!plateData) return;

    for (const kind of PLATE_KIND_ORDER) {
      const featuresForKind = plateData.features.filter(
        (f) => f.properties.kind === kind,
      );
      if (featuresForKind.length === 0) continue;

      const styleInfo = getPlateStyle(kind);
      const subsetCollection: PlateFeatureCollection = {
        type: 'FeatureCollection',
        features: featuresForKind,
      };

      const geoLayer = L.geoJSON(subsetCollection, {
        pane: PLATE_BOUNDARIES_PANE,
        style: () => ({
          color: styleInfo.color,
          weight: styleInfo.weight,
          opacity: styleInfo.opacity,
          dashArray: styleInfo.dashArray,
        }),
        onEachFeature: (feature, layer) => {
          const props = feature.properties as PlateBoundaryProperties;
          layer.bindPopup(() => buildPlatePopupNode(props), {
            maxWidth: 280,
          });
        },
      });

      plateLayersByKindRef.current[kind] = geoLayer;
    }
  }, [plateData]);

  // Reuse cached Leaflet GeoJSON layers when toggling plate boundaries or individual kinds.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const kind of PLATE_KIND_ORDER) {
      const layer = plateLayersByKindRef.current[kind];
      if (!layer) continue;

      const shouldShow = platesEnabled && visiblePlateKinds[kind];
      const isOnMap = map.hasLayer(layer);

      if (shouldShow && !isOnMap) {
        layer.addTo(map);
      } else if (!shouldShow && isOnMap) {
        layer.removeFrom(map);
      }
    }
  }, [plateData, platesEnabled, visiblePlateKinds]);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();

    for (const eq of earthquakes) {
      const radius = getMagnitudeRadius(eq.mag);
      const depthStyle = getDepthCategory(eq.depthKm);

      // GeoJSON coordinates are [lng, lat, depth], while L.circleMarker takes [lat, lng].
      const marker = L.circleMarker([eq.lat, eq.lng], {
        radius,
        color: depthStyle.strokeColor,
        weight: 1.5,
        fillColor: depthStyle.fillColor,
        fillOpacity: 0.72,
      });

      marker.bindPopup(() => buildEarthquakePopupNode(eq), {
        maxWidth: 310,
      });

      marker.on('click', () => {
        onSelectEarthquakeRef.current?.(eq);
      });

      marker.addTo(layer);
    }
  }, [earthquakes]);

  return (
    <div
      ref={containerRef}
      aria-label="세계 지도 탐색 영역"
      className="h-[400px] w-full sm:h-[500px] lg:h-[580px]"
    />
  );
}
