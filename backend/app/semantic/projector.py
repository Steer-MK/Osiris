from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from app.db.models import Entity
from app.domain.entity_fields import empty_entity_data
from app.domain.unified_records import UnifiedRecord


class EntityProjector:
    def create(
        self,
        record: UnifiedRecord,
        entity_id: UUID,
        *,
        identity_status: str = "UNKNOWN",
    ) -> Entity:
        data = empty_entity_data()
        accepted = self._accepted_values(record)
        data.update(accepted)
        data["entity_uuid"] = str(entity_id)
        data["entity_type"] = record.entity_type.value
        data["reconnaissance_system"] = record.reconnaissance_system
        data["identity_status"] = identity_status
        data["_meta"] = {
            field_name: self._field_metadata(record) for field_name in accepted
        }
        return Entity(
            id=entity_id,
            entity_type=record.entity_type.value,
            reconnaissance_system=record.reconnaissance_system,
            identity_status=identity_status,
            entity_data=data,
        )

    def update(self, entity: Entity, record: UnifiedRecord) -> Entity:
        if entity.entity_type != record.entity_type.value:
            raise ValueError("record and entity types differ")
        if entity.reconnaissance_system != record.reconnaissance_system:
            raise ValueError("record and entity reconnaissance systems differ")

        current = dict(entity.entity_data)
        metadata = dict(current.get("_meta", {}))
        for field_name, value in self._accepted_values(record).items():
            previous = metadata.get(field_name)
            if previous is None or self._is_newer(record, previous):
                current[field_name] = value
                metadata[field_name] = self._field_metadata(record)

        current["_meta"] = metadata
        current["identity_status"] = entity.identity_status
        entity.entity_data = current
        entity.updated_at = datetime.now(UTC)
        return entity

    @classmethod
    def _accepted_values(cls, record: UnifiedRecord) -> dict[str, Any]:
        values = {
            key: value
            for key, value in record.data.items()
            if value is not None
        }
        values["observed_at"] = cls._serialize_timestamp(record.observed_at)
        return values

    @classmethod
    def _field_metadata(cls, record: UnifiedRecord) -> dict[str, Any]:
        annotated_at = record.annotated_at or record.observed_at
        return {
            "observed_at": cls._serialize_timestamp(record.observed_at),
            "annotated_at": cls._serialize_timestamp(annotated_at),
            "record_id": record.record_id,
        }

    @classmethod
    def _is_newer(cls, record: UnifiedRecord, previous: dict[str, Any]) -> bool:
        previous_observed = cls._parse_timestamp(previous.get("observed_at"))
        if previous_observed is None:
            return True
        if record.observed_at != previous_observed:
            return record.observed_at > previous_observed

        incoming_annotated = record.annotated_at or record.observed_at
        previous_annotated = cls._parse_timestamp(previous.get("annotated_at"))
        return previous_annotated is None or incoming_annotated > previous_annotated

    @staticmethod
    def _serialize_timestamp(value: datetime) -> str:
        return value.astimezone(UTC).isoformat().replace("+00:00", "Z")

    @staticmethod
    def _parse_timestamp(value: Any) -> datetime | None:
        if isinstance(value, datetime):
            return value.astimezone(UTC)
        if not isinstance(value, str):
            return None
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)
        except ValueError:
            return None
