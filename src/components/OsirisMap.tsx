'use client';

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

import MapResourceStatus from '@/components/semantic/MapResourceStatus';
import {
  loadMapCatalog,
  resolveMapAssetUrl,
  validateLocalMapPath,
} from '@/lib/offline-map-catalog';
import type { MapCatalog } from '@/lib/offline-map-types';
import {
  registerOfflinePmtilesProtocol,
  toPmtilesUrl,
} from '@/lib/offline-pmtiles';
import { buildEntityPopupModel } from '@/components/situation/entity-popup';
import type {
  EntityMapFeature,
  SituationMapFeatureCollection,
  TrackPointFeature,
} from '@/lib/semantic-map';
import type { EntityPopupModel } from '@/components/situation/entity-popup';

export type OfflineMapMode = 'flat' | 'terrain';

export interface MapRuntimeStatus {
  mode: OfflineMapMode;
  packageId: string | null;
  version: string | null;
  errorCode: string | null;
}

export interface MapLocateRequest {
  requestId: string | number;
  longitude: number;
  latitude: number;
  zoom?: number;
}

export interface MapPopupRequest {
  requestId: string | number;
  entityId: string;
}

export interface MapViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface MapMouseCoordinates {
  longitude: number;
  latitude: number;
}

export interface OsirisMapProps {
  entityData: {
    type: 'FeatureCollection';
    features: EntityMapFeature[];
  };
  trackData: SituationMapFeatureCollection;
  selectedEntityId: string | null;
  mapMode?: OfflineMapMode;
  locateRequest?: MapLocateRequest | null;
  popupRequest?: MapPopupRequest | null;
  resetRequest?: number;
  onEntitySelect?: (entityId: string) => void;
  onOpenEntityDetails?: (entityId: string) => void;
  onOpenEntityTrack?: (entityId: string) => void;
  onTrackPointSelect?: (point: TrackPointFeature['properties']) => void;
  onMouseCoordinates?: (coordinates: MapMouseCoordinates | null) => void;
  onViewStateChange?: (viewState: MapViewState) => void;
  onResourceStatusChange?: (status: MapRuntimeStatus) => void;
}

const EMPTY_FEATURE_COLLECTION = {
  type: 'FeatureCollection' as const,
  features: [],
};

const OFFLINE_BACKGROUND_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'offline-background',
      type: 'background',
      paint: { 'background-color': '#05070B' },
    },
  ],
};

const INITIAL_CENTER: [number, number] = [0, 20];
const INITIAL_ZOOM = 2.5;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExternalStyleReference(value: unknown): boolean {
  if (typeof value === 'string') {
    if (value.startsWith('pmtiles://')) return false;
    return value.includes('://') || value.startsWith('//');
  }
  if (Array.isArray(value)) return value.some(hasExternalStyleReference);
  if (!isObject(value)) return false;
  return Object.values(value).some(hasExternalStyleReference);
}

function isLocalStyle(value: unknown): value is maplibregl.StyleSpecification {
  return (
    isObject(value) &&
    value.version === 8 &&
    Array.isArray(value.layers) &&
    isObject(value.sources) &&
    !hasExternalStyleReference(value)
  );
}

function mapStatus(
  mode: OfflineMapMode,
  packageId: string | null,
  version: string | null,
  errorCode: string | null,
): MapRuntimeStatus {
  return { mode, packageId, version, errorCode };
}

function selectedFeature(
  entityData: OsirisMapProps['entityData'],
  selectedEntityId: string | null,
): { type: 'FeatureCollection'; features: EntityMapFeature[] } {
  if (!selectedEntityId) return EMPTY_FEATURE_COLLECTION;
  return {
    type: 'FeatureCollection',
    features: entityData.features.filter(
      (feature) => feature.properties.entity_uuid === selectedEntityId,
    ),
  };
}

