export type MapPackageKind = 'vector' | 'terrain';

export interface MapPackageFile {
  path: string;
  size_bytes: number;
  sha256: string;
}

export interface MapPackageManifest {
  package_id: string;
  version: string;
  kind: MapPackageKind;
  coverage: [number, number, number, number];
  coordinate_system: 'EPSG:4326';
  min_zoom: number;
  max_zoom: number;
  dem_encoding?: 'terrarium' | 'mapbox';
  vertical_units?: 'meters';
  files: MapPackageFile[];
}

export interface MapCatalog {
  catalog_version: 1;
  default_flat: string;
  default_terrain: string | null;
  packages: Record<
    string,
    {
      kind: MapPackageKind;
      version: string;
      manifest_url: string;
      style_url: string;
    }
  >;
}
