# OSIRIS Characterization Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish fast and Docker-backed tests that lock the current frontend, backend, database, and offline-deployment behavior before structural refactoring.

**Architecture:** Fast tests use deterministic substitutes for browser APIs, MapLibre, service collaborators, and SQLAlchemy sessions. PostgreSQL/PostGIS-only behavior runs in a separate integration suite against an isolated database created through Docker Compose.

**Tech Stack:** Vitest, Testing Library, jsdom, FastAPI TestClient/httpx, pytest, SQLAlchemy, PostgreSQL/PostGIS, Alembic, PyYAML, Docker Compose.

---

## File Map

Create:

```text
vitest.config.ts
tests/frontend/setup.ts
tests/frontend/fixtures/entities.ts
tests/frontend/lib/semantic-map.test.ts
tests/frontend/lib/offline-map-catalog.test.ts
tests/frontend/lib/platform-api.test.ts
tests/frontend/app/platform-api-route.test.ts
tests/frontend/components/review-queue-panel.test.tsx
tests/frontend/components/situation-dashboard.test.tsx
tests/frontend/components/osiris-map.test.tsx
backend/tests/conftest.py
backend/tests/test_api_contract.py
backend/tests/test_domain_and_projection.py
backend/tests/test_record_service.py
backend/tests/test_review_and_recompute.py
backend/tests/test_operations_contract.py
backend/tests/integration/compose.yml
backend/tests/integration/conftest.py
backend/tests/integration/test_database_contract.py
backend/tests/integration/test_semantic_workflows.py
scripts/test-integration.ps1
```

Modify:

```text
package.json
package-lock.json
backend/pyproject.toml
```

### Task 1: Install and Configure Frontend Test Infrastructure

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `vitest.config.ts`
- Create: `tests/frontend/setup.ts`

- [ ] **Step 1: Add deterministic test scripts and dependencies**

Run:

```powershell
npm install
npm install --save-dev @testing-library/dom @testing-library/jest-dom @testing-library/react @testing-library/user-event jsdom
```

Expected: `node_modules` exists and `package-lock.json` records the added development dependencies.

- [ ] **Step 2: Add scripts to `package.json`**

Use these script values:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:live": "RUN_LIVE_TESTS=1 vitest run"
  }
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/frontend/setup.ts'],
    include: ['tests/frontend/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true,
  },
});
```

- [ ] **Step 4: Create `tests/frontend/setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
```

- [ ] **Step 5: Verify the empty frontend test runner**

Run:

```powershell
npm test -- --passWithNoTests
npm run typecheck
```

Expected: both commands exit with code `0`.

- [ ] **Step 6: Commit**

```powershell
git add package.json package-lock.json vitest.config.ts tests/frontend/setup.ts
git commit -m "test: configure frontend test infrastructure"
```

### Task 2: Characterize Frontend Pure Functions

**Files:**
- Create: `tests/frontend/fixtures/entities.ts`
- Create: `tests/frontend/lib/semantic-map.test.ts`
- Create: `tests/frontend/lib/offline-map-catalog.test.ts`
- Test: `src/lib/semantic-map.ts`
- Test: `src/lib/offline-map-catalog.ts`
- Test: `src/components/situation/situation-state.ts`

- [ ] **Step 1: Create a complete entity fixture factory**

```ts
import type {
  EntityData,
  SituationEntity,
  TrackPoint,
} from '@/lib/platform-types';

type EntityFixtureOverrides = Omit<
  Partial<SituationEntity>,
  'entity_data'
> & {
  entity_data?: Partial<EntityData>;
};

