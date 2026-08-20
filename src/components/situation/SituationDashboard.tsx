'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';

import EntityDetailsPanel from '@/components/semantic/EntityDetailsPanel';
import EntityDirectory from '@/components/semantic/EntityDirectory';
import ReconnaissanceSystemDrawer from '@/components/semantic/ReconnaissanceSystemDrawer';
import ReviewQueuePanel from '@/components/semantic/ReviewQueuePanel';
import TrackControls, {
  type TrackRange,
} from '@/components/semantic/TrackControls';
import KeyboardShortcuts from '@/components/KeyboardShortcuts';
import {
  getEntityTrack,
  listEntities,
  PlatformApiError,
} from '@/lib/platform-api';
import type {
  MapMouseCoordinates,
  MapPopupRequest,
  MapRuntimeStatus,
  MapViewState,
  OfflineMapMode,
} from '@/components/OsirisMap';
import type { SituationEntity, TrackPoint } from '@/lib/platform-types';
import {
  toEntityFeatureCollection,
  toTrackFeatureCollection,
} from '@/lib/semantic-map';

import RuntimeStatusBar from './RuntimeStatusBar';
import SituationFloatingPanel from './SituationFloatingPanel';
import SituationMapControls from './SituationMapControls';
import SituationRightRail from './SituationRightRail';
import {
  closeWorkspacePanels,
  filterVisibleEntities,
  getSituationShortcutAction,
  toggleRightPanel,
  type ReconnaissancePanelState,
  type SituationRightPanel,
} from './situation-state';
import './situation.css';

const OsirisMap = dynamic(() => import('@/components/OsirisMap'), {
  ssr: false,
});

const INITIAL_VIEW_STATE: MapViewState = {
  longitude: 0,
  latitude: 20,
  zoom: 2.5,
  bearing: 0,
  pitch: 0,
};

const INITIAL_MAP_STATUS: MapRuntimeStatus = {
  mode: 'flat',
  packageId: null,
  version: null,
  errorCode: null,
};

function displaySystem(entity: SituationEntity): string {
  return (
    entity.reconnaissance_system.trim() ||
    entity.entity_data.reconnaissance_system_name?.trim() ||
    '未标注'
  );
}

