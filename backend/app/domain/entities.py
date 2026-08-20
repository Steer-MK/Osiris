from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.domain.enums import EntityType


class EntityTypeDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    entity_type: EntityType
    unique_attributes: tuple[str, ...] = Field(min_length=1)
    key_attributes: tuple[str, ...] = Field(min_length=1)

    @field_validator("unique_attributes", "key_attributes")
    @classmethod
    def validate_attribute_names(
        cls,
        value: tuple[str, ...],
    ) -> tuple[str, ...]:
        if any(not attribute for attribute in value):
            raise ValueError("attribute names must not be blank")
        if len(value) != len(set(value)):
            raise ValueError("attribute names must not contain duplicates")
        return value

    @model_validator(mode="after")
    def require_disjoint_attribute_groups(self) -> EntityTypeDefinition:
        overlap = set(self.unique_attributes) & set(self.key_attributes)
        if overlap:
            raise ValueError(
                "attributes cannot appear in both unique_attributes and key_attributes"
            )
        return self
