from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.domain.enums import EntityType
from app.domain.unified_records import UnifiedRecord


class APIModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PageQuery(APIModel):
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=50, ge=1, le=500)


class UnifiedRecordRequest(APIModel):
    record_id: str = Field(min_length=1)
    reconnaissance_system: str = Field(min_length=1)
    entity_type: EntityType
    observed_at: datetime
    data: dict[str, Any] = Field(default_factory=dict)
    annotated_at: datetime | None = None

    @model_validator(mode="after")
    def validate_domain_contract(self) -> UnifiedRecordRequest:
        UnifiedRecord.model_validate(self.model_dump())
        return self


class TrackQuery(PageQuery):
    observed_from: datetime | None = None
    observed_to: datetime | None = None

    @model_validator(mode="after")
    def validate_time_range(self) -> TrackQuery:
        if (
            self.observed_from is not None
            and self.observed_to is not None
            and self.observed_from > self.observed_to
        ):
            raise ValueError("observed_from must not be after observed_to")
        return self


class EntityListQuery(PageQuery):
    entity_type: EntityType | None = None
    reconnaissance_system: str | None = None
    identity_status: str | None = None
    updated_from: datetime | None = None
    updated_to: datetime | None = None
    min_lon: float | None = Field(default=None, ge=-180, le=180)
    min_lat: float | None = Field(default=None, ge=-90, le=90)
    max_lon: float | None = Field(default=None, ge=-180, le=180)
    max_lat: float | None = Field(default=None, ge=-90, le=90)

    @model_validator(mode="after")
    def validate_filters(self) -> EntityListQuery:
        coordinates = (self.min_lon, self.min_lat, self.max_lon, self.max_lat)
        if any(value is not None for value in coordinates) and any(
            value is None for value in coordinates
        ):
            raise ValueError("bounding box requires all four coordinates")
        if self.bounding_box is not None:
            min_lon, min_lat, max_lon, max_lat = self.bounding_box
            if min_lon >= max_lon or min_lat >= max_lat:
                raise ValueError("bounding box minimums must be less than maximums")
        if (
            self.updated_from is not None
            and self.updated_to is not None
            and self.updated_from > self.updated_to
        ):
            raise ValueError("updated_from must not be after updated_to")
        return self

    @property
    def bounding_box(self) -> tuple[float, float, float, float] | None:
        if (
            self.min_lon is None
            or self.min_lat is None
            or self.max_lon is None
            or self.max_lat is None
        ):
            return None
        return (self.min_lon, self.min_lat, self.max_lon, self.max_lat)


class ReviewAction(StrEnum):
    ASSIGN_EXISTING = "assign_existing"
    CREATE_NEW = "create_new"
    REJECT = "reject"


class ReviewDecisionCommand(APIModel):
    task_id: UUID
    action: ReviewAction
    actor: str = Field(min_length=1)
    target_entity_id: UUID | None = None
    rationale: str | None = None

    @model_validator(mode="after")
    def require_assignment_target(self) -> ReviewDecisionCommand:
        if (
            self.action is ReviewAction.ASSIGN_EXISTING
            and self.target_entity_id is None
        ):
            raise ValueError("assign_existing requires target_entity_id")
        if (
            self.action is not ReviewAction.ASSIGN_EXISTING
            and self.target_entity_id is not None
        ):
            raise ValueError("target_entity_id is only valid for assign_existing")
        return self


class ReviewTaskListQuery(PageQuery):
    status: str | None = "PENDING"
    entity_type: EntityType | None = None
    reconnaissance_system: str | None = None


class RevokeLinkCommand(APIModel):
    actor: str = Field(min_length=1)
    rationale: str = Field(min_length=1)


class RecomputeCommand(APIModel):
    actor: str = Field(min_length=1)
    entity_type: EntityType | None = None
    reconnaissance_system: str | None = None
    observed_from: datetime | None = None
    observed_to: datetime | None = None

    @model_validator(mode="after")
    def validate_time_range(self) -> RecomputeCommand:
        if (
            self.observed_from is not None
            and self.observed_to is not None
            and self.observed_from > self.observed_to
        ):
            raise ValueError("observed_from must not be after observed_to")
        return self

    def semantic_scope(self) -> dict[str, Any]:
        return {
            key: value
            for key, value in {
                "entity_type": (
                    self.entity_type.value if self.entity_type is not None else None
                ),
                "reconnaissance_system": self.reconnaissance_system,
                "observed_from": self.observed_from,
                "observed_to": self.observed_to,
            }.items()
            if value is not None
        }


class CandidateListQuery(PageQuery):
    status: str = Field(default="REVIEW_REQUIRED", min_length=1)
    entity_type: EntityType | None = None
    source_id: str | None = None


class AuditListQuery(PageQuery):
    actor: str | None = None
    action: str | None = None
    entity_id: UUID | None = None
    unified_record_id: UUID | None = None
    reconnaissance_system: str | None = None
    occurred_from: datetime | None = None
    occurred_to: datetime | None = None


class ErrorBody(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody
