# Offline Map Update Runbook

This runbook describes how to update the flat and 3D terrain map packages on
Windows 10/11 with Docker Desktop and WSL2. It applies to the local
`map-server` bind mount and does not change the semantic database, intelligence
packages, application images, or Docker data volumes.

Runtime map updates are local file operations. The deployed platform must never
download map data or contact a public tile service.

## Package Types

The map directory contains independent, immutable, versioned packages:

```text
deploy/map-server/data/
  catalog.json
  maps/
    <flat-package-id>/
    <terrain-package-id>/
```

The current development baseline is:

```text
flat-global-low-v2026.03.31
terrain-global-low-v2026.05.11
```

The flat package provides the global low-resolution overview map. The terrain
package provides DEM data for the 3D globe. A package manifest identifies its
version, coverage, supported zoom range, files, sizes, and SHA-256 checksums.

The development bundle must remain below 5GB. This is not a limit for the final
production map bundle. Production packages must still pass manifest, checksum,
path, PMTiles, and offline-reference validation.

## Transfer From Removable Media

Prepare and validate packages on a trusted preparation machine. Transfer the
complete package directory, including `manifest.json`, styles, PMTiles files,
and all declared resources, using an approved removable device.

On the target Windows workstation:

1. Scan the removable device according to the local operating procedure.
2. Confirm the package ID and version are new and immutable.
3. Copy the package into the repository staging directory. Do not build or
   partially copy a package directly into an active version directory.

```powershell
$packageId = '<flat-package-id>'
$sourcePackage = 'E:\offline-transfer\maps\<flat-package-id>'
$stagingPackage = "deploy\map-server\data\maps\.staging\$packageId"

New-Item -ItemType Directory -Force 'deploy\map-server\data\maps\.staging' | Out-Null
if (Test-Path -LiteralPath $stagingPackage) {
  throw "Staging package already exists: $stagingPackage"
}
Copy-Item -LiteralPath $sourcePackage -Destination $stagingPackage -Recurse
```

Replace `<flat-package-id>` with the new immutable package ID before running
the command. The current installed flat package is
`flat-global-low-v2026.03.31`; it must not be copied back into staging as a new
release.

Use the same procedure for a terrain package. Do not reuse an existing package
ID for different contents.

## Before Updating

1. Confirm the application is healthy:

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\status-offline.ps1
   ```

2. Record the active catalog and installed package directories:

   ```powershell
   Get-Content -Raw deploy\map-server\data\catalog.json
   Get-ChildItem deploy\map-server\data\maps -Directory |
     Select-Object Name, LastWriteTime
   ```

3. Ensure the catalog backup directory is writable:

   ```powershell
   New-Item -ItemType Directory -Force backups\maps | Out-Null
   ```

The publication script creates the timestamped catalog backup automatically
under:

```text
backups/maps/<yyyyMMdd-HHmmssfff>/catalog.json
```

Its default backup root is the repository-level `backups\maps`, not
`deploy\map-server\backups`.

## Validate The Package

The standard validation entry point is:

```powershell
powershell -ExecutionPolicy Bypass -File `
  scripts\maps\validate-map-bundle.ps1 `
  -PackagePath "deploy\map-server\data\maps\.staging\$packageId" `
  -Mode Development `
  -BundleRoot deploy\map-server\data\maps `
  -PmtilesExecutable artifacts\tools\pmtiles-linux-amd64 `
  -PmtilesVerifierMode WSL
```

Use `-Mode Production` for a final delivery package. Production removes only
the 5GB development budget check. It retains all integrity, path, PMTiles,
manifest, and offline-reference checks.

The WSL PMTiles verifier is a local executable. Check it before validating:

```powershell
powershell -ExecutionPolicy Bypass -File `
  scripts\maps\check-map-tools.ps1 `
  -PmtilesExecutable artifacts\tools\pmtiles-linux-amd64 `
  -PmtilesVerifierMode WSL
```

If a trusted native Windows verifier is available, use a `pmtiles*.exe` with
`-PmtilesVerifierMode Native`. Do not use PowerShell, batch, command, VBScript,
or another script as the PMTiles verifier.

Validation must confirm:

- manifest schema and package kind are valid;
- every declared file exists;
- file sizes and SHA-256 checksums match;
- coverage, coordinate system, and zoom range are valid;
- PMTiles files can be read;
- styles and resource references are local;
- the development bundle is below 5GB in Development mode.

An additional manual checksum check is allowed for incident investigation:

```powershell
Get-FileHash `
  "deploy\map-server\data\maps\.staging\$packageId\basemap.pmtiles" `
  -Algorithm SHA256
```

Do not publish a package if validation fails. Fix or rebuild it on the
preparation machine.

