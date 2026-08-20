# OSIRIS Backend Decoupling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove backend layer cycles and split application, API, service, mapper, and persistence responsibilities without changing HTTP, database, audit, or transaction behavior.

**Architecture:** Add an application boundary for contracts, errors, and service composition. Extract behavior mechanically behind compatibility modules, then split persistence models last while preserving SQLAlchemy metadata and Alembic history.

**Tech Stack:** Python 3.12, FastAPI, Pydantic 2, SQLAlchemy 2, GeoAlchemy2, PostgreSQL/PostGIS, Alembic, pytest, Ruff.

---

## Target File Map

```text
backend/app/application/contracts.py
backend/app/application/errors.py
backend/app/application/container.py
backend/app/application/mappers.py
backend/app/application/records/projection.py
backend/app/application/review/query.py
backend/app/application/review/resolution.py
backend/app/application/audit/writer.py
backend/app/application/audit/query.py
backend/app/application/entities/query.py
backend/app/application/recompute/rebuilder.py
backend/app/application/recompute/service.py
backend/app/api/error_handlers.py
backend/app/bootstrap.py
backend/app/infrastructure/persistence/models/records.py
backend/app/infrastructure/persistence/models/entities.py
backend/app/infrastructure/persistence/models/review.py
backend/app/infrastructure/persistence/models/audit.py
```

Original `app.services.*`, `app.api.schemas`, `app.api.dependencies`,
and `app.db.models` paths remain compatible.

### Task 1: Introduce Application Contracts and Errors

**Files:**
- Create: `backend/app/application/__init__.py`
- Create: `backend/app/application/contracts.py`
- Create: `backend/app/application/errors.py`
- Modify: `backend/app/api/schemas.py`
- Modify: `backend/app/api/audit.py`
- Modify: `backend/app/api/entities.py`
- Modify: `backend/app/api/recompute.py`
- Modify: `backend/app/api/review.py`
- Modify: `backend/app/services/query_service.py`
- Modify: `backend/app/services/audit_service.py`
- Modify: `backend/app/services/review_service.py`
- Test: `backend/tests/test_api_contract.py`
- Test: `backend/tests/test_review_and_recompute.py`

- [ ] **Step 1: Add API-to-application mapping tests**

```py
from uuid import UUID

from app.api.schemas import EntityListQuery as EntityListRequest
from app.api.schemas import ReviewDecisionCommand as ReviewDecisionRequest
from app.application.contracts import (
    EntityListQuery,
    ReviewAction,
    ReviewDecisionCommand,
)
from app.domain.enums import EntityType


def test_entity_query_maps_to_application_contract():
    request = EntityListRequest(
        entity_type="aircraft",
        page=2,
        page_size=25,
        min_lon=100,
        min_lat=20,
        max_lon=130,
        max_lat=40,
    )
    assert request.to_application() == EntityListQuery(
        entity_type=EntityType.AIRCRAFT,
        reconnaissance_system=None,
        identity_status=None,
        updated_from=None,
        updated_to=None,
        bounding_box=(100, 20, 130, 40),
        page=2,
        page_size=25,
    )


def test_review_decision_maps_to_application_contract():
    task_id = UUID("00000000-0000-0000-0000-000000000001")
    target_id = UUID("00000000-0000-0000-0000-000000000002")
    request = ReviewDecisionRequest(
        task_id=task_id,
        action="assign_existing",
        actor="analyst",
        target_entity_id=target_id,
        rationale="match",
    )
    assert request.to_application() == ReviewDecisionCommand(
        task_id=task_id,
        action=ReviewAction.ASSIGN_EXISTING,
        actor="analyst",
        target_entity_id=target_id,
        rationale="match",
    )
```

Add equivalent mapping assertions for `TrackQuery`, `ReviewTaskListQuery`,
`RecomputeCommand`, and `AuditListQuery`. Keep all Pydantic validation tests
against `app.api.schemas`.

- [ ] **Step 2: Run and verify failure**

Run:

```powershell
python -m pytest backend/tests/test_api_contract.py -q
```

Expected: FAIL because `app.application.contracts` does not exist.

- [ ] **Step 3: Create framework-independent application contracts**

Create frozen, slotted dataclasses for `TrackQuery`, `EntityListQuery`,
`ReviewDecisionCommand`, `ReviewTaskListQuery`, `RecomputeCommand`, and
`AuditListQuery`. Define `ReviewAction` as a `StrEnum` with the current three
values. Use current field names and Python types, but do not import FastAPI or
Pydantic in `application/contracts.py`.

The entity query contract stores one field:

```py
bounding_box: tuple[float, float, float, float] | None = None
```