export function entityFixture(
  overrides: EntityFixtureOverrides = {},
): SituationEntity {
  const { entity_data: entityDataOverrides, ...entityOverrides } = overrides;
  const id = overrides.entity_uuid ?? '00000000-0000-0000-0000-000000000001';
  return {
    entity_uuid: id,
    entity_type: 'aircraft',
    reconnaissance_system: 'radar-a',
    identity_status: 'IDENTIFIED',
    entity_data: {
      entity_uuid: id,
      entity_type: 'aircraft',
      reconnaissance_system: 'radar-a',
      identity_status: 'IDENTIFIED',
      observed_at: '2026-08-20T00:00:00Z',
      longitude: 120,
      latitude: 30,
      altitude_m: 1000,
      english_name: null,
      target_name: 'Alpha',
      callsign: null,
      batch_number: null,
      tail_number: null,
      country: null,
      service: null,
      affiliation: null,
      target_nature: null,
      target_category: null,
      aircraft_model: null,
      ship_class: null,
      category: null,
      reconnaissance_system_name: null,
      identification_number: null,
      registration_number: null,
      ip: null,
      mmsi: null,
      imo: null,
      transponder_number: null,
      radar_station_number: null,
      _meta: {},
      ...entityDataOverrides,
    },
    updated_at: '2026-08-20T00:00:01Z',
    ...entityOverrides,
  };
}

export function trackPointFixture(
  id: string,
  observedAt: string,
  longitude: number,
  latitude: number,
): TrackPoint {
  return {
    track_point_id: id,
    entity_uuid: '00000000-0000-0000-0000-000000000001',
    unified_record_id: `record-${id}`,
    observed_at: observedAt,
    longitude,
    latitude,
  };
}
```

- [ ] **Step 2: Write semantic-map characterization tests**

```ts
import { describe, expect, it } from 'vitest';
import {
  toEntityFeatureCollection,
  toTrackFeatureCollection,
} from '@/lib/semantic-map';
import {
  entityFixture,
  trackPointFixture,
} from '../../fixtures/entities';

describe('semantic map conversion', () => {
  it('filters invalid entity coordinates', () => {
    const valid = entityFixture();
    const invalid = entityFixture({
      entity_uuid: 'invalid',
      entity_data: { ...entityFixture().entity_data, longitude: 181 },
    });

    expect(toEntityFeatureCollection([valid, invalid]).features).toHaveLength(1);
  });

  it('sorts track points without mutating the caller array', () => {
    const later = trackPointFixture('b', '2026-08-20T01:00:00Z', 121, 31);
    const firstTie = trackPointFixture('a', '2026-08-20T00:00:00Z', 119, 29);
    const secondTie = trackPointFixture('b', '2026-08-20T00:00:00Z', 120, 30);
    const input = [later, secondTie, firstTie];

    const result = toTrackFeatureCollection(input);

    expect(input).toEqual([later, secondTie, firstTie]);
    expect(result.features[0]).toMatchObject({
      geometry: {
        type: 'LineString',
        coordinates: [[119, 29], [120, 30], [121, 31]],
      },
    });
  });

  it('does not create a line for fewer than two valid points', () => {
    const result = toTrackFeatureCollection([
      trackPointFixture('a', '2026-08-20T00:00:00Z', 120, 30),
    ]);
    expect(result.features.map((feature) => feature.geometry.type)).toEqual([
      'Point',
    ]);
  });
});
```

- [ ] **Step 3: Write offline-map contract tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  loadMapCatalog,
  resolveMapAssetUrl,
  validateLocalMapPath,
  validateMapPackageManifest,
} from '@/lib/offline-map-catalog';

describe('offline map contracts', () => {
  it.each(['../x', 'x\\y', 'http://host/x', '/rooted', 'x?query'])(
    'rejects unsafe local path %s',
    (value) => expect(validateLocalMapPath(value)).toBe(false),
  );

  it('resolves a package-relative asset', () => {
    expect(resolveMapAssetUrl('flat-cn', 'tiles/base.pmtiles')).toBe(
      '/maps/flat-cn/tiles/base.pmtiles',
    );
  });

  it('rejects malformed terrain manifests', () => {
    expect(
      validateMapPackageManifest({
        package_id: 'terrain-cn',
        version: '1',
        kind: 'terrain',
        coverage: [-180, -90, 180, 90],
        coordinate_system: 'EPSG:4326',
        min_zoom: 0,
        max_zoom: 10,
        files: [{ path: 'terrain.pmtiles', size_bytes: 1, sha256: 'a'.repeat(64) }],
      }),
    ).toBe(false);
  });

  it('maps fetch failures to MAP_CATALOG_INVALID', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(loadMapCatalog(fetcher)).rejects.toMatchObject({
      code: 'MAP_CATALOG_INVALID',
      message: 'offline',
    });
  });
});
```

