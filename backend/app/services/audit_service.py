from __future__ import annotations

from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.schemas import AuditListQuery
from app.db.models import AuditEvent, Entity, EntityTrackPoint
from app.db.models import UnifiedRecord as StoredUnifiedRecord
from app.semantic.identity import IdentityResolution


class AuditService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def record(
        self,
        action: str,
        actor: str,
        *,
        record_id: UUID | None = None,
        entity_id: UUID | None = None,
        details: dict[str, Any] | None = None,
    ) -> AuditEvent:
        event = AuditEvent(
            id=uuid4(),
            actor=actor,
            action=action,
            entity_id=entity_id,
            unified_record_id=record_id,
            details={
                "before": {},
                "after": {},
                "reason": None,
                **(details or {}),
            },
        )
        self.session.add(event)
        return event

    def record_conflict(
        self,
        record: StoredUnifiedRecord,
        resolution: IdentityResolution,
    ) -> AuditEvent:
        return self.record(
            "record.identity_conflict",
            "system",
            record_id=record.id,
            details={
                "reason": "identity conflict",
                "reconnaissance_system": record.reconnaissance_system,
                "matches": dict(resolution.conflict_details or {}),
            },
        )

    def record_projection(
        self,
        record: StoredUnifiedRecord,
        entity: Entity,
        track_point: EntityTrackPoint | None,
    ) -> AuditEvent:
        return self.record(
            "record.projected",
            "system",
            record_id=record.id,
            entity_id=entity.id,
            details={
                "after": dict(entity.entity_data),
                "reason": "record projection",
                "reconnaissance_system": record.reconnaissance_system,
                "track_point_created": track_point is not None,
            },
        )

    def list_events(self, query: AuditListQuery) -> dict[str, Any]:
        predicates = self._predicates(query)
        total = int(
            self.session.scalar(
                select(func.count()).select_from(AuditEvent).where(*predicates)
            )
            or 0
        )
        statement = (
            select(AuditEvent)
            .where(*predicates)
            .order_by(AuditEvent.occurred_at.desc(), AuditEvent.id.desc())
            .offset((query.page - 1) * query.page_size)
            .limit(query.page_size)
        )
        items = [
            serialize_audit_event(event)
            for event in self.session.scalars(statement).all()
        ]
        return {
            "items": items,
            "page": query.page,
            "page_size": query.page_size,
            "total": total,
        }

    @staticmethod
    def _predicates(query: AuditListQuery) -> list[Any]:
        predicates: list[Any] = []
        for column, value in (
            (AuditEvent.actor, query.actor),
            (AuditEvent.action, query.action),
            (AuditEvent.entity_id, query.entity_id),
            (AuditEvent.unified_record_id, query.unified_record_id),
        ):
            if value is not None:
                predicates.append(column == value)
        if query.reconnaissance_system is not None:
            predicates.append(
                AuditEvent.details["reconnaissance_system"].as_string()
                == query.reconnaissance_system
            )
        if query.occurred_from is not None:
            predicates.append(AuditEvent.occurred_at >= query.occurred_from)
        if query.occurred_to is not None:
            predicates.append(AuditEvent.occurred_at <= query.occurred_to)
        return predicates


def serialize_audit_event(event: AuditEvent) -> dict[str, Any]:
    return {
        "id": str(event.id),
        "actor": event.actor,
        "action": event.action,
        "entity_id": str(event.entity_id) if event.entity_id is not None else None,
        "unified_record_id": (
            str(event.unified_record_id)
            if event.unified_record_id is not None
            else None
        ),
        "details": dict(event.details),
        "occurred_at": event.occurred_at,
    }
