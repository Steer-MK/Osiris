from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.entity_fields import ENTITY_FIELDS
from app.domain.enums import EntityType


class UnifiedRecord(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    record_id: str = Field(min_length=1)
    reconnaissance_system: str = Field(min_length=1)
    entity_type: EntityType
    observed_at: datetime
    data: dict[str, Any] = Field(default_factory=dict)
    annotated_at: datetime | None = None

    @field_validator("observed_at", "annotated_at")
    @classmethod
    def require_timezone(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("timestamp must include a timezone")
        return value.astimezone(UTC)

    @field_validator("data")
    @classmethod
    def validate_known_fields(cls, value: dict[str, Any]) -> dict[str, Any]:
        unknown = set(value) - set(ENTITY_FIELDS)
        if unknown:
            raise ValueError(f"unsupported entity fields: {sorted(unknown)}")
        return value