- [ ] **Step 4: Run tests**

Run:

```powershell
npm test -- tests/frontend/lib/semantic-map.test.ts tests/frontend/lib/offline-map-catalog.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add tests/frontend/fixtures/entities.ts tests/frontend/lib
git commit -m "test: characterize frontend pure behavior"
```

### Task 3: Characterize Frontend API and Proxy Contracts

**Files:**
- Create: `tests/frontend/lib/platform-api.test.ts`
- Create: `tests/frontend/app/platform-api-route.test.ts`
- Test: `src/lib/platform-api.ts`
- Test: `src/app/platform-api/[...path]/route.ts`

- [ ] **Step 1: Write API-client tests**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getEntityTrack,
  listEntities,
  PlatformApiError,
  resolveReviewTask,
} from '@/lib/platform-api';

afterEach(() => vi.unstubAllGlobals());

describe('platform API client', () => {
  it('serializes entity filters with the current parameter names', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [], page: 2, page_size: 25, total: 0 })),
    );
    vi.stubGlobal('fetch', fetchMock);

    await listEntities({
      entityType: 'aircraft',
      page: 2,
      pageSize: 25,
      boundingBox: [100, 20, 130, 40],
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/platform-api/entities?entity_type=aircraft&page=2&page_size=25&min_lon=100&min_lat=20&max_lon=130&max_lat=40',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('serializes review decisions with snake_case backend fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        task_id: 'task-1',
        status: 'RESOLVED',
        action: 'assign_existing',
        entity_uuid: 'entity-1',
      })),
    );
    vi.stubGlobal('fetch', fetchMock);

    await resolveReviewTask('task-1', {
      action: 'assign_existing',
      actor: 'analyst',
      rationale: 'match',
      targetEntityId: 'entity-1',
    });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      task_id: 'task-1',
      action: 'assign_existing',
      actor: 'analyst',
      rationale: 'match',
      target_entity_id: 'entity-1',
    });
  });

  it('throws PlatformApiError with backend details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'NOT_FOUND', message: 'missing', details: { id: 1 } } }),
        { status: 404 },
      ),
    ));

    await expect(getEntityTrack('missing')).rejects.toMatchObject({
      name: 'PlatformApiError',
      code: 'NOT_FOUND',
      message: 'missing',
      status: 404,
      details: { id: 1 },
    } satisfies Partial<PlatformApiError>);
  });
});
```

- [ ] **Step 2: Write proxy URL tests**

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { buildPlatformApiUrl } from '@/app/platform-api/[...path]/route';

const original = process.env.OSIRIS_API_URL;

afterEach(() => {
  if (original === undefined) delete process.env.OSIRIS_API_URL;
  else process.env.OSIRIS_API_URL = original;
});

describe('platform API proxy URL', () => {
  it('encodes every path segment and preserves search', () => {
    process.env.OSIRIS_API_URL = 'http://api:8000/';
    expect(buildPlatformApiUrl(['entities', 'a/b'], '?page=2')).toBe(
      'http://api:8000/entities/a%2Fb?page=2',
    );
  });

  it.each(['https://api:8000', 'http://example.com', 'http://user:pass@api'])(
    'rejects unsafe backend URL %s',
    (value) => {
      process.env.OSIRIS_API_URL = value;
      expect(() => buildPlatformApiUrl(['health'], '')).toThrow(
        'OSIRIS_API_URL must use HTTP and host api, localhost, or 127.0.0.1',
      );
    },
  );
});
```

