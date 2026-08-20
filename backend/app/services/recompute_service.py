from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import delete, select, tuple_
from sqlalchemy.orm import Session

from app.db.models import (
    Entity,
    EntityIdentityKey,
    EntityTrackPoint,
    RecomputeRun,
    ReviewTask,
)
from app.db.models import UnifiedRecord as StoredUnifiedRecord
from app.services.audit_service import AuditService
from app.services.record_service import RecordService
from app.services.review_service import ReviewService


class DerivedStateRebuilder:
    def __init__(
        self,
        session: Session,
        *,
        projector: RecordService | Any | None = None,
    ) -> None:
        self.session = session
        self.projector = projector or RecordService(
            session,
            review=ReviewService(session),
        )

    def rebuild(
        self,
        records: list[StoredUnifiedRecord],
        scope: dict[str, Any],
    ) -> None:
        entity_ids = select(Entity.id).where(*self._entity_predicates(scope))
        record_ids = [record.id for record in records]
        for statement in (
            delete(ReviewTask).where(
                ReviewTask.unified_record_id.in_(record_ids),
                ReviewTask.status == "PENDING",
                ReviewTask.task_type == "IDENTITY_CONFLICT",
            ),
            delete(EntityTrackPoint).where(
                EntityTrackPoint.entity_id.in_(entity_ids)
            ),
            delete(EntityIdentityKey).where(
                EntityIdentityKey.entity_id.in_(entity_ids)
            ),
            delete(Entity).where(Entity.id.in_(entity_ids)),
        ):
            self.session.execute(
                statement.execution_options(synchronize_session=False)
            )
        self.session.flush()
        for record in records:
            self.projector.reproject(record)

    @staticmethod
    def _entity_predicates(scope: dict[str, Any]) -> list[Any]:
        namespaces = scope.get("_namespaces")
        if namespaces is not None:
            if not namespaces:
                return [Entity.id.is_(None)]
            return [
                tuple_(
                    Entity.entity_type,
                    Entity.reconnaissance_system,
                ).in_(namespaces)
            ]

        predicates: list[Any] = []
        if scope.get("entity_type") is not None:
            predicates.append(Entity.entity_type == scope["entity_type"])
        if scope.get("reconnaissance_system") is not None:
            predicates.append(
                Entity.reconnaissance_system == scope["reconnaissance_system"]
            )
        return predicates


class RecomputeService:
    def __init__(
        self,
        session: Session,
        *,
        rebuilder: DerivedStateRebuilder | Any | None = None,
        audit: AuditService | Any | None = None,
    ) -> None:
        self.session = session
        self.rebuilder = rebuilder or DerivedStateRebuilder(session)
        self.audit = audit or AuditService(session)

    def start(self, scope: dict[str, Any], actor: str) -> dict[str, Any]:
        run = RecomputeRun(
            id=uuid4(),
            scope=self._json_scope(scope),
            status="RUNNING",
        )
        self.session.add(run)
        self.session.commit()
        try:
            seed_records = list(
                self.session.scalars(self._record_statement(scope)).all()
            )
            namespaces = sorted(
                {
                    (record.entity_type, record.reconnaissance_system)
                    for record in seed_records
                }
            )
            if (
                not namespaces
                and scope.get("entity_type") is not None
                and scope.get("reconnaissance_system") is not None
            ):
                namespaces = [
                    (
                        str(scope["entity_type"]),
                        str(scope["reconnaissance_system"]),
                    )
                ]

            replay_records = seed_records
            if namespaces:
                replay_records = list(
                    self.session.scalars(
                        self._namespace_record_statement(namespaces)
                    ).all()
                )
            rebuild_scope = {**scope, "_namespaces": namespaces}
            self.rebuilder.rebuild(replay_records, rebuild_scope)
            run.status = "COMPLETED"
            run.completed_at = datetime.now(UTC)
            self.audit.record(
                "recompute.completed",
                actor,
                details={
                    "reason": "deterministic semantic rebuild",
                    "scope": run.scope,
                    "record_count": len(replay_records),
                },
            )
            self.session.commit()
        except Exception as error:
            self.session.rollback()
            run.status = "FAILED"
            run.error = str(error)
            run.completed_at = datetime.now(UTC)
            self.session.add(run)
            self.audit.record(
                "recompute.failed",
                actor,
                details={
                    "reason": str(error),
                    "scope": run.scope,
                },
            )
            self.session.commit()
        return serialize_recompute_run(run)

    def get_run(self, run_id: UUID) -> dict[str, Any] | None:
        run = self.session.get(RecomputeRun, run_id)
        return serialize_recompute_run(run) if run is not None else None

    @staticmethod
    def _record_statement(scope: dict[str, Any]):
        predicates: list[Any] = []
        for column, key in (
            (StoredUnifiedRecord.entity_type, "entity_type"),
            (
                StoredUnifiedRecord.reconnaissance_system,
                "reconnaissance_system",
            ),
        ):
            if scope.get(key) is not None:
                predicates.append(column == scope[key])
        if scope.get("observed_from") is not None:
            predicates.append(
                StoredUnifiedRecord.observed_at >= scope["observed_from"]
            )
        if scope.get("observed_to") is not None:
            predicates.append(
                StoredUnifiedRecord.observed_at <= scope["observed_to"]
            )
        return (
            select(StoredUnifiedRecord)
            .where(*predicates)
            .order_by(
                StoredUnifiedRecord.observed_at.asc(),
                StoredUnifiedRecord.annotated_at.asc(),
                StoredUnifiedRecord.record_id.asc(),
            )
        )

    @staticmethod
    def _namespace_record_statement(
        namespaces: list[tuple[str, str]],
    ):
        return (
            select(StoredUnifiedRecord)
            .where(
                tuple_(
                    StoredUnifiedRecord.entity_type,
                    StoredUnifiedRecord.reconnaissance_system,
                ).in_(namespaces)
            )
            .order_by(
                StoredUnifiedRecord.observed_at.asc(),
                StoredUnifiedRecord.annotated_at.asc(),
                StoredUnifiedRecord.record_id.asc(),
            )
        )

    @staticmethod
    def _json_scope(scope: dict[str, Any]) -> dict[str, Any]:
        return {
            key: value.isoformat() if isinstance(value, datetime) else value
            for key, value in scope.items()
        }


def serialize_recompute_run(run: RecomputeRun) -> dict[str, Any]:
    return {
        "run_id": str(run.id),
        "scope": dict(run.scope),
        "status": run.status,
        "error": run.error,
        "started_at": run.started_at,
        "completed_at": run.completed_at,
    }
