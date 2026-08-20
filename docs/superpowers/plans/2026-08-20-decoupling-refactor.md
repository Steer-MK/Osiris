# OSIRIS Decoupling Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete characterization-test safety net, then decouple the frontend and backend without changing observable behavior.

**Architecture:** Execute three independently verifiable phases in strict order: test safety net, frontend extraction, backend extraction. Preserve all public routes, component props, module import paths, database metadata, transaction boundaries, deployment contracts, and currently observable defects.

**Tech Stack:** Next.js 16, React 19, TypeScript 5, Vitest, Testing Library, MapLibre GL, FastAPI, Pydantic 2, SQLAlchemy 2, pytest, PostgreSQL/PostGIS, Alembic, Docker Compose, PowerShell.

---

## Plan Set

1. `docs/superpowers/plans/2026-08-20-characterization-tests.md`
2. `docs/superpowers/plans/2026-08-20-frontend-decoupling.md`
3. `docs/superpowers/plans/2026-08-20-backend-decoupling.md`

The approved design is:

- `docs/superpowers/specs/2026-08-20-decoupling-refactor-design.md`

## Global Execution Rules

- Do not start the frontend plan until every non-Docker test in the characterization plan passes.
- Do not start the backend plan until the frontend plan passes lint, type checking, tests, and production build.
- Do not declare the backend complete until the PostgreSQL/PostGIS integration suite passes.
- A test that exposes a current defect must assert the current result, not the desired result.
- Do not update visible text, CSS class names, endpoint paths, response fields, migration history, Compose service names, or PowerShell parameters.
- Keep compatibility re-exports in the original modules throughout this plan set.
- The workspace currently has no Git repository. Create a local baseline before implementation so every extraction has a reversible commit.

### Task 1: Establish Version-Control Baseline

**Files:**
- Verify: `.gitignore`
- Verify: `REBUILD_BASELINE.md`
- Create: `.git/` through `git init`

- [ ] **Step 1: Confirm ignored generated files**

Run:

```powershell
Get-Content -Raw .gitignore
```

Expected: `node_modules`, `.next`, Python environments, caches, screenshots, temporary artifacts, and deployment secrets are ignored.

- [ ] **Step 2: Initialize the repository**

Run:

```powershell
git init
git status --short
```

Expected: Git reports the project files as untracked and does not list ignored generated directories.

- [ ] **Step 3: Create the accepted source baseline**

Run:

```powershell
git add .
git commit -m "chore: establish clean rebuild baseline"
git tag refactor-baseline
```

Expected: one root commit containing the accepted rebuild plus the approved design and plan documents, tagged `refactor-baseline`.

### Task 2: Execute Characterization-Test Plan

**Files:**
- Follow: `docs/superpowers/plans/2026-08-20-characterization-tests.md`

- [ ] **Step 1: Execute every task in the characterization plan**

Use the commands and commits from that document in order.

- [ ] **Step 2: Record the passing fast-suite baseline**

Run:

```powershell
npm run lint
npm run typecheck
npm test
python -m pytest backend/tests -m "not integration" -q
```

Expected: all commands exit with code `0`.

- [ ] **Step 3: Record the Docker integration baseline**

Run the integration command from the characterization plan in an environment with Docker Engine access.

Expected: migrations, database contracts, spatial queries, transaction rollback, and row-lock tests pass.

### Task 3: Execute Frontend-Decoupling Plan

**Files:**
- Follow: `docs/superpowers/plans/2026-08-20-frontend-decoupling.md`

- [ ] **Step 1: Execute every frontend task in order**

Do not combine map, review, dashboard, and API-client extractions into one commit.

- [ ] **Step 2: Verify the frontend gate**

Run:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Expected: all commands exit with code `0`; characterization snapshots and assertions remain unchanged.

### Task 4: Execute Backend-Decoupling Plan

**Files:**
- Follow: `docs/superpowers/plans/2026-08-20-backend-decoupling.md`

- [ ] **Step 1: Execute every backend task in order**

Keep old import paths as re-exports until the final verification task.

- [ ] **Step 2: Verify the complete project**

Run:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
python -m ruff check backend
python -m pytest backend/tests -m "not integration" -q
```

Expected: all commands exit with code `0`.

- [ ] **Step 3: Verify PostgreSQL/PostGIS behavior**

Run the integration command from the characterization plan.

Expected: all integration tests pass with no Alembic migration added.

- [ ] **Step 4: Verify migration and compatibility surfaces**

Run:

```powershell
git diff --name-only refactor-baseline -- backend/migrations
Push-Location backend
python -c "from app.main import app; from app.services.record_service import RecordService; from app.db.models import Entity; print(app.title, RecordService.__name__, Entity.__tablename__)"
Pop-Location
git diff --check
```

Expected:

- no migration file is listed;
- output contains `OSIRIS Semantic Platform API RecordService entities`;
- `git diff --check` exits with code `0`.