- [ ] **Step 3: Run tests**

Run:

```powershell
npm test -- tests/frontend/lib/platform-api.test.ts tests/frontend/app/platform-api-route.test.ts
```

Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add tests/frontend/lib/platform-api.test.ts tests/frontend/app/platform-api-route.test.ts
git commit -m "test: characterize frontend API contracts"
```

### Task 4: Characterize Review, Dashboard, and Map Components

**Files:**
- Create: `tests/frontend/components/review-queue-panel.test.tsx`
- Create: `tests/frontend/components/situation-dashboard.test.tsx`
- Create: `tests/frontend/components/osiris-map.test.tsx`
- Test: `src/components/semantic/ReviewQueuePanel.tsx`
- Test: `src/components/situation/SituationDashboard.tsx`
- Test: `src/components/OsirisMap.tsx`

- [ ] **Step 1: Write review helper and queue tests**

Mock `@/lib/platform-api`, use fake timers for the initial zero-delay load, and assert:

```ts
expect(validateReviewDecision({
  action: 'assign_existing',
  rationale: ' ',
  targetEntityId: '',
})).toBe('请填写审核理由');

expect(formatReviewTaskConflict(task)).toEqual({
  conflicts: [
    { key: 'tail_number', value: 'A-01' },
    { key: 'batch_number', value: '未提供' },
  ],
  matchedEntityIds: ['entity-1'],
});
```

Render `ReviewQueuePanel`, resolve the three list calls with PENDING, RESOLVED, and REJECTED pages, then assert the pending and processed counts. Submit `assign_existing` and assert the exact decision payload, one reload, draft removal, and one `onResolved` call. Add a controlled concurrent-load test that records the current last-settled-result behavior instead of imposing latest-request-wins behavior.

- [ ] **Step 2: Write dashboard tests**

Mock dynamic `OsirisMap`, `listEntities`, and `getEntityTrack`. Cover:

- the zero-delay initial entity load;
- the 10-second polling interval;
- retention of previously rendered entities after a later request rejects;
- exact `pageSize: 500` entity request;
- exact track range request;
- directory selection producing the current locate and popup requests;
- the currently observable stale-track result when a controlled old request settles after entity selection changes.

Use deferred Promises so request completion order is deterministic.

- [ ] **Step 3: Write a reusable MapLibre fake in the map test**

The fake must implement the exact methods used by `OsirisMap`:

```ts
class FakeMap {
  handlers = new Map<string, Set<(...args: never[]) => void>>();
  sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
  addSource = vi.fn((id: string) => {
    this.sources.set(id, { setData: vi.fn() });
  });
  addLayer = vi.fn();
  getSource = vi.fn((id: string) => this.sources.get(id));
  on = vi.fn((event: string, layerOrHandler: unknown, handler?: unknown) => {
    const listener = typeof layerOrHandler === 'function' ? layerOrHandler : handler;
    const key = handler ? `${event}:${String(layerOrHandler)}` : event;
    const set = this.handlers.get(key) ?? new Set();
    set.add(listener as (...args: never[]) => void);
    this.handlers.set(key, set);
    return this;
  });
  off = vi.fn();
  remove = vi.fn();
  flyTo = vi.fn();
  easeTo = vi.fn();
  setTerrain = vi.fn();
  getCanvas = vi.fn(() => ({ style: { cursor: '' } }));
  getCenter = vi.fn(() => ({ lng: 0, lat: 20 }));
  getZoom = vi.fn(() => 2.5);
  getBearing = vi.fn(() => 0);
  getPitch = vi.fn(() => 0);
  emit(key: string, value?: unknown) {
    for (const handler of this.handlers.get(key) ?? []) {
      handler(value as never);
    }
  }
}
```

Mock `maplibre-gl`, `loadMapCatalog`, PMTiles registration, and `fetch`. Assert:

- catalog failure creates the background map and reports `MAP_CATALOG_INVALID`;
- `load` installs the three sources and six current situation layers;
- prop changes call `setData` with entity, selected entity, and track collections;
- locate and reset requests call `flyTo` and `easeTo` with current values;
- unmount records the current number of `remove()` calls;
- controlled terrain Promise completion records the current rapid `terrain -> flat` result.

- [ ] **Step 4: Run component tests**

Run:

```powershell
npm test -- tests/frontend/components
```

Expected: PASS with deterministic fake timers and deferred Promises.

- [ ] **Step 5: Commit**

```powershell
git add tests/frontend/components
git commit -m "test: characterize frontend component orchestration"
```

### Task 5: Configure Backend Tests and Lock API Contracts

**Files:**
- Modify: `backend/pyproject.toml`
- Create: `backend/tests/conftest.py`
- Create: `backend/tests/test_api_contract.py`

- [ ] **Step 1: Install backend development dependencies**

Run:

```powershell
python -m pip install -e "backend[dev]"
```

Expected: FastAPI, SQLAlchemy, pytest, httpx, pytest-cov, and Ruff import successfully.

- [ ] **Step 2: Add pytest markers**

Append to `backend/pyproject.toml`:

```toml
[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["."]
markers = [
    "integration: requires an isolated PostgreSQL/PostGIS database",
]
```

- [ ] **Step 3: Create API service stubs in `backend/tests/conftest.py`**

```py
from dataclasses import dataclass
from types import SimpleNamespace
from uuid import UUID

import pytest
from fastapi.testclient import TestClient

from app.api.dependencies import ServiceContainer
from app.main import create_app


@dataclass
class StubService:
    result: object = None
    error: Exception | None = None

    def __getattr__(self, _name: str):
        def call(*_args, **_kwargs):
            if self.error is not None:
                raise self.error
            return self.result
        return call


@pytest.fixture
def services() -> ServiceContainer:
    return ServiceContainer(
        records=StubService(),
        entities=StubService(),
        review=StubService(),
        recompute=StubService(),
        audit=StubService(),
    )


@pytest.fixture
def client(services: ServiceContainer) -> TestClient:
    return TestClient(create_app(services=services))
```

- [ ] **Step 4: Write exact API response tests**

Cover:

```py
def test_health_contract(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


def test_invalid_entity_query_uses_validation_envelope(client):
    response = client.get("/entities?min_lon=10")
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["error"]["message"] == "request validation failed"
    assert isinstance(body["error"]["details"], list)


def test_missing_entity_uses_not_found_envelope(client, services):
    services.entities.result = None
    response = client.get("/entities/00000000-0000-0000-0000-000000000001")
    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "NOT_FOUND", "message": "entity not found"}
    }