export default function SituationDashboard() {
  const [entities, setEntities] = useState<SituationEntity[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [systemVisibility, setSystemVisibility] = useState<
    Record<string, boolean>
  >({});
  const [entitiesLoading, setEntitiesLoading] = useState(true);
  const [entityError, setEntityError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<OfflineMapMode>('flat');
  const [mapStatus, setMapStatus] =
    useState<MapRuntimeStatus>(INITIAL_MAP_STATUS);
  const [viewState, setViewState] =
    useState<MapViewState>(INITIAL_VIEW_STATE);
  const [mouseCoordinates, setMouseCoordinates] =
    useState<MapMouseCoordinates | null>(null);
  const [locateRequest, setLocateRequest] = useState<{
    requestId: number;
    longitude: number;
    latitude: number;
    zoom?: number;
  } | null>(null);
  const [resetRequest, setResetRequest] = useState(0);
  const [trackRange, setTrackRange] = useState<TrackRange>({
    from: '',
    to: '',
  });
  const [trackPoints, setTrackPoints] = useState<TrackPoint[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [selectedTrackPointId, setSelectedTrackPointId] = useState<string | null>(
    null,
  );
  const [reconnaissancePanel, setReconnaissancePanel] =
    useState<ReconnaissancePanelState>('expanded');
  const [rightPanel, setRightPanel] =
    useState<SituationRightPanel>('directory');
  const [popupRequest, setPopupRequest] =
    useState<MapPopupRequest | null>(null);

  const entityRequestId = useRef(0);
  const trackRequestId = useRef(0);
  const locateRequestId = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    return () => {
      mounted.current = false;
    };
  }, []);

  const refreshEntities = useCallback(async () => {
    const requestId = ++entityRequestId.current;
    setEntitiesLoading(true);
    setEntityError(null);

    try {
      const result = await listEntities({ pageSize: 500 });
      if (!mounted.current || requestId !== entityRequestId.current) return;
      setEntities(result.items);
      setLastUpdatedAt(new Date().toISOString());
    } catch (reason: unknown) {
      if (!mounted.current || requestId !== entityRequestId.current) return;
      setEntityError(
        reason instanceof PlatformApiError
          ? reason.message
          : '实体数据加载失败，已保留上次成功数据',
      );
    } finally {
      if (mounted.current && requestId === entityRequestId.current) {
        setEntitiesLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void refreshEntities();
    }, 0);
    const intervalId = window.setInterval(() => {
      void refreshEntities();
    }, 10_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(intervalId);
    };
  }, [refreshEntities]);

  const visibleEntities = useMemo(
    () => filterVisibleEntities(entities, systemVisibility),
    [entities, systemVisibility],
  );

  const selectedEntity = useMemo(
    () =>
      visibleEntities.find(
        (entity) => entity.entity_uuid === selectedEntityId,
      ) || null,
    [selectedEntityId, visibleEntities],
  );

  const selectEntity = useCallback((entityId: string) => {
    setSelectedEntityId(entityId);
    setTrackPoints([]);
    setSelectedTrackPointId(null);
    setTrackError(null);
  }, []);

  const selectEntityFromMap = useCallback(
    (entityId: string) => {
      selectEntity(entityId);
    },
    [selectEntity],
  );

  const selectEntityFromDirectory = useCallback(
    (entityId: string) => {
      const entity = visibleEntities.find(
        (item) => item.entity_uuid === entityId,
      );
      selectEntity(entityId);
      if (
        !entity ||
        typeof entity.entity_data.longitude !== 'number' ||
        typeof entity.entity_data.latitude !== 'number'
      ) {
        return;
      }
      setLocateRequest({
        requestId: ++locateRequestId.current,
        longitude: entity.entity_data.longitude,
        latitude: entity.entity_data.latitude,
        zoom: 8,
      });
      setPopupRequest({
        requestId: Date.now(),
        entityId,
      });
    },
    [selectEntity, visibleEntities],
  );

  const openEntityDetails = useCallback(
    (entityId: string) => {
      selectEntity(entityId);
      setRightPanel('details');
    },
    [selectEntity],
  );

  const openEntityTrack = useCallback(
    (entityId: string) => {
      selectEntity(entityId);
      setRightPanel('track');
    },
    [selectEntity],
  );

  const togglePanel = useCallback(
    (panel: Exclude<SituationRightPanel, null>) => {
      setRightPanel((current) => toggleRightPanel(current, panel));
    },
    [],
  );

  const loadTrack = useCallback(async () => {
    if (!selectedEntityId) return;
    const requestId = ++trackRequestId.current;
    const entityId = selectedEntityId;
    setTrackLoading(true);
    setTrackError(null);

    try {
      const result = await getEntityTrack(entityId, {
        observedFrom: trackRange.from || undefined,
        observedTo: trackRange.to || undefined,
        pageSize: 500,
      });
      if (
        !mounted.current ||
        requestId !== trackRequestId.current ||
        entityId !== selectedEntityId
      ) {
        return;
      }
      setTrackPoints(result.items);
      setSelectedTrackPointId(null);
    } catch (reason: unknown) {
      if (!mounted.current || requestId !== trackRequestId.current) return;
      setTrackError(
        reason instanceof PlatformApiError ? reason.message : '轨迹加载失败',
      );
    } finally {
      if (mounted.current && requestId === trackRequestId.current) {
        setTrackLoading(false);
      }
    }
  }, [selectedEntityId, trackRange.from, trackRange.to]);

  const handleTrackPointSelect = useCallback(
    (pointId: string) => {
      setSelectedTrackPointId(pointId);
      const point = trackPoints.find(
        (trackPoint) => trackPoint.track_point_id === pointId,
      );
      if (!point) return;
      setLocateRequest({
        requestId: ++locateRequestId.current,
        longitude: point.longitude,
        latitude: point.latitude,
        zoom: 8,
      });
    },
    [trackPoints],
  );

  const handleSystemVisibilityChange = useCallback(
    (systemName: string, visible: boolean) => {
      setSystemVisibility((current) => ({
        ...current,
        [systemName]: visible,
      }));
      if (!visible && selectedEntityId) {
        const selected = entities.find(
          (entity) => entity.entity_uuid === selectedEntityId,
        );
        if (selected && displaySystem(selected) === systemName) {
          setSelectedEntityId(null);
          setRightPanel(null);
          setPopupRequest(null);
          setTrackPoints([]);
          setSelectedTrackPointId(null);
          setTrackError(null);
        }
      }
    },
    [entities, selectedEntityId],
  );

  const handleShowAllSystems = useCallback(() => {
    setSystemVisibility({});
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  const closePanels = useCallback(() => {
    const closed = closeWorkspacePanels(rightPanel, reconnaissancePanel);
    setRightPanel(closed.rightPanel);
  }, [reconnaissancePanel, rightPanel]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as Element)?.tagName)) {
        return;
      }
      const action = getSituationShortcutAction(event.key);
      if (!action) return;
      event.preventDefault();
      if (action === 'fullscreen') toggleFullscreen();
      if (action === 'reset') setResetRequest(Date.now());
      if (action === 'close') closePanels();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closePanels, toggleFullscreen]);

  const entityData = useMemo(
    () => toEntityFeatureCollection(visibleEntities),
    [visibleEntities],
  );
  const trackData = useMemo(
    () => toTrackFeatureCollection(trackPoints),
    [trackPoints],
  );

  const serviceStatus =
    entityError
      ? 'error'
      : entitiesLoading && entities.length === 0
        ? 'loading'
        : 'ready';

  return (
    <main className="situation-shell">
      <section className="situation-map" aria-label="态势地图">
        <OsirisMap
          entityData={entityData}
          trackData={trackData}
          selectedEntityId={selectedEntityId}
          mapMode={mapMode}
          locateRequest={locateRequest}
          popupRequest={popupRequest}
          resetRequest={resetRequest}
          onEntitySelect={selectEntityFromMap}
          onOpenEntityDetails={openEntityDetails}
          onOpenEntityTrack={openEntityTrack}
          onTrackPointSelect={(point) =>
            handleTrackPointSelect(point.track_point_id)
          }
          onMouseCoordinates={setMouseCoordinates}
          onViewStateChange={setViewState}
          onResourceStatusChange={setMapStatus}
        />
      </section>

      {entityError && (
        <div
          className="situation-map__message situation-map__message--error"
          role="status"
        >
          {entityError}
        </div>
      )}

      {!entityError &&
        !entitiesLoading &&
        entities.length > 0 &&
        visibleEntities.length === 0 && (
          <div className="situation-map__message" role="status">
            当前侦查系统均已隐藏
          </div>
        )}

      <div className="situation-recon-host">
        <ReconnaissanceSystemDrawer
          open
          displayState={reconnaissancePanel}
          entities={entities}
          visibility={systemVisibility}
          onVisibilityChange={handleSystemVisibilityChange}
          onShowAll={handleShowAllSystems}
          onOpen={() => setReconnaissancePanel('expanded')}
          onCollapse={() => setReconnaissancePanel('collapsed')}
          onClose={() => setReconnaissancePanel('closed')}
        />
      </div>

      <SituationRightRail
        activePanel={rightPanel}
        hasSelection={Boolean(selectedEntity)}
        refreshing={entitiesLoading}
        onToggle={togglePanel}
        onRefresh={() => void refreshEntities()}
      />

      {rightPanel === 'directory' && (
        <SituationFloatingPanel
          title="实体目录"
          onClose={() => setRightPanel(null)}
        >
          <EntityDirectory
            entities={visibleEntities}
            selectedId={selectedEntityId}
            searchTerm={searchTerm}
            loading={entitiesLoading}
            onSearchChange={setSearchTerm}
            onSelect={selectEntityFromDirectory}
          />
        </SituationFloatingPanel>
      )}

      {rightPanel === 'details' && (
        <SituationFloatingPanel
          title="当前实体"
          onClose={() => setRightPanel(null)}
        >
          <EntityDetailsPanel entity={selectedEntity} />
        </SituationFloatingPanel>
      )}

      {rightPanel === 'track' && (
        <SituationFloatingPanel
          title="历史轨迹"
          onClose={() => setRightPanel(null)}
        >
          {selectedEntity ? (
            <TrackControls
              range={trackRange}
              points={trackPoints}
              selectedPointId={selectedTrackPointId}
              loading={trackLoading}
              error={trackError}
              onRangeChange={setTrackRange}
              onLoad={() => void loadTrack()}
              onPointSelect={handleTrackPointSelect}
            />
          ) : (
            <div className="semantic-empty semantic-empty--large">
              请先选择实体
            </div>
          )}
        </SituationFloatingPanel>
      )}

      {rightPanel === 'review' && (
        <SituationFloatingPanel
          title="审核队列"
          onClose={() => setRightPanel(null)}
        >
          <ReviewQueuePanel onResolved={() => void refreshEntities()} />
        </SituationFloatingPanel>
      )}

      {rightPanel && (
        <span className="sr-only">
          当前打开面板：{rightPanel}
        </span>
      )}

      <SituationMapControls
        mapMode={mapMode}
        onMapModeChange={setMapMode}
        onReset={() => setResetRequest(Date.now())}
        onFullscreen={toggleFullscreen}
      />

      <RuntimeStatusBar
        serviceStatus={serviceStatus}
        mapStatus={mapStatus}
        entityCount={entities.length}
        visibleEntityCount={visibleEntities.length}
        updatedAt={lastUpdatedAt}
        mouseCoordinates={mouseCoordinates}
        viewState={viewState}
      />

      <KeyboardShortcuts />
    </main>
  );
}
