import type {
  MapCatalog,
  MapPackageFile,
  MapPackageKind,
  MapPackageManifest,
} from '@/lib/offline-map-types';

type OfflineMapErrorCode = 'MAP_ASSET_EXTERNAL' | 'MAP_CATALOG_INVALID';

export class OfflineMapError extends Error {
  readonly code: OfflineMapErrorCode;

  constructor(code: OfflineMapErrorCode, message: string) {
    super(message);
    this.name = 'OfflineMapError';
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodePath(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function hasSafeSegments(pathValue: string): boolean {
  const decoded = decodePath(pathValue);
  if (
    decoded === null ||
    decoded.length === 0 ||
    decoded.includes('\\') ||
    decoded.includes('\0') ||
    decoded.includes('?') ||
    decoded.includes('#')
  ) {
    return false;
  }

  return decoded.split('/').every((segment) => (
    segment.length > 0 && segment !== '.' && segment !== '..'
  ));
}

function isPackageId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) &&
    value !== '.' &&
    value !== '..'
  );
}

function isPackageKind(value: unknown): value is MapPackageKind {
  return value === 'vector' || value === 'terrain';
}

function isLocalMapsUrl(value: unknown, packageId: string): value is string {
  if (typeof value !== 'string' || !value.startsWith('/maps/')) {
    return false;
  }

  const relativePath = value.slice('/maps/'.length);
  if (!hasSafeSegments(relativePath)) {
    return false;
  }

  return relativePath.startsWith(`${packageId}/`);
}

function isCoverage(value: unknown): value is [number, number, number, number] {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    !value.every((coordinate) => Number.isFinite(coordinate))
  ) {
    return false;
  }

  const [west, south, east, north] = value;
  return (
    west >= -180 &&
    west <= 180 &&
    east >= -180 &&
    east <= 180 &&
    south >= -90 &&
    south <= 90 &&
    north >= -90 &&
    north <= 90 &&
    west < east &&
    south < north
  );
}

function isMapPackageFile(value: unknown): value is MapPackageFile {
  if (!isRecord(value)) {
    return false;
  }

  return (
    validateLocalMapPath(value.path) &&
    Number.isSafeInteger(value.size_bytes) &&
    (value.size_bytes as number) >= 0 &&
    typeof value.sha256 === 'string' &&
    /^[a-fA-F0-9]{64}$/.test(value.sha256)
  );
}

export function validateLocalMapPath(pathValue: unknown): pathValue is string {
  if (
    typeof pathValue !== 'string' ||
    pathValue.startsWith('/') ||
    pathValue.startsWith('//') ||
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(pathValue)
  ) {
    return false;
  }

  return hasSafeSegments(pathValue);
}

export function validateMapPackageManifest(
  value: unknown,
): value is MapPackageManifest {
  if (!isRecord(value)) {
    return false;
  }

  const files = value.files;
  if (
    !isPackageId(value.package_id) ||
    typeof value.version !== 'string' ||
    value.version.length === 0 ||
    !isPackageKind(value.kind) ||
    !isCoverage(value.coverage) ||
    value.coordinate_system !== 'EPSG:4326' ||
    !Number.isInteger(value.min_zoom) ||
    !Number.isInteger(value.max_zoom) ||
    (value.min_zoom as number) < 0 ||
    (value.max_zoom as number) < (value.min_zoom as number) ||
    !Array.isArray(files) ||
    files.length === 0 ||
    !files.every(isMapPackageFile)
  ) {
    return false;
  }

  const filePaths = files.map((file) => file.path);
  if (new Set(filePaths).size !== filePaths.length) {
    return false;
  }

  if (value.kind === 'terrain') {
    return (
      (value.dem_encoding === 'terrarium' || value.dem_encoding === 'mapbox') &&
      value.vertical_units === 'meters'
    );
  }

  return value.dem_encoding === undefined && value.vertical_units === undefined;
}

function validateMapCatalog(value: unknown): value is MapCatalog {
  if (
    !isRecord(value) ||
    value.catalog_version !== 1 ||
    !isPackageId(value.default_flat) ||
    !(value.default_terrain === null || isPackageId(value.default_terrain)) ||
    !isRecord(value.packages)
  ) {
    return false;
  }

  const packageEntries = Object.entries(value.packages);
  if (packageEntries.length === 0) {
    return false;
  }

  for (const [packageId, packageValue] of packageEntries) {
    if (
      !isPackageId(packageId) ||
      !isRecord(packageValue) ||
      !isPackageKind(packageValue.kind) ||
      typeof packageValue.version !== 'string' ||
      packageValue.version.length === 0 ||
      !isLocalMapsUrl(packageValue.manifest_url, packageId) ||
      !isLocalMapsUrl(packageValue.style_url, packageId)
    ) {
      return false;
    }
  }

  const flatPackage = value.packages[value.default_flat];
  if (!isRecord(flatPackage) || flatPackage.kind !== 'vector') {
    return false;
  }

  if (value.default_terrain !== null) {
    const terrainPackage = value.packages[value.default_terrain];
    if (!isRecord(terrainPackage) || terrainPackage.kind !== 'terrain') {
      return false;
    }
  }

  return true;
}

export function resolveMapAssetUrl(
  packageId: string,
  relativePath: string,
): string {
  if (!isPackageId(packageId) || !validateLocalMapPath(relativePath)) {
    throw new OfflineMapError(
      'MAP_ASSET_EXTERNAL',
      'Map assets must use a package-relative local path.',
    );
  }

  return `/maps/${packageId}/${relativePath}`;
}

export async function loadMapCatalog(
  fetcher: typeof fetch = fetch,
): Promise<MapCatalog> {
  try {
    const response = await fetcher('/maps/catalog.json');
    if (!response.ok) {
      throw new Error(`Catalog request failed with status ${response.status}.`);
    }

    const catalog: unknown = await response.json();
    if (!validateMapCatalog(catalog)) {
      throw new Error('Catalog does not match the offline map contract.');
    }

    return catalog;
  } catch (error) {
    if (
      error instanceof OfflineMapError &&
      error.code === 'MAP_CATALOG_INVALID'
    ) {
      throw error;
    }

    throw new OfflineMapError(
      'MAP_CATALOG_INVALID',
      error instanceof Error ? error.message : 'Offline map catalog is invalid.',
    );
  }
}
