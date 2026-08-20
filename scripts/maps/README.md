# Offline Map Package Tools

These PowerShell scripts prepare and publish map packages for the offline
Windows 10/11 deployment. They only read local input directories. They do not
download tiles, contact public services, or start a network client.

The flat-map builder accepts one Protomaps Basemap PMTiles archive. Labels and
icons are intentionally omitted until matching offline glyph and sprite assets
are packaged; the generated style renders land, water, land cover, land use,
borders, and roads without external resources.

The terrain builder expects a Terrarium-encoded PMTiles archive containing
512-pixel WebP DEM tiles.

## Local inputs

```text
incoming/<flat-package-id>/
  basemap.pmtiles

incoming/<terrain-package-id>/
  terrain-dem.pmtiles
```

Build into staging:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\maps\build-flat-map.ps1 `
  -InputPath incoming\<flat-package-id> `
  -PackageId <flat-package-id> `
  -Version <version> `
  -StagingRoot deploy\map-server\data\maps\.staging

powershell -ExecutionPolicy Bypass -File scripts\maps\build-terrain-map.ps1 `
  -InputPath incoming\<terrain-package-id> `
  -PackageId <terrain-package-id> `
  -Version <version> `
  -StagingRoot deploy\map-server\data\maps\.staging
```

Validate and publish with `-Mode Development` while preparing the sub-5GB
development bundle. Use `-Mode Production` for a release package; production
removes only the development size budget and retains all path, checksum,
manifest, external-reference, and PMTiles checks.

Check the WSL verifier already stored in the local artifact directory:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\maps\check-map-tools.ps1 `
  -PmtilesExecutable artifacts\tools\pmtiles-linux-amd64 `
  -PmtilesVerifierMode WSL
```

Then validate or publish with the same executable and mode:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\maps\publish-map-bundle.ps1 `
  -PackagePath deploy\map-server\data\maps\.staging\<package-id> `
  -MapsRoot deploy\map-server\data\maps `
  -CatalogPath deploy\map-server\data\catalog.json `
  -Mode Development `
  -PmtilesExecutable artifacts\tools\pmtiles-linux-amd64 `
  -PmtilesVerifierMode WSL
```

To use a native Windows build instead, provide a trusted `pmtiles*.exe` and
set `-PmtilesVerifierMode Native`. Native mode accepts only `.exe` files; WSL
mode accepts only extensionless `pmtiles*` Linux binaries. Script and batch
files are never accepted as verifiers.

For the complete removable-media, backup, restart, and rollback procedure,
read [the map update runbook](../../docs/operations/map-update-runbook.md).
