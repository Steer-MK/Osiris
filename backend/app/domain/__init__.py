"""Pure domain contracts shared by semantic processing and APIs."""

from app.domain.entities import EntityTypeDefinition
from app.domain.entity_fields import (
    ENTITY_FIELDS,
    IDENTITY_FIELDS,
    empty_entity_data,
    identity_candidates,
    normalize_identity_value,
)
from app.domain.enums import EntityType, IdentityStatus
from app.domain.resolution import EntityResolutionRule, MatcherName
from app.domain.unified_records import UnifiedRecord

__all__ = [
    "ENTITY_FIELDS",
    "EntityResolutionRule",
    "EntityType",
    "EntityTypeDefinition",
    "IDENTITY_FIELDS",
    "IdentityStatus",
    "MatcherName",
    "UnifiedRecord",
    "empty_entity_data",
    "identity_candidates",
    "normalize_identity_value",
]