## Publish One Package

Publish one flat or terrain package at a time. The publication script:

1. validates the package;
2. moves it into the immutable versioned map directory;
3. backs up the active catalog;
4. adds or replaces the package entry;
5. selects it as the default for its map kind;
6. writes and validates `catalog.json.next`;
7. replaces the active catalog atomically.

Example for one flat package:

```powershell
powershell -ExecutionPolicy Bypass -File `
  scripts\maps\publish-map-bundle.ps1 `
  -PackagePath "deploy\map-server\data\maps\.staging\$packageId" `
  -MapsRoot deploy\map-server\data\maps `
  -CatalogPath deploy\map-server\data\catalog.json `
  -BackupRoot backups\maps `
  -Mode Development `
  -PmtilesExecutable artifacts\tools\pmtiles-linux-amd64 `
  -PmtilesVerifierMode WSL
```

For a production release, change only `-Mode Development` to
`-Mode Production`. To update only terrain, pass the terrain package path; the
active flat package remains unchanged. To update both modes, publish the two
packages as two separate commands and verify each result.

Do not hand-edit the active catalog during normal publication. Manual catalog
replacement is reserved for controlled rollback or disaster recovery.

## Restart Only Map Server

After a successful publication, restart only `map-server`:

```powershell
docker compose --env-file deploy\.env.offline `
  -f deploy\compose.yml restart map-server
```

This does not recreate, migrate, delete, or replace:

- PostgreSQL or its `postgres_data` volume;
- Redis or its `redis_data` volume;
- MinIO or its `minio_data` volume;
- the package archive volume;
- semantic entities, relations, review records, or audit records.

## Verify The Update

Check the catalog from the host:

```powershell
Get-Content -Raw deploy\map-server\data\catalog.json |
  ConvertFrom-Json |
  Select-Object default_flat, default_terrain
```

Check the same catalog and selected manifest inside the container. The bind
mount maps `deploy/map-server/data` to `/usr/share/nginx/html`, so the
container path is `/usr/share/nginx/html/catalog.json`; it is not
`/usr/share/nginx/html/maps/catalog.json`.

```powershell
docker compose --env-file deploy\.env.offline `
  -f deploy\compose.yml exec map-server `
  sh -c "test -r /usr/share/nginx/html/catalog.json && grep -q '$packageId' /usr/share/nginx/html/catalog.json"
```

The browser-facing local route is `/maps/catalog.json`.

Open the application in local Microsoft Edge and verify:

1. the flat map loads;
2. the 3D terrain mode loads when its package was updated;
3. the displayed package version matches the catalog;
4. aircraft, vessels, and net stations remain visible;
5. entity details, relations, review, and audit functions still work;
6. no browser request targets a non-local hostname.

Run the existing Edge acceptance test:

```powershell
node node_modules\@playwright\test\cli.js `
  test tests\e2e\offline-platform.spec.ts `
  --project=msedge
```

If only terrain fails, keep the new flat package active and roll back only
`default_terrain`. If only flat fails, roll back only `default_flat`. A map
failure must not block semantic data access.

## Rollback

Rollback is a catalog change, not a database restore.

1. Select a known-good catalog from `backups\maps\<timestamp>\catalog.json`.
2. Stop only the map server if the local file is locked:

   ```powershell
   docker compose --env-file deploy\.env.offline `
     -f deploy\compose.yml stop map-server
   ```

3. Restore only `catalog.json`:

   ```powershell
   Copy-Item `
     "backups\maps\<timestamp>\catalog.json" `
     deploy\map-server\data\catalog.json `
     -Force
   ```

4. Start and check only the map server:

   ```powershell
   docker compose --env-file deploy\.env.offline `
     -f deploy\compose.yml start map-server
   powershell -ExecutionPolicy Bypass -File scripts\windows\status-offline.ps1
   ```

Keep the failed package directory until the incident record and logs have been
saved. Do not restore PostgreSQL, Redis, MinIO, or semantic data as part of a
map rollback.

## Old Version Cleanup

Keep at least one known-good version of each package kind. Before cleanup:

- confirm the active versions from `catalog.json`;
- confirm a backup catalog exists;
- confirm the replacement passed Edge offline acceptance;
- confirm no rollback investigation is open.

Only then remove an inactive versioned directory:

```powershell
Remove-Item `
  -LiteralPath 'deploy\map-server\data\maps\flat-global-low-v2026.07.01' `
  -Recurse -Force
```

Never remove the directory named by `default_flat` or `default_terrain`.
Cleanup does not touch application images, semantic data, intelligence
packages, or Docker named volumes.

## Update Checklist

Use the release checklist in
`docs/operations/map-release-checklist.md` for every package publication.
