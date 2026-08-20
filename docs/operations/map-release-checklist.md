# Offline Map Release Checklist

Complete this checklist for each flat or terrain package publication. Record
the package ID, version, source media identifier, operator, and date in the
release record.

## Package Intake

- [ ] Package arrived through the approved offline transfer process.
- [ ] Removable media and package were scanned according to local procedure.
- [ ] Package ID is new and immutable.
- [ ] Package contains `manifest.json` and all declared resources.
- [ ] Package is staged below `deploy/map-server/data/maps/.staging`.
- [ ] No package files are executable payloads.

## Validation

- [ ] Manifest JSON is valid.
- [ ] Package kind is `vector` or `terrain` as expected.
- [ ] Coverage, coordinate system, and zoom range are valid.
- [ ] Every declared file exists.
- [ ] Declared sizes match actual sizes.
- [ ] SHA-256 checksums match.
- [ ] PMTiles verifier passed.
- [ ] Styles and JSON resources contain no external references.
- [ ] Development 5GB budget passed when `-Mode Development` is used.
- [ ] Production package passed the same integrity checks when
      `-Mode Production` is used.

## Publication

- [ ] `publish-map-bundle.ps1` completed successfully.
- [ ] Catalog backup exists under `backups/maps/<timestamp>`.
- [ ] The new package is beside, not in place of, the previous version.
- [ ] Only the intended default (`default_flat` or `default_terrain`) changed.
- [ ] `catalog.json` is valid JSON after publication.
- [ ] No PostgreSQL, Redis, MinIO, package archive, or semantic data volume was
      changed.

## Runtime Acceptance

- [ ] Only `map-server` was restarted.
- [ ] Container catalog is readable at
      `/usr/share/nginx/html/catalog.json`.
- [ ] Browser catalog route `/maps/catalog.json` is served locally.
- [ ] Flat mode tested when applicable.
- [ ] 3D terrain mode tested when applicable.
- [ ] Displayed map package version matches the catalog.
- [ ] Aircraft, vessels, and net stations remain visible.
- [ ] Entity details, relations, review, and audit functions remain available.
- [ ] Microsoft Edge offline acceptance passed.
- [ ] Browser requests contain no non-local hostname.

## Retention And Rollback

- [ ] Previous known-good package remains installed.
- [ ] Previous catalog backup is retained.
- [ ] Rollback catalog path is recorded.
- [ ] Failed package is retained until incident review is complete.
- [ ] No active package is scheduled for deletion.
