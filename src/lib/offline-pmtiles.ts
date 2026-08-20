import maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';

import {
  OfflineMapError,
  validateLocalMapPath,
} from '@/lib/offline-map-catalog';

const LOCAL_MAP_ROOT = '/maps/';

let protocolRegistered = false;

export function registerOfflinePmtilesProtocol(
  addProtocol: typeof maplibregl.addProtocol = maplibregl.addProtocol,
): void {
  if (protocolRegistered) {
    return;
  }

  const protocol = new Protocol();
  addProtocol('pmtiles', protocol.tile);
  protocolRegistered = true;
}

export function toPmtilesUrl(assetUrl: string): string {
  if (
    !assetUrl.startsWith(LOCAL_MAP_ROOT) ||
    !validateLocalMapPath(assetUrl.slice(LOCAL_MAP_ROOT.length))
  ) {
    throw new OfflineMapError(
      'MAP_ASSET_EXTERNAL',
      'PMTiles archives must use a same-origin /maps/ path.',
    );
  }

  return `pmtiles://${assetUrl}`;
}