instead of the four transport-only coordinate fields. The recompute contract
retains the current `semantic_scope()` output.

Keep all existing Pydantic request models in `api/schemas.py` with unchanged
public names, validators, defaults, bounds, and OpenAPI behavior. Add a
`to_application()` method to each moved request model.

- [ ] **Step 4: Move review errors**

Create:

```py
class ReviewConflictError(ValueError):
    """Raised when a review task cannot be resolved in its current state."""


class InvalidReviewTargetError(ReviewConflictError):
    """Raised when a review target is outside the conflict candidate set."""
```

Import these classes from `application/errors.py` in services and `main.py`.
Re-export them from `services/review_service.py`.

- [ ] **Step 5: Convert at the API boundary**

Update the audit, entity, recompute, and review routers to pass
`query.to_application()` or `command.to_application()` into application
services. Update query, audit, and review services to import the application
dataclasses. Do not change service method bodies, response dictionaries, or
route response behavior.

- [ ] **Step 6: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests -m "not integration" -q
python -m ruff check backend
git add backend/app/application backend/app/api backend/app/services backend/app/main.py backend/tests
git commit -m "refactor: add backend application contracts"
```

Expected: PASS.

### Task 2: Remove the API-Service Container Cycle

**Files:**
- Create: `backend/app/application/container.py`
- Create: `backend/app/bootstrap.py`
- Modify: `backend/app/api/dependencies.py`
- Modify: `backend/app/services/runtime.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_api_contract.py`

- [ ] **Step 1: Add container compatibility tests**

```py
from app.api.dependencies import ServiceContainer as ApiServiceContainer
from app.application.container import ServiceContainer


def test_api_dependency_reexports_application_container():
    assert ApiServiceContainer is ServiceContainer
```

Add a test that a session factory is called once per request, the created session
is closed after the request, and all five services receive that same session.

- [ ] **Step 2: Run and verify failure**

Expected: missing application container module.

- [ ] **Step 3: Create typed service protocols and container**

Define protocols for only methods used by routers:

```py
from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

from app.application.contracts import (
    AuditListQuery,
    EntityListQuery,
    RecomputeCommand,
    ReviewDecisionCommand,
    ReviewTaskListQuery,
    TrackQuery,
)
from app.domain.unified_records import UnifiedRecord


class RecordOperations(Protocol):
    def process(self, record: UnifiedRecord) -> RecordResult: ...


class EntityOperations(Protocol):
    def list_entities(self, query: EntityListQuery) -> dict[str, Any]: ...
    def get_entity(self, entity_id: UUID) -> dict[str, Any] | None: ...
    def get_track(self, entity_id: UUID, query: TrackQuery) -> dict[str, Any] | None: ...


@dataclass(frozen=True, slots=True)
class ServiceContainer:
    records: RecordOperations
    entities: EntityOperations
    review: ReviewOperations
    recompute: RecomputeOperations
    audit: AuditOperations
```

Define `RecordResult`, `ReviewOperations`, `RecomputeOperations`, and
`AuditOperations` protocols with the exact attributes and methods used by the
routers. `RecordResult` exposes `record_id`, `status`, `entity_id`,
`track_point_created`, and `review_task_id` as read-only properties.

- [ ] **Step 4: Move runtime construction to `bootstrap.py`**

Move `build_service_container(session)` unchanged from `services/runtime.py`.
Make `services/runtime.py` re-export it.

Move the runtime database URL and cached session factory from `main.py` into
`bootstrap.py` as `create_runtime_session`.

- [ ] **Step 5: Simplify API dependencies**

`api/dependencies.py` imports `ServiceContainer` and `build_service_container`
at module scope. Remove the local import that currently avoids the cycle.
Retain the exact app-state and session-close behavior.

- [ ] **Step 6: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests/test_api_contract.py -q
python -m ruff check backend
git add backend/app/application/container.py backend/app/bootstrap.py backend/app/api/dependencies.py backend/app/services/runtime.py backend/app/main.py backend/tests/test_api_contract.py
git commit -m "refactor: remove backend container dependency cycle"
```

Expected: PASS.

### Task 3: Extract API Error Registration

**Files:**
- Create: `backend/app/api/error_handlers.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_api_contract.py`

- [ ] **Step 1: Add a direct registration test**

```py
from fastapi import FastAPI
from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError

from app.api.error_handlers import register_error_handlers
from app.application.errors import (
    InvalidReviewTargetError,
    ReviewConflictError,
)


def test_register_error_handlers_installs_current_handlers():
    app = FastAPI()
    register_error_handlers(app)
    assert RequestValidationError in app.exception_handlers
    assert HTTPException in app.exception_handlers
    assert LookupError in app.exception_handlers
    assert InvalidReviewTargetError in app.exception_handlers
    assert ReviewConflictError in app.exception_handlers
```

