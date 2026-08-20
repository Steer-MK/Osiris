from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import EntityIdentityKey
from app.domain.entity_fields import identity_candidates
from app.domain.unified_records import UnifiedRecord


@dataclass(frozen=True, slots=True)
class IdentityResolution:
    status: str
    entity_id: UUID | None
    keys_to_add: tuple[tuple[str, str], ...]
    conflict_details: dict[str, str] | None = None


class IdentityResolver:
    def __init__(self, session: Session) -> None:
        self.session = session

    def resolve(self, record: UnifiedRecord) -> IdentityResolution:
        candidates = tuple(identity_candidates(record.entity_type.value, record.data))
        if not candidates:
            return IdentityResolution("UNKNOWN", None, ())

        matches: dict[str, UUID] = {}
        for key_type, key_value in candidates:
            entity_id = self.session.scalar(
                select(EntityIdentityKey.entity_id).where(
                    EntityIdentityKey.reconnaissance_system
                    == record.reconnaissance_system,
                    EntityIdentityKey.entity_type == record.entity_type.value,
                    EntityIdentityKey.key_type == key_type,
                    EntityIdentityKey.key_value == key_value,
                )
            )
            if entity_id is not None:
                matches[key_type] = entity_id

        distinct_entities = set(matches.values())
        if len(distinct_entities) > 1:
            return IdentityResolution(
                "IDENTITY_CONFLICT",
                None,
                (),
                {
                    f"{key_type}_entity_id": str(entity_id)
                    for key_type, entity_id in matches.items()
                },
            )

        entity_id = next(iter(distinct_entities), None)
        return IdentityResolution(
            "IDENTIFIED" if entity_id is not None else "NEW",
            entity_id,
            candidates,
        )
