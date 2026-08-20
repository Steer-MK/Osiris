from __future__ import annotations

from enum import StrEnum

from pydantic import Field, model_validator

from app.domain.entities import EntityTypeDefinition


class MatcherName(StrEnum):
    EXACT_STRING = "exact_string"
    FUZZY_STRING = "fuzzy_string"
    NUMERIC_RANGE = "numeric_range"
    TIME_WINDOW = "time_window"
    GEOSPATIAL_DISTANCE = "geospatial_distance"


class EntityResolutionRule(EntityTypeDefinition):
    attribute_matchers: dict[str, MatcherName]
    attribute_weights: dict[str, float]
    auto_merge_threshold: float = Field(ge=0, le=1)
    review_threshold: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def validate_resolution_rule(self) -> EntityResolutionRule:
        key_attributes = set(self.key_attributes)
        if set(self.attribute_matchers) != key_attributes:
            raise ValueError("attribute_matchers must map exactly the configured key_attributes")
        if set(self.attribute_weights) != key_attributes:
            raise ValueError("attribute_weights must map exactly the configured key_attributes")
        if any(weight <= 0 for weight in self.attribute_weights.values()):
            raise ValueError("attribute_weights must all be positive")
        if self.review_threshold >= self.auto_merge_threshold:
            raise ValueError("threshold order must satisfy review_threshold < auto_merge_threshold")
        return self
