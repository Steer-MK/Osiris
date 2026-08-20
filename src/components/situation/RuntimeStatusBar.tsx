'use client';

import type {
  MapMouseCoordinates,
  MapRuntimeStatus,
  MapViewState,
} from '@/components/OsirisMap';

interface Props {
  serviceStatus: 'loading' | 'ready' | 'error';
  mapStatus: MapRuntimeStatus;
  entityCount: number;
  visibleEntityCount: number;
  updatedAt: string | null;
  mouseCoordinates: MapMouseCoordinates | null;
  viewState: MapViewState;
}

const SERVICE_LABELS: Record<Props['serviceStatus'], string> = {
  loading: '连接中',
  ready: '本地服务正常',
  error: '服务异常',
};

function formatTime(value: string | null): string {
  if (!value) return '未更新';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleTimeString('zh-CN', { hour12: false })
    : '未更新';
}

export default function RuntimeStatusBar({
  serviceStatus,
  mapStatus,
  entityCount,
  visibleEntityCount,
  updatedAt,
}: Props) {
  return (
    <aside className="situation-runtime-status" aria-label="运行状态">
      <span className={`situation-runtime-status__service is-${serviceStatus}`}>
        <i aria-hidden="true" />
        {SERVICE_LABELS[serviceStatus]}
      </span>
      <span>
        地图：{mapStatus.mode === 'terrain' ? '三维' : '平面'}
        {mapStatus.version ? ` ${mapStatus.version}` : ''}
      </span>
      <span>
        实体：{visibleEntityCount}/{entityCount}
      </span>
      <span>更新时间：{formatTime(updatedAt)}</span>
    </aside>
  );
}
