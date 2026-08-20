# OSIRIS Clean Rebuild Baseline

Created from the manually accepted project state on August 20, 2026.

## Included

- Current Next.js frontend source and public assets.
- Current FastAPI semantic backend.
- Alembic migrations through revision `004_remove_ingestion_and_record_source`.
- Offline deployment configuration and Windows scripts.
- Flat and terrain offline PMTiles resources.
- Demo unified records.
- Offline operation and map update manuals.
- Dependency manifests and lock files.

## Excluded

- Git history and local Git metadata.
- Unit, integration, end-to-end, and contract tests.
- Planning documents, design specifications, and task notes.
- The upstream OSIRIS reference copy under `scratch/`.
- `node_modules`, Python virtual environments, Next.js build output, caches,
  screenshots, backups, incoming files, and old runtime artifacts.
- Removed ingestion adapters, package-import code, and obsolete intelligence
  package fixtures.

## Main Entry Points

- Frontend: `src/app/page.tsx`
- Situation workspace: `src/components/situation/SituationDashboard.tsx`
- Map: `src/components/OsirisMap.tsx`
- Frontend API client: `src/lib/platform-api.ts`
- Backend API: `backend/app/main.py`
- Record processing: `backend/app/services/record_service.py`
- Entity and track query: `backend/app/services/query_service.py`
- Database models: `backend/app/db/models.py`
- Offline deployment: `deploy/compose.yml`

## Development Setup

Frontend:

```powershell
npm install
npm run dev
```

Backend:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
```

Set `OSIRIS_DATABASE_URL`, run `alembic upgrade head`, then start:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

See `docs/operations/offline-runbook.md` for the complete offline deployment
workflow and `docs/operations/map-update-runbook.md` for map replacement.