```

Add tests for:

- `/records` 201 and identity-conflict 202;
- review path/body mismatch 422 with `HTTP_ERROR`;
- `InvalidReviewTargetError` 422;
- `ReviewConflictError` 409;
- failed recompute 500 with `RECOMPUTE_FAILED`;
- missing recompute run 404;
- audit page response passthrough;
- UUID string serialization in every route.

- [ ] **Step 5: Run API tests**

Run:

```powershell
python -m pytest backend/tests/test_api_contract.py -q
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add backend/pyproject.toml backend/tests/conftest.py backend/tests/test_api_contract.py
git commit -m "test: lock backend API contracts"
```

### Task 6: Characterize Domain and Service Transactions

**Files:**
- Create: `backend/tests/test_domain_and_projection.py`
- Create: `backend/tests/test_record_service.py`
- Create: `backend/tests/test_review_and_recompute.py`

- [ ] **Step 1: Write domain and projector tests**

Create timezone-aware `UnifiedRecord` fixtures and assert:

```py
def test_projector_prefers_observed_then_annotated_time(record_factory):
    projector = EntityProjector()
    entity = projector.create(
        record_factory(
            record_id="first",
            observed_at="2026-08-20T00:00:00+00:00",
            annotated_at="2026-08-20T00:01:00+00:00",
            data={"callsign": "OLD"},
        ),
        UUID("00000000-0000-0000-0000-000000000001"),
    )

    projector.update(
        entity,
        record_factory(
            record_id="same-observed-newer-annotation",
            observed_at="2026-08-20T00:00:00+00:00",
            annotated_at="2026-08-20T00:02:00+00:00",
            data={"callsign": "NEW"},
        ),
    )

    assert entity.entity_data["callsign"] == "NEW"
    assert entity.entity_data["_meta"]["callsign"]["record_id"] == (
        "same-observed-newer-annotation"
    )
