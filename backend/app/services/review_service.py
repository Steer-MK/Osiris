from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.schemas import (
    ReviewAction,
    ReviewDecisionCommand,
    ReviewTaskListQuery,
)
from app.db.models import (
    Entity,
    EntityIdentityKey,
    ReviewTask,
)
from app.db.models import UnifiedRecord as StoredUnifiedRecord
from app.domain.entity_fields import identity_candidates, normalize_identity_value
from app.domain.unified_records import UnifiedRecord
from app.semantic.identity import IdentityResolution
from app.semantic.projector import EntityProjector
from app.semantic.track import build_track_point
from app.services.audit_service import AuditService


class ReviewConflictError(ValueError):
    """Raised when a review task cannot be resolved in its current state."""


class InvalidReviewTargetError(ReviewConflictError):
    """Raised when a review target is outside the conflict candidate set."""


class ReviewedRecordAssigner:
    def __init__(
        self,
        session: Session,
        *,
        projector: EntityProjector | None = None,
    ) -> None:
        self.session = session
        self.projector = projector or EntityProjector()

    def assign_existing(
        self,
        stored: StoredUnifiedRecord,
        target_entity_id: UUID,
    ) -> Entity:
        entity = self.session.get(Entity, target_entity_id)
        if entity is None:
            raise InvalidReviewTargetError(
                f"target entity not found: {target_entity_id}"
            )
        self._validate_scope(stored, entity)
        record = self._to_domain(stored)
        entity.identity_status = "IDENTIFIED"
        self.projector.update(entity, record)
        self._move_identity_keys(record, entity.id)
        self._append_track(stored, record, entity.id)
        self.session.flush()
        return entity

    def create_new(self, stored: StoredUnifiedRecord) -> Entity:
        record = self._to_domain(stored)
        entity = self.projector.create(
            record,
            uuid4(),
            identity_status="IDENTIFIED",
        )
        self.session.add(entity)
        self._move_identity_keys(record, entity.id)
        self._append_track(stored, record, entity.id)
        self.session.flush()
        return entity

    def _move_identity_keys(
        self,
        record: UnifiedRecord,
        target_entity_id: UUID,
    ) -> None:
        for key_type, key_value in identity_candidates(
            record.entity_type.value,
            record.data,
        ):
            identity_key = self.session.scalar(
                select(EntityIdentityKey).where(
                    EntityIdentityKey.reconnaissance_system
                    == record.reconnaissance_system,
                    EntityIdentityKey.entity_type == record.entity_type.value,
                    EntityIdentityKey.key_type == key_type,
                    EntityIdentityKey.key_value == key_value,
                )
            )
            if identity_key is None:
                identity_key = EntityIdentityKey(
                    id=uuid4(),
                    entity_id=target_entity_id,
                    reconnaissance_system=record.reconnaissance_system,
                    entity_type=record.entity_type.value,
                    key_type=key_type,
                    key_value=key_value,
                )
                self.session.add(identity_key)
            else:
                if identity_key.entity_id != target_entity_id:
                    previous_entity = self.session.get(
                        Entity,
                        identity_key.entity_id,
                    )
                    if previous_entity is not None:
                        self._clear_identity_value(
                            previous_entity,
                            key_type,
                            key_value,
                        )
                identity_key.entity_id = target_entity_id

    def _append_track(
        self,
        stored: StoredUnifiedRecord,
        record: UnifiedRecord,
        entity_id: UUID,
    ) -> None:
        track_point = build_track_point(entity_id, stored.id, record)
        if track_point is not None:
            self.session.add(track_point)

    @staticmethod
    def _clear_identity_value(
        entity: Entity,
        key_type: str,
        key_value: str,
    ) -> None:
        data = dict(entity.entity_data)
        current_value = data.get(key_type)
        if (
            not isinstance(current_value, str)
            or normalize_identity_value(current_value) != key_value
        ):
            return
        data[key_type] = None
        metadata = dict(data.get("_meta", {}))
        metadata.pop(key_type, None)
        data["_meta"] = metadata
        entity.entity_data = data
        entity.updated_at = datetime.now(UTC)

    @staticmethod
    def _validate_scope(stored: StoredUnifiedRecord, entity: Entity) -> None:
        if (
            entity.entity_type != stored.entity_type
            or entity.reconnaissance_system != stored.reconnaissance_system
        ):
            raise InvalidReviewTargetError(
                "target entity is outside the record identity namespace"
            )

    @staticmethod
    def _to_domain(stored: StoredUnifiedRecord) -> UnifiedRecord:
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