function updateGeoJsonSource(
  map: maplibregl.Map,
  sourceId: string,
  data: unknown,
): void {
  const source = map.getSource(sourceId);
  if (source && 'setData' in source) {
    (source as maplibregl.GeoJSONSource).setData(data as never);
  }
}

function createSituationLayers(map: maplibregl.Map): void {
  map.addSource('situation-entities', {
    type: 'geojson',
    data: EMPTY_FEATURE_COLLECTION,
  });
  map.addSource('selected-entity', {
    type: 'geojson',
    data: EMPTY_FEATURE_COLLECTION,
  });
  map.addSource('entity-track', {
    type: 'geojson',
    data: EMPTY_FEATURE_COLLECTION,
  });

  map.addLayer({
    id: 'entity-track-line',
    type: 'line',
    source: 'entity-track',
    filter: ['==', ['geometry-type'], 'LineString'],
    paint: {
      'line-color': '#D4AF37',
      'line-width': 2,
      'line-opacity': 0.72,
    },
  });
  map.addLayer({
    id: 'entity-track-points',
    type: 'circle',
    source: 'entity-track',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-color': '#D4AF37',
      'circle-radius': 4,
      'circle-stroke-color': '#05070B',
      'circle-stroke-width': 1,
    },
  });
  map.addLayer({
    id: 'situation-entities-glow',
    type: 'circle',
    source: 'situation-entities',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 8, 6, 15, 12, 24],
      'circle-color': [
        'match',
        ['get', 'entity_type'],
        'aircraft',
        '#00E5FF',
        'vessel',
        '#26C6DA',
        '#E8E6E0',
      ],
      'circle-opacity': 0.18,
      'circle-blur': 1,
    },
  });
  map.addLayer({
    id: 'situation-entities-dots',
    type: 'circle',
    source: 'situation-entities',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 4, 6, 7, 12, 11],
      'circle-color': [
        'match',
        ['get', 'entity_type'],
        'aircraft',
        '#00E5FF',
        'vessel',
        '#26C6DA',
        '#E8E6E0',
      ],
      'circle-stroke-color': '#05070B',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'situation-entities-labels',
    type: 'symbol',
    source: 'situation-entities',
    layout: {
      'text-field': ['get', 'label'],
      'text-size': 11,
      'text-offset': [0, 1.35],
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': '#E8E6E0',
      'text-halo-color': '#05070B',
      'text-halo-width': 1.4,
    },
  });
  map.addLayer({
    id: 'selected-entity-halo',
    type: 'circle',
    source: 'selected-entity',
    paint: {
      'circle-radius': 18,
      'circle-color': '#FFD166',
      'circle-opacity': 0.16,
      'circle-stroke-color': '#FFD166',
      'circle-stroke-width': 2,
    },
  });
}

function popupElement(
  model: EntityPopupModel,
  onDetails: () => void,
  onTrack: () => void,
): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'osiris-map-popup';

  const heading = document.createElement('div');
  heading.className = 'osiris-map-popup__heading';
  const title = document.createElement('strong');
  title.className = 'osiris-map-popup__title';
  title.textContent = model.title;
  heading.appendChild(title);

  const summary = document.createElement('span');
  summary.className = 'osiris-map-popup__subtitle';
  summary.textContent = model.subtitle;
  heading.appendChild(summary);

  const status = document.createElement('span');
  status.className = 'osiris-map-popup__status';
  status.textContent = model.status;
  heading.appendChild(status);
  wrapper.appendChild(heading);

  const identity = document.createElement('div');
  identity.className = 'osiris-map-popup__identity';
  const identityLabel = document.createElement('span');
  identityLabel.textContent = '实体标识';
  const identityValue = document.createElement('strong');
  identityValue.textContent = model.identity;
  identity.append(identityLabel, identityValue);
  wrapper.appendChild(identity);

  const rows = document.createElement('dl');
  rows.className = 'osiris-map-popup__rows';
  for (const row of model.rows) {
    const label = document.createElement('dt');
    label.textContent = row.label;
    const value = document.createElement('dd');
    value.textContent = row.value;
    rows.append(label, value);
  }
  wrapper.appendChild(rows);

  const actions = document.createElement('div');
  actions.className = 'osiris-map-popup__actions';
  const detailsButton = document.createElement('button');
  detailsButton.type = 'button';
  detailsButton.textContent = '查看完整详情';
  detailsButton.addEventListener('click', onDetails);
  const trackButton = document.createElement('button');
  trackButton.type = 'button';
  trackButton.textContent = '加载历史轨迹';
  trackButton.addEventListener('click', onTrack);
  actions.append(detailsButton, trackButton);
  wrapper.appendChild(actions);

  return wrapper;
}