```

Also assert timezone normalization, rejection of unknown entity fields, identity candidate normalization, conflict resolution, and track-point omission without valid coordinates.

- [ ] **Step 2: Write a recording session fake**

The fake must record:

```py
class RecordingSession:
    def __init__(self):
        self.added = []
        self.commit_count = 0
        self.rollback_count = 0
        self.flush_count = 0
        self.scalar_results = []

    def add(self, value):
        self.added.append(value)

    def commit(self):
        self.commit_count += 1

    def rollback(self):
        self.rollback_count += 1

    def flush(self):
        self.flush_count += 1

    def scalar(self, _statement):
        return self.scalar_results.pop(0) if self.scalar_results else None

    def get(self, _model, _identifier):
        return None
```

- [ ] **Step 3: Characterize `RecordService` paths**

Use injected identity, projector, review, and audit doubles. Assert:

- duplicate returns `DUPLICATE` without commit;
- conflict creates review and audit entries, commits once, and returns 202-compatible data;
- NEW and UNKNOWN create entities with current status rules;
- IDENTIFIED updates an existing entity;
- valid coordinates add one track point;
- an injected exception rolls back once and does not commit;
- `reproject` flushes but does not commit and does not call projection audit.

- [ ] **Step 4: Characterize review and recompute transactions**

Assert:

- review task list ordering and page envelope;
- exact task details created by `create_identity_conflict`;
- assignment candidate and namespace validation;
- repeated resolution raises `ReviewConflictError`;
- each review resolve path commits once;
- review exceptions roll back once;
- recompute commits `RUNNING` before calling the rebuilder;
- success commits again and records `recompute.completed`;
- failure rolls back, persists `FAILED`, records `recompute.failed`, and commits the failure state;
- time-scoped seed records cause replay of the complete affected namespace.

- [ ] **Step 5: Run service tests**

Run:

```powershell
python -m pytest backend/tests/test_domain_and_projection.py backend/tests/test_record_service.py backend/tests/test_review_and_recompute.py -q
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add backend/tests/test_domain_and_projection.py backend/tests/test_record_service.py backend/tests/test_review_and_recompute.py
git commit -m "test: characterize backend domain and transactions"
```

### Task 7: Add PostgreSQL/PostGIS Integration Harness

**Files:**
- Create: `backend/tests/integration/compose.yml`
- Create: `backend/tests/integration/conftest.py`
- Create: `backend/tests/integration/test_database_contract.py`
- Create: `backend/tests/integration/test_semantic_workflows.py`
- Create: `scripts/test-integration.ps1`

- [ ] **Step 1: Create isolated database Compose configuration**

```yaml
name: osiris-integration-tests

services:
  postgres:
    image: ${OSIRIS_POSTGIS_IMAGE}
    pull_policy: never
    environment:
      POSTGRES_DB: osiris_test
      POSTGRES_USER: osiris_test
      POSTGRES_PASSWORD: osiris_test
    ports:
      - "127.0.0.1::5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U osiris_test -d osiris_test"]
      interval: 2s
      timeout: 3s
      retries: 30