class ReviewService:
    def __init__(
        self,
        session: Session,
        *,
        assigner: ReviewedRecordAssigner | Any | None = None,
        audit: AuditService | Any | None = None,
    ) -> None:
        self.session = session
        self.assigner = assigner or ReviewedRecordAssigner(session)
        self.audit = audit or AuditService(session)

    def create_identity_conflict(
        self,
        record: StoredUnifiedRecord,
        resolution: IdentityResolution,
    ) -> ReviewTask:
        conflicts = resolution.conflict_details or {}
        key_types: list[str] = []
        key_values: list[str] = []
        matched_entity_ids: list[str] = []
        values = dict(identity_candidates(record.entity_type, record.data))
        for key_type, key_value in values.items():
            entity_id = conflicts.get(f"{key_type}_entity_id")
            if entity_id is None:
                continue
            key_types.append(key_type)
            key_values.append(key_value)
            if entity_id not in matched_entity_ids:
                matched_entity_ids.append(entity_id)

        task = ReviewTask(
            id=uuid4(),
            unified_record_id=record.id,
            status="PENDING",
            task_type="IDENTITY_CONFLICT",
            details={
                "record_id": record.record_id,
                "reconnaissance_system": record.reconnaissance_system,
                "entity_type": record.entity_type,
                "key_type": key_types,
                "key_value": key_values,
                "matched_entity_ids": matched_entity_ids,
            },
        )
        self.session.add(task)
        return task

    def list_tasks(self, query: ReviewTaskListQuery) -> dict[str, Any]:
        predicates: list[Any] = []
        if query.status is not None:
            predicates.append(ReviewTask.status == query.status)
        if query.entity_type is not None:
            predicates.append(
                ReviewTask.details["entity_type"].as_string()
                == query.entity_type.value
            )
        if query.reconnaissance_system is not None:
            predicates.append(
                ReviewTask.details["reconnaissance_system"].as_string()
                == query.reconnaissance_system
            )

        total = int(
            self.session.scalar(
                select(func.count()).select_from(ReviewTask).where(*predicates)
            )
            or 0
        )
        statement = (
            select(ReviewTask)
            .where(*predicates)
            .order_by(ReviewTask.created_at, ReviewTask.id)
            .offset((query.page - 1) * query.page_size)
            .limit(query.page_size)
        )
        return {
            "items": [
                serialize_review_task(task)
                for task in self.session.scalars(statement).all()
            ],
            "page": query.page,
            "page_size": query.page_size,
            "total": total,
        }

    def resolve(self, command: ReviewDecisionCommand) -> dict[str, Any]:
        try:
            task = self.session.scalar(
                select(ReviewTask)
                .where(ReviewTask.id == command.task_id)
                .with_for_update()
            )
            if task is None:
                raise LookupError(f"review task not found: {command.task_id}")
            if task.status != "PENDING":
                raise ReviewConflictError("review task has already been resolved")

            record = self.session.get(StoredUnifiedRecord, task.unified_record_id)
            if record is None:
                raise LookupError(
                    f"unified record not found: {task.unified_record_id}"
                )

            entity: Entity | None = None
            if command.action is ReviewAction.ASSIGN_EXISTING:
                target_entity_id = command.target_entity_id
                if target_entity_id is None:
                    raise InvalidReviewTargetError("target entity is required")
                if str(target_entity_id) not in task.details.get(
                    "matched_entity_ids",
                    [],
                ):
                    raise InvalidReviewTargetError(
                        "target entity is not a conflict candidate"
                    )
                entity = self.assigner.assign_existing(record, target_entity_id)
                task.status = "RESOLVED"
            elif command.action is ReviewAction.CREATE_NEW:
                entity = self.assigner.create_new(record)
                task.status = "RESOLVED"
            elif command.action is ReviewAction.REJECT:
                task.status = "REJECTED"
            else:
                raise ValueError(f"unsupported review action: {command.action}")

            task.resolution = {
                "action": command.action.value,
                "actor": command.actor,
                "target_entity_id": (
                    str(entity.id) if entity is not None else None
                ),
                "rationale": command.rationale,
            }
            task.resolved_at = datetime.now(UTC)
            self.audit.record(
                f"review.{command.action.value}",
                command.actor,
                record_id=record.id,
                entity_id=entity.id if entity is not None else None,
                details={
                    "reason": command.rationale or command.action.value,
                    "reconnaissance_system": record.reconnaissance_system,
                    "review_task_id": str(task.id),
                },
            )
            self.session.commit()
            return {
                "task_id": str(task.id),
                "status": task.status,
                "action": command.action.value,
                "entity_uuid": str(entity.id) if entity is not None else None,
            }
        except Exception:
            self.session.rollback()
            raise


def serialize_review_task(task: ReviewTask) -> dict[str, Any]:
    return {
        "task_id": str(task.id),
        "unified_record_id": str(task.unified_record_id),
        "status": task.status,
        "task_type": task.task_type,
        "details": dict(task.details),
        "resolution": dict(task.resolution) if task.resolution is not None else None,
        "created_at": task.created_at,
        "resolved_at": task.resolved_at,
    }
