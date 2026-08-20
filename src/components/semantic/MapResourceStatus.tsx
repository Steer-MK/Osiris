export type OfflineMapMode = 'flat' | 'terrain';

export interface MapResourceStatusProps {
  mode: OfflineMapMode;
  packageId: string | null;
  version: string | null;
  errorCode: string | null;
}

function displayVersion(version: string | null): string | null {
  if (!version) return null;
  return version.startsWith('v') ? version : `v${version}`;
}

export default function MapResourceStatus({
  mode,
  packageId,
  version,
  errorCode,
}: MapResourceStatusProps) {
  const versionText = displayVersion(version);

  if (errorCode === 'MAP_CATALOG_INVALID') {
    return (
      <div className="map-resource-status map-resource-status--warning" role="status">
        <strong>本地地图不可用</strong>
        <span>请检查地图资源目录</span>
        <span>{errorCode}</span>
      </div>
    );
  }

  if (errorCode === 'MAP_TERRAIN_UNAVAILABLE') {
    return (
      <div className="map-resource-status map-resource-status--warning" role="status">
        <strong>三维地形不可用</strong>
        <span>已保持平面地图</span>
        {packageId ? <span>{packageId}</span> : null}
        {versionText ? <span>{versionText}</span> : null}
        <span>{errorCode}</span>
      </div>
    );
  }

  return (
    <div className="map-resource-status" role="status">
      <strong>{mode === 'terrain' ? '三维地形' : '平面地图'}</strong>
      {packageId ? <span>{packageId}</span> : null}
      {versionText ? <span>{versionText}</span> : null}
    </div>
  );
}