The HTTP response tests remain the authoritative behavior checks.

- [ ] **Step 2: Run and verify failure**

Expected: missing `error_handlers.py`.

- [ ] **Step 3: Move handlers**

Create:

```py
def register_error_handlers(application: FastAPI) -> None:
    application.add_exception_handler(
        RequestValidationError,
        validation_error_handler,
    )
    application.add_exception_handler(HTTPException, http_error_handler)
    application.add_exception_handler(LookupError, lookup_error_handler)
    application.add_exception_handler(
        InvalidReviewTargetError,
        invalid_review_target_handler,
    )
    application.add_exception_handler(
        ReviewConflictError,
        review_conflict_handler,
    )
```

Move `_jsonable_errors` and all current handler bodies unchanged. Call
`register_error_handlers(application)` from `create_app`.

- [ ] **Step 4: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests/test_api_contract.py -q
python -m ruff check backend
git add backend/app/api/error_handlers.py backend/app/main.py backend/tests/test_api_contract.py
git commit -m "refactor: extract FastAPI error handlers"
```

Expected: exact error envelopes remain unchanged.

### Task 4: Extract Stored-Record Mapping and Projection Kernel

**Files:**
- Create: `backend/app/application/mappers.py`
- Create: `backend/app/application/records/__init__.py`
- Create: `backend/app/application/records/projection.py`
- Modify: `backend/app/services/record_service.py`
- Modify: `backend/app/services/review_service.py`
- Test: `backend/tests/test_record_service.py`
- Test: `backend/tests/test_review_and_recompute.py`

- [ ] **Step 1: Add mapper tests**

```py
from app.application.mappers import stored_record_to_domain


def test_stored_record_mapper_preserves_all_fields(stored_record):
    result = stored_record_to_domain(stored_record)
    assert result.model_dump() == {
        "record_id": stored_record.record_id,
        "reconnaissance_system": stored_record.reconnaissance_system,
        "entity_type": stored_record.entity_type,
        "observed_at": stored_record.observed_at,
        "data": dict(stored_record.data),
        "annotated_at": stored_record.annotated_at,
    }
```

- [ ] **Step 2: Run and verify failure**

Expected: missing mapper.

- [ ] **Step 3: Implement the mapper**

```py
def stored_record_to_domain(stored: StoredUnifiedRecord) -> UnifiedRecord:
    return UnifiedRecord.model_validate(
        {
            "record_id": stored.record_id,
            "reconnaissance_system": stored.reconnaissance_system,
            "entity_type": stored.entity_type,
            "observed_at": stored.observed_at,
            "annotated_at": stored.annotated_at,
            "data": dict(stored.data),
        }
    )
```

Use it in `RecordService.reproject` and `ReviewedRecordAssigner`.

- [ ] **Step 4: Add projection-kernel tests**

Test a `project_record(...)` function with injected session, identity resolver,
projector, review writer, audit writer, and `emit_projection_audit`.
Assert current NEW, UNKNOWN, IDENTIFIED, conflict, identity-key, and track behavior.

- [ ] **Step 5: Extract the kernel**

The function returns `RecordProcessResult` and contains the common body currently
duplicated by `process` and `reproject`. Its explicit options are:

```py
@dataclass(frozen=True, slots=True)
class ProjectionOptions:
    emit_projection_audit: bool
    flush_after_projection: bool
```

`process` uses `emit_projection_audit=True` and commits outside the kernel.
`reproject` uses `emit_projection_audit=False`, `flush_after_projection=True`,
and never commits.

- [ ] **Step 6: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests/test_record_service.py backend/tests/test_review_and_recompute.py -q
python -m ruff check backend
git add backend/app/application/mappers.py backend/app/application/records backend/app/services/record_service.py backend/app/services/review_service.py backend/tests
git commit -m "refactor: extract record mapping and projection"
```

Expected: PASS with unchanged audit and commit counts.

### Task 5: Split Review Query and Resolution

**Files:**
- Create: `backend/app/application/review/__init__.py`
- Create: `backend/app/application/review/query.py`
- Create: `backend/app/application/review/resolution.py`
- Modify: `backend/app/services/review_service.py`
- Modify: `backend/app/bootstrap.py`
- Test: `backend/tests/test_review_and_recompute.py`
- Test: `backend/tests/integration/test_semantic_workflows.py`

- [ ] **Step 1: Add compatibility tests**

