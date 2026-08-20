# OSIRIS Offline Runbook

This runbook covers the first delivery on Windows 10/11 64-bit with Docker Desktop using the WSL2 engine. It does not cover Windows Server.

## Prerequisites

- Windows 10/11 64-bit with WSL2 enabled.
- Docker Desktop running with the WSL2 backend.
- At least 8 GB RAM available to Docker Desktop.
- The offline image bundle loaded into Docker Desktop.
- A local flat map package mounted at `deploy/map-server/data`.

The runtime must not pull images or call external services. `deploy/.env.offline` must use image tags already present locally. Legacy public-feed routes are removed from the delivered web application; semantic APIs, storage, and map resources are served only by the local Compose network.

## Load The Offline Bundle

Load the exported images on a connected preparation machine or from removable media:

```powershell
docker load -i .\images\osiris-web.tar
docker load -i .\images\osiris-backend.tar
docker load -i .\images\postgis.tar
docker load -i .\images\redis.tar
docker load -i .\images\minio.tar
docker load -i .\images\map-server.tar
```

Verify the tags match `deploy/.env.offline`.

Map packages are transferred in the same way, but are published separately
from application images. Copy a complete, validated package into
`deploy\map-server\data\maps\.staging`; do not overwrite an active versioned
directory. The detailed transfer, validation, publication, Edge acceptance,
rollback, and cleanup procedure is in
`docs/operations/map-update-runbook.md`.

## Configure And Start

```powershell
Copy-Item deploy\.env.offline.example deploy\.env.offline
notepad deploy\.env.offline
powershell -ExecutionPolicy Bypass -File scripts\windows\start-offline.ps1
powershell -ExecutionPolicy Bypass -File scripts\windows\status-offline.ps1
```

Open `http://127.0.0.1:3000`. The API health endpoint is available inside the Compose network and can be checked through the API container:

```powershell
docker compose --env-file deploy\.env.offline -f deploy\compose.yml exec api python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"
```

## Load Unified Records

The current version accepts already-normalized aircraft and vessel records
through the local `/records` API. File adapters, package manifests, source
record persistence, and format normalization are not part of this release.

## Review Identity Matches

Open the semantic workspace from the database icon in the OSIRIS tool rail, then select `REVIEW`. Confirm, reject, reassign, create, or defer a candidate. Every action creates a review record and audit event.

## Backup And Restore

Back up the database and object volume without deleting active volumes:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\backup-offline.ps1
```

Restore requires an explicit backup directory and stops services before writing:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\restore-offline.ps1 .\backups\2026-08-13T120000
```

## Logs And Health

```powershell
docker compose --env-file deploy\.env.offline -f deploy\compose.yml logs --tail=200 api
docker compose --env-file deploy\.env.offline -f deploy\compose.yml ps
powershell -ExecutionPolicy Bypass -File scripts\windows\status-offline.ps1
```

Investigate a service marked `unhealthy` before submitting more records. Do not delete volumes as part of routine recovery.

## Clean Shutdown

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\stop-offline.ps1
```

This stops containers and preserves named volumes. Use the restore script for controlled data replacement.

## Offline Acceptance

Backend acceptance tests:

```powershell
uv run --offline --project backend python -m pytest backend\tests -q
```

Frontend tests and build:

```powershell
npm test -- --run
npm run build
```

Browser smoke coverage uses the locally installed Microsoft Edge and the Playwright package from `node_modules`:

```powershell
node node_modules\@playwright\test\cli.js test tests/e2e/offline-platform.spec.ts --project=msedge
```

The smoke test blocks every request whose hostname is not `127.0.0.1` or `localhost`.

## Update Map Resources

Map package replacement, validation, catalog switching, rollback, and old
version cleanup are documented in
`docs/operations/map-update-runbook.md`.
