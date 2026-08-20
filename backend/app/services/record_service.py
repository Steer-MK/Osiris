from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import (
    Entity,
    EntityIdentityKey,
    EntityTrackPoint,
)
from app.db.models import (
    UnifiedRecord as StoredUnifiedRecord,
)
from app.domain.unified_records import UnifiedRecord
from app.semantic.identity import IdentityResolution, IdentityResolver
from app.semantic.projector import EntityProjector
from app.semantic.track import build_track_point


@dataclass(frozen=True, slots=True)
class RecordProcessResult:
    record_id: UUID
    status: str
    entity_id: UUID | None
    track_point_created: bool
    track_point: EntityTrackPoint | None = None
    review_task_id: UUID | None = None


class RecordService:
    def __init__(
        self,
        session: Session,
        *,
        identity: IdentityResolver | None = None,
        projector: EntityProjector | None = None,
        review: Any | None = None,
        audit: Any | None = None,
    ) -> None:
        self.session = session
        self.identity = identity or IdentityResolver(session)
        self.projector = projector or EntityProjector()
        self.review = review
        self.audit = audit

    def process(self, record: UnifiedRecord) -> RecordProcessResult:
        try:
            stored, was_duplicate = self._store_once(record)
            if was_duplicate:
                return RecordProcessResult(
                    record_id=stored.id,
                    status="DUPLICATE",
                    entity_id=None,
                    track_point_created=False,
                )

            effective_record = record.model_copy(
                update={"annotated_at": stored.annotated_at}
            )
            resolution = self.identity.resolve(effective_record)
            if resolution.status == "IDENTITY_CONFLICT":
                review_task_id = self._record_conflict(stored, resolution)
                self.session.commit()
                return RecordProcessResult(
                    record_id=stored.id,
                    status="IDENTITY_CONFLICT",
                    entity_id=None,
                    track_point_created=False,
                    review_task_id=review_task_id,
                )

            entity = self._get_or_create_entity(effective_record, resolution)
            if resolution.entity_id is not None:
                self.projector.update(entity, effective_record)
            self._attach_identity_keys(
                entity,
                effective_record,
                resolution.keys_to_add,
            )

            track_point = build_track_point(entity.id, stored.id, effective_record)
            if track_point is not None:
                self.session.add(track_point)
            self._record_projection(stored, entity, track_point)
            self.session.commit()
            return RecordProcessResult(
                record_id=stored.id,
                status=entity.identity_status,
                entity_id=entity.id,
                track_point_created=track_point is not None,
                track_point=track_point,
            )
        except Exception:
            self.session.rollback()
            raise

    def reproject(
        self,
        stored: StoredUnifiedRecord,
    ) -> RecordProcessResult:
        record = UnifiedRecord.model_validate(
            {
                "record_id": stored.record_id,
                "reconnaissance_system": stored.reconnaissance_system,
                "entity_type": stored.entity_type,
                "observed_at": stored.observed_at,
                "annotated_at": stored.annotated_at,
                "data": dict(stored.data),
            }
        )
        resolution = self.identity.resolve(record)
        if resolution.status == "IDENTITY_CONFLICT":
            review_task_id = self._record_conflict(stored, resolution)
            return RecordProcessResult(
                record_id=stored.id,
                status="IDENTITY_CONFLICT",
                entity_id=None,
                track_point_created=False,
                review_task_id=review_task_id,
            )

        entity = self._get_or_create_entity(record, resolution)
        if resolution.entity_id is not None:
            self.projector.update(entity, record)
        self._attach_identity_keys(entity, record, resolution.keys_to_add)
        track_point = build_track_point(entity.id, stored.id, record)
        if track_point is not None:
            self.session.add(track_point)
        self.session.flush()
        return RecordProcessResult(
            record_id=stored.id,
            status=entity.identity_status,
            entity_id=entity.id,
            track_point_created=track_point is not None,
            track_point=track_point,
        )

    def _store_once(
        self,
        record: UnifiedRecord,
    ) -> tuple[StoredUnifiedRecord, bool]:
        existing = self.session.scalar(
            select(StoredUnifiedRecord).where(
                StoredUnifiedRecord.record_id == record.record_id,
            )
        )
        if existing is not None:
            return existing, True

        stored = StoredUnifiedRecord(
            id=uuid4(),
            record_id=record.record_id,
            reconnaissance_system=record.reconnaissance_system,
            entity_type=record.entity_type.value,
            observed_at=record.observed_at,
            annotated_at=record.annotated_at or datetime.now(UTC),
            data=dict(record.data),
        )
        self.session.add(stored)
        self.session.flush()
        return stored, False

    def _get_or_create_entity(
        self,
        record: UnifiedRecord,
        resolution: IdentityResolution,
    ) -> Entity:
        if resolution.entity_id is not None:
            entity = self.session.get(Entity, resolution.entity_id)
            if entity is None:
                raise LookupError(f"resolved entity not found: {resolution.entity_id}")
            entity.identity_status = "IDENTIFIED"
            entity.entity_data["identity_status"] = "IDENTIFIED"
            return entity

        identity_status = "IDENTIFIED" if resolution.status == "NEW" else "UNKNOWN"
        entity = self.projector.create(
            record,
            uuid4(),
            identity_status=identity_status,
        )
        self.session.add(entity)
        return entity

    def _attach_identity_keys(
        self,
        entity: Entity,
        record: UnifiedRecord,
        keys: tuple[tuple[str, str], ...],
    ) -> None:
        for key_type, key_value in keys:
            existing_id = self.session.scalar(
                select(EntityIdentityKey.id).where(
                    EntityIdentityKey.reconnaissance_system
                    == record.reconnaissance_system,
                    EntityIdentityKey.entity_type == record.entity_type.value,
                    EntityIdentityKey.key_type == key_type,
                    EntityIdentityKey.key_value == key_value,
                )
            )
            if existing_id is not None:
                continue
            self.session.add(
                EntityIdentityKey(
                    id=uuid4(),
                    entity_id=entity.id,
                    reconnaissance_system=record.reconnaissance_system,
                    entity_type=record.entity_type.value,
                    key_type=key_type,
                    key_value=key_value,
                )
            )

    def _record_conflict(
        self,
        stored: StoredUnifiedRecord,
        resolution: IdentityResolution,
    ) -> UUID | None:
        review_task_id = None
        if self.review is not None:
            review_task = self.review.create_identity_conflict(stored, resolution)
            review_task_id = self._identifier(review_task)
        if self.audit is not None:
            self.audit.record_conflict(stored, resolution)
        return review_task_id

    def _record_projection(
        self,
        stored: StoredUnifiedRecord,
        entity: Entity,
        track_point: EntityTrackPoint | None,
    ) -> None:
        if self.audit is not None:
            self.audit.record_projection(stored, entity, track_point)

    @staticmethod
    def _identifier(value: Any) -> UUID | None:
        if isinstance(value, UUID):
            return value
        identifier = getattr(value, "id", None)
        return identifier if isinstance(identifier, UUID) else None