Assert `ReviewService`, `ReviewedRecordAssigner`, and `serialize_review_task`
remain importable from `app.services.review_service`.

- [ ] **Step 2: Add direct unit tests for new modules**

Test `ReviewTaskQuery.list_tasks`, `ReviewedRecordAssigner`, and
`ReviewTaskResolver.resolve` against the existing characterization assertions.

- [ ] **Step 3: Run and verify failure**

Expected: missing application review modules.

- [ ] **Step 4: Move query responsibility**

Move `list_tasks` and `serialize_review_task` to `review/query.py`.
Do not change predicates, JSONB access, sorting, pagination, or response dictionaries.

- [ ] **Step 5: Move assignment and resolution responsibility**

Move `ReviewedRecordAssigner` and the existing resolve transaction to
`review/resolution.py`. Keep `SELECT ... FOR UPDATE`, validation order, mutations,
audit call, commit, rollback, and response dictionary unchanged.

Keep `ReviewService` as a compatibility facade delegating to query and resolver,
while retaining `create_identity_conflict`.

- [ ] **Step 6: Run fast and integration tests**

Run:

```powershell
python -m pytest backend/tests/test_review_and_recompute.py -q
.\scripts\test-integration.ps1
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add backend/app/application/review backend/app/services/review_service.py backend/app/bootstrap.py backend/tests
git commit -m "refactor: split review query and resolution"
```

### Task 6: Split Entity Query and Audit Responsibilities

**Files:**
- Create: `backend/app/application/entities/__init__.py`
- Create: `backend/app/application/entities/query.py`
- Create: `backend/app/application/audit/__init__.py`
- Create: `backend/app/application/audit/writer.py`
- Create: `backend/app/application/audit/query.py`
- Modify: `backend/app/services/query_service.py`
- Modify: `backend/app/services/audit_service.py`
- Modify: `backend/app/bootstrap.py`
- Test: `backend/tests/test_api_contract.py`
- Test: `backend/tests/integration/test_database_contract.py`

- [ ] **Step 1: Add direct serializer tests**

Test `serialize_entity`, `serialize_track_point`, and `serialize_audit_event`
from both old and new paths. Assert UUID strings, empty entity-data keys,
datetime values, and nullable IDs.

- [ ] **Step 2: Run and verify failure**

Expected: missing application modules.

- [ ] **Step 3: Move entity query**

Move `EntityQueryService`, `serialize_entity`, and `serialize_track_point` to
`application/entities/query.py` unchanged. Keep the old service module as re-exports.

- [ ] **Step 4: Split audit writer and query**

`audit/writer.py` owns `record`, `record_conflict`, and `record_projection`.
`audit/query.py` owns predicates, pagination, and serialization.

Keep `AuditService` as a facade composed from the writer and query objects so
existing collaborators continue to call the same methods.

- [ ] **Step 5: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests -m "not integration" -q
.\scripts\test-integration.ps1
python -m ruff check backend
git add backend/app/application/entities backend/app/application/audit backend/app/services backend/app/bootstrap.py backend/tests
git commit -m "refactor: split query and audit services"
```

Expected: PASS.

### Task 7: Split Recompute Rebuilder and Orchestration

**Files:**
- Create: `backend/app/application/recompute/__init__.py`
- Create: `backend/app/application/recompute/rebuilder.py`
- Create: `backend/app/application/recompute/service.py`
- Modify: `backend/app/services/recompute_service.py`
- Modify: `backend/app/bootstrap.py`
- Test: `backend/tests/test_review_and_recompute.py`
- Test: `backend/tests/integration/test_semantic_workflows.py`

- [ ] **Step 1: Add import and commit-order tests**

Import `DerivedStateRebuilder`, `RecomputeService`, and `serialize_recompute_run`
from both old and new paths. Preserve the existing recording-session assertions:

```py
assert session.events == [
    "add:RecomputeRun",
    "commit",
    "rebuild",
    "audit:recompute.completed",
    "commit",
]
```

Use the corresponding current failure sequence for the exception path.

- [ ] **Step 2: Run and verify failure**

Expected: missing application recompute modules.

- [ ] **Step 3: Move the rebuilder**

Move deletion statement order, flush, and replay loop unchanged to
`recompute/rebuilder.py`.

- [ ] **Step 4: Move orchestration**

Move `RecomputeService`, statement builders, scope serialization, and
`serialize_recompute_run` to `recompute/service.py` unchanged.
Keep the old module as re-exports.

- [ ] **Step 5: Run tests and commit**

Run:

```powershell
python -m pytest backend/tests/test_review_and_recompute.py -q
.\scripts\test-integration.ps1
python -m ruff check backend
git add backend/app/application/recompute backend/app/services/recompute_service.py backend/app/bootstrap.py backend/tests
git commit -m "refactor: split recompute orchestration"
```

Expected: PASS.

### Task 8: Split ORM Models Behind Compatibility Exports

**Files:**
- Create: `backend/app/infrastructure/__init__.py`
- Create: `backend/app/infrastructure/persistence/__init__.py`
- Create: `backend/app/infrastructure/persistence/models/__init__.py`
- Create: `backend/app/infrastructure/persistence/models/common.py`
- Create: `backend/app/infrastructure/persistence/models/records.py`
- Create: `backend/app/infrastructure/persistence/models/entities.py`
- Create: `backend/app/infrastructure/persistence/models/review.py`
- Create: `backend/app/infrastructure/persistence/models/audit.py`
- Modify: `backend/app/db/models.py`
- Test: `backend/tests/integration/test_database_contract.py`

- [ ] **Step 1: Add metadata identity tests**

Capture before extraction:

```py
EXPECTED_TABLES = {
    "unified_records",
    "entities",
    "entity_identity_keys",
    "entity_track_points",
    "review_tasks",
    "recompute_runs",
    "audit_events",
}