```

Do not declare a named volume.

- [ ] **Step 2: Create `scripts/test-integration.ps1`**

The script must:

1. require `OSIRIS_POSTGIS_IMAGE`;
2. run `docker compose -f backend/tests/integration/compose.yml up -d --wait`;
3. inspect the mapped PostgreSQL port;
4. set `OSIRIS_TEST_DATABASE_URL`;
5. run `python -m pytest backend/tests/integration -m integration -q`;
6. always run `docker compose ... down --volumes --remove-orphans` in `finally`.

Use `-WindowStyle Hidden` only if the implementation starts a background helper through `Start-Process`; the expected implementation does not need `Start-Process`.

- [ ] **Step 3: Create integration fixtures**

`backend/tests/integration/conftest.py` must:

- skip unless `OSIRIS_TEST_DATABASE_URL` is set;
- run `alembic upgrade head` once per session;
- create a SQLAlchemy session per test;
- truncate all seven tables in dependency-safe order after each test;
- never use the deployment database URL.

- [ ] **Step 4: Write database-contract tests**

Assert exact table names, named constraints, named indexes, JSONB column types, Geography SRID, and absence of an `audit_events.entity_id` foreign key. Verify the global `record_id` uniqueness constraint by inserting the same record ID under two reconnaissance systems and expecting `IntegrityError`.

- [ ] **Step 5: Write semantic workflow tests**

Use the real API or real application services to cover:

- NEW, UNKNOWN, IDENTIFIED, IDENTITY_CONFLICT, and DUPLICATE record paths;
- audit actions and row counts;
- rollback after an injected projection failure;
- spatial bounding-box semantics based on any matching track point;
- `FOR UPDATE` review resolution using two independent sessions;
- recompute success and failure transaction boundaries.

- [ ] **Step 6: Run integration tests**

Run:

```powershell
.\scripts\test-integration.ps1
```

Expected: PASS and no `osiris-integration-tests` container remains afterward.

- [ ] **Step 7: Commit**

```powershell
git add backend/tests/integration scripts/test-integration.ps1
git commit -m "test: add PostgreSQL PostGIS integration suite"
```

### Task 8: Characterize Offline Deployment Contracts

**Files:**
- Create: `backend/tests/test_operations_contract.py`
- Test: `deploy/compose.yml`
- Test: `scripts/windows/*.ps1`
- Test: `scripts/maps/*.ps1`

- [ ] **Step 1: Write Compose contract test**

Parse `deploy/compose.yml` with `yaml.safe_load` and assert:

```py
EXPECTED_SERVICES = {
    "web",
    "api",
    "resolution-worker",
    "postgres",
    "redis",
    "minio",
    "map-server",
}

assert set(compose["services"]) == EXPECTED_SERVICES
assert compose["networks"]["offline"]["internal"] is True
assert compose["services"]["web"]["environment"]["OSIRIS_API_URL"] == "http://api:8000"
assert compose["services"]["web"]["environment"]["OSIRIS_MAP_URL"] == "http://map-server"
assert compose["services"]["api"]["healthcheck"]["test"][-1].find("/health") >= 0
```

Also assert the three named volumes and each current `depends_on` health condition.

- [ ] **Step 2: Write PowerShell parameter-contract tests**

Read every script as UTF-8 text and assert the current mandatory parameters, `ValidateSet` values, `SupportsShouldProcess` on restore, and critical commands listed in the approved design. Do not invoke backup, restore, stop, publish, or remove commands.

- [ ] **Step 3: Run operations tests**

Run:

```powershell
python -m pytest backend/tests/test_operations_contract.py -q
```

Expected: PASS.

- [ ] **Step 4: Run the complete fast suite**

Run:

```powershell
npm run lint
npm run typecheck
npm test
python -m ruff check backend
python -m pytest backend/tests -m "not integration" -q
```

Expected: all commands exit with code `0`.

- [ ] **Step 5: Commit**

```powershell
git add backend/tests/test_operations_contract.py
git commit -m "test: lock offline deployment contracts"
```
