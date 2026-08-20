from enum import StrEnum


class EntityType(StrEnum):
    AIRCRAFT = "aircraft"
    VESSEL = "vessel"


class IdentityStatus(StrEnum):
    IDENTIFIED = "IDENTIFIED"
    UNKNOWN = "UNKNOWN"
    IDENTITY_CONFLICT = "IDENTITY_CONFLICT"