assert set(Base.metadata.tables) == EXPECTED_TABLES
```

Assert exact constraint and index names from the current models.

- [ ] **Step 2: Run baseline integration test**

Run:

```powershell
.\scripts\test-integration.ps1
```

Expected: PASS before moving model classes.

- [ ] **Step 3: Move shared SQLAlchemy constants**

`common.py` exports:

```py
UUID_TYPE = PostgreSQLUUID(as_uuid=True)
JSON_OBJECT_DEFAULT = text("'{}'::jsonb")
```

- [ ] **Step 4: Move models by responsibility**

- `records.py`: `UnifiedRecord`
- `entities.py`: `Entity`, `EntityIdentityKey`, `EntityTrackPoint`
- `review.py`: `ReviewTask`, `RecomputeRun`
- `audit.py`: `AuditEvent`

Copy every column, type, default, foreign key, table argument, constraint name,
index name, and index option unchanged.

`models/__init__.py` re-exports all classes. `app/db/models.py` becomes:

```py
from app.infrastructure.persistence.models import (
    AuditEvent,
    Entity,
    EntityIdentityKey,
    EntityTrackPoint,
    RecomputeRun,
    ReviewTask,
    UnifiedRecord,
)

__all__ = [
    "AuditEvent",
    "Entity",
    "EntityIdentityKey",
    "EntityTrackPoint",
    "RecomputeRun",
    "ReviewTask",
    "UnifiedRecord",
]
```

- [ ] **Step 5: Run full backend verification**

Run:

```powershell
python -m ruff check backend
python -m pytest backend/tests -m "not integration" -q
.\scripts\test-integration.ps1
git diff --name-only -- backend/migrations
```

Expected:

- all tests pass;
- no migration file is listed;
- database metadata tests remain unchanged.

- [ ] **Step 6: Commit**

```powershell
git add backend/app/infrastructure backend/app/db/models.py backend/tests
git commit -m "refactor: split persistence models"
```

### Task 9: Final Backend and Project Verification

**Files:**
- Verify: `backend/app/main.py`
- Verify: `backend/app/api`
- Verify: `backend/app/application`
- Verify: `backend/app/services`
- Verify: `backend/app/db/models.py`
- Verify: `deploy/compose.yml`

- [ ] **Step 1: Verify old imports**

Run:

```powershell
python -c "from app.main import app; from app.api.dependencies import ServiceContainer; from app.api.schemas import EntityListQuery; from app.services.audit_service import AuditService; from app.services.query_service import EntityQueryService; from app.services.recompute_service import RecomputeService; from app.services.record_service import RecordService; from app.services.review_service import ReviewService; from app.db.models import AuditEvent, Entity, UnifiedRecord; print(app.title)"
```

Working directory: `backend`

Expected: `OSIRIS Semantic Platform API`.

- [ ] **Step 2: Run every project gate**

Run from the repository root:

```powershell
npm run lint
npm run typecheck
npm test
npm run build
python -m ruff check backend
python -m pytest backend/tests -m "not integration" -q
.\scripts\test-integration.ps1
Push-Location backend
python -m alembic -c alembic.ini heads
Pop-Location
git diff --check
```

Expected:

- every command exits with code `0`;
- Alembic reports revision `004_remove_ingestion_and_record_source` as the single head;
- no test expectation was changed to make the refactor pass.

- [ ] **Step 3: Commit final compatibility verification**

```powershell
git add .
git commit -m "test: verify decoupled architecture compatibility"
```