function OsirisMap({
  entityData,
  trackData,
  selectedEntityId,
  mapMode = 'flat',
  locateRequest = null,
  popupRequest = null,
  resetRequest = 0,
  onEntitySelect,
  onOpenEntityDetails,
  onOpenEntityTrack,
  onTrackPointSelect,
  onMouseCoordinates,
  onViewStateChange,
  onResourceStatusChange,
}: OsirisMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const catalogRef = useRef<MapCatalog | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [mapRuntimeStatus, setMapRuntimeStatus] = useState<MapRuntimeStatus>(
    mapStatus('flat', null, null, null),
  );

  const openEntityPopup = useCallback(
    (feature: EntityMapFeature) => {
      const map = mapRef.current;
      if (!map) return;

      const entityId = feature.properties.entity_uuid;
      const model = buildEntityPopupModel(feature.properties);
      const [longitude, latitude] = feature.geometry.coordinates;

      onEntitySelect?.(entityId);
      popupRef.current?.remove();

      const closeBefore = (callback?: (id: string) => void) => () => {
        popupRef.current?.remove();
        popupRef.current = null;
        setPopupOpen(false);
        callback?.(entityId);
      };

      const popup = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: '420px',
        offset: 14,
      })
        .setLngLat([longitude, latitude])
        .setDOMContent(
          popupElement(
            model,
            closeBefore(onOpenEntityDetails),
            closeBefore(onOpenEntityTrack),
          ),
        )
        .addTo(map);

      popup.on('close', () => {
        if (popupRef.current === popup) popupRef.current = null;
        setPopupOpen(false);
      });
      popupRef.current = popup;
      setPopupOpen(true);
    },
    [onEntitySelect, onOpenEntityDetails, onOpenEntityTrack],
  );

  const reportStatus = useCallback(
    (
      mode: OfflineMapMode,
      packageId: string | null,
      version: string | null,
      errorCode: string | null,
    ) => {
      const status = mapStatus(mode, packageId, version, errorCode);
      setMapRuntimeStatus(status);
      onResourceStatusChange?.(status);
    },
    [onResourceStatusChange],
  );

  useEffect(() => {
    let cancelled = false;
    let createdMap: maplibregl.Map | null = null;

    const initializeMap = async () => {
      if (!containerRef.current || mapRef.current) return;

      let style: maplibregl.StyleSpecification = OFFLINE_BACKGROUND_STYLE;
      let packageId: string | null = null;
      let version: string | null = null;

      try {
        const catalog = await loadMapCatalog();
        const flatPackage = catalog.packages[catalog.default_flat];
        const styleResponse = await fetch(flatPackage.style_url, {
          cache: 'no-store',
        });
        if (!styleResponse.ok) {
          throw new Error(`本地平面地图样式加载失败：${styleResponse.status}`);
        }
        const styleDocument: unknown = await styleResponse.json();
        if (!isLocalStyle(styleDocument)) {
          throw new Error('本地地图样式不符合离线资源约束');
        }

        registerOfflinePmtilesProtocol();
        catalogRef.current = catalog;
        style = styleDocument;
        packageId = catalog.default_flat;
        version = flatPackage.version;
      } catch {
        catalogRef.current = null;
        reportStatus('flat', null, null, 'MAP_CATALOG_INVALID');
      }

      if (cancelled || !containerRef.current) return;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style,
        center: INITIAL_CENTER,
        zoom: INITIAL_ZOOM,
        minZoom: 1,
        maxZoom: 18,
        attributionControl: false,
        maxPitch: 80,
      });
      createdMap = map;

      map.on('error', () => {
        if (!cancelled) {
          reportStatus('flat', packageId, version, 'MAP_CATALOG_INVALID');
        }
      });

      map.on('load', () => {
        if (cancelled) return;
        mapRef.current = map;
        createSituationLayers(map);
        setMapReady(true);
        if (packageId) reportStatus('flat', packageId, version, null);
      });
    };

    void initializeMap();

    return () => {
      cancelled = true;
      popupRef.current?.remove();
      popupRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      createdMap?.remove();
      setMapReady(false);
    };
  }, [reportStatus]);

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    updateGeoJsonSource(mapRef.current, 'situation-entities', entityData);
    updateGeoJsonSource(
      mapRef.current,
      'selected-entity',
      selectedFeature(entityData, selectedEntityId),
    );
    updateGeoJsonSource(mapRef.current, 'entity-track', trackData);
  }, [entityData, selectedEntityId, trackData, mapReady]);

  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const map = mapRef.current;

    const handleEntityClick = (event: maplibregl.MapMouseEvent & {
      features?: maplibregl.MapGeoJSONFeature[];
    }) => {
      const clickedEntityId = String(
        event.features?.[0]?.properties?.entity_uuid || '',
      );
      const feature = entityData.features.find(
        (candidate) => candidate.properties.entity_uuid === clickedEntityId,
      );
      if (feature) openEntityPopup(feature);
    };

    const handleTrackPointClick = (
      event: maplibregl.MapMouseEvent & {
        features?: maplibregl.MapGeoJSONFeature[];
      },
    ) => {
      const properties = event.features?.[0]?.properties as
        | TrackPointFeature['properties']
        | undefined;
      if (properties) onTrackPointSelect?.(properties);
    };

    map.on('click', 'situation-entities-dots', handleEntityClick);
    map.on('click', 'entity-track-points', handleTrackPointClick);
    const layerMap = map as unknown as {
      on: (type: string, layer: string, listener: () => void) => void;
      off: (type: string, layer: string, listener?: () => void) => void;
    };
    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = 'pointer';
    };
    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = '';
    };
    layerMap.on('mouseenter', 'situation-entities-dots', handleMouseEnter);
    layerMap.on('mouseleave', 'situation-entities-dots', handleMouseLeave);

    return () => {
      map.off('click', 'situation-entities-dots', handleEntityClick);
      map.off('click', 'entity-track-points', handleTrackPointClick);
      layerMap.off('mouseenter', 'situation-entities-dots', handleMouseEnter);
      layerMap.off('mouseleave', 'situation-entities-dots', handleMouseLeave);
    };
  }, [
    entityData.features,
    mapReady,
    onOpenEntityDetails,
    onOpenEntityTrack,
    onTrackPointSelect,
    openEntityPopup,
  ]);

  useEffect(() => {
    if (!mapReady || !popupRequest) return;
    const feature = entityData.features.find(
      (candidate) =>
        candidate.properties.entity_uuid === popupRequest.entityId,
    );
    if (feature) openEntityPopup(feature);
  }, [
    entityData.features,
    mapReady,
    openEntityPopup,
    popupRequest,
    popupRequest?.requestId,
  ]);

  useEffect(() => {
    if (
      selectedEntityId &&
      !entityData.features.some(
        (feature) => feature.properties.entity_uuid === selectedEntityId,
      )
    ) {
      popupRef.current?.remove();
    }
  }, [entityData.features, selectedEntityId]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      popupRef.current?.remove();
      popupRef.current = null;
      setPopupOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, []);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !onMouseCoordinates) return;
    const map = mapRef.current;
    const handleMouseMove = (event: maplibregl.MapMouseEvent) => {
      onMouseCoordinates({
        longitude: event.lngLat.lng,
        latitude: event.lngLat.lat,
      });
    };
    const handleMouseLeave = () => onMouseCoordinates(null);
    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseLeave);
    return () => {
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseLeave);
    };
  }, [mapReady, onMouseCoordinates]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !onViewStateChange) return;
    const map = mapRef.current;
    const reportViewState = () => {
      const center = map.getCenter();
      onViewStateChange({
        longitude: center.lng,
        latitude: center.lat,
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      });
    };
    reportViewState();
    map.on('moveend', reportViewState);
    return () => {
      map.off('moveend', reportViewState);
    };
  }, [mapReady, onViewStateChange]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !locateRequest) return;
    mapRef.current.flyTo({
      center: [locateRequest.longitude, locateRequest.latitude],
      zoom: locateRequest.zoom ?? 8,
      duration: 700,
    });
  }, [locateRequest, mapReady]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || resetRequest === 0) return;
    mapRef.current.easeTo({
      center: INITIAL_CENTER,
      zoom: INITIAL_ZOOM,
      bearing: 0,
      pitch: 0,
      duration: 500,
    });
  }, [mapReady, resetRequest]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !catalogRef.current) return;
    const map = mapRef.current;
    const catalog = catalogRef.current;
    const flatPackage = catalog.packages[catalog.default_flat];

    if (mapMode === 'flat') {
      map.setTerrain(null);
      reportStatus('flat', catalog.default_flat, flatPackage.version, null);
      return;
    }

    const terrainPackageId = catalog.default_terrain;
    if (!terrainPackageId) {
      reportStatus(
        'terrain',
        catalog.default_flat,
        flatPackage.version,
        'MAP_TERRAIN_UNAVAILABLE',
      );
      return;
    }

    const terrainPackage = catalog.packages[terrainPackageId];
    const enableTerrain = async () => {
      try {
        const response = await fetch(terrainPackage.style_url, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('本地三维地图样式加载失败');
        const styleDocument: unknown = await response.json();
        if (!isLocalStyle(styleDocument)) {
          throw new Error('本地三维地图样式不符合离线资源约束');
        }
        const sources = styleDocument.sources as Record<string, unknown>;
        const terrainSource = sources['offline-terrain'];
        if (!isObject(terrainSource) || terrainSource.type !== 'raster-dem') {
          throw new Error('本地三维地图未定义高程资源');
        }

        const sourceUrl = terrainSource.url;
        if (typeof sourceUrl !== 'string') {
          throw new Error('本地三维地图高程资源路径无效');
        }

        const assetUrl = sourceUrl.startsWith('pmtiles://')
          ? sourceUrl.slice('pmtiles://'.length)
          : sourceUrl.startsWith('/maps/')
            ? sourceUrl
            : validateLocalMapPath(sourceUrl)
              ? resolveMapAssetUrl(terrainPackageId, sourceUrl)
              : null;
        if (!assetUrl) throw new Error('本地三维地图高程资源路径无效');

        if (!map.getSource('offline-terrain')) {
          map.addSource('offline-terrain', {
            ...terrainSource,
            url: toPmtilesUrl(assetUrl),
          } as maplibregl.SourceSpecification);
        }
        map.setTerrain({ source: 'offline-terrain', exaggeration: 1 });
        reportStatus('terrain', terrainPackageId, terrainPackage.version, null);
      } catch {
        map.setTerrain(null);
        reportStatus(
          'terrain',
          catalog.default_flat,
          flatPackage.version,
          'MAP_TERRAIN_UNAVAILABLE',
        );
      }
    };

    void enableTerrain();
  }, [mapMode, mapReady, reportStatus]);

  return (
    <div className={`osiris-map-root ${popupOpen ? 'is-popup-open' : ''}`}>
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />
      <div className="map-resource-status-host">
        <MapResourceStatus {...mapRuntimeStatus} />
      </div>
    </div>
  );
}

export default memo(OsirisMap);
