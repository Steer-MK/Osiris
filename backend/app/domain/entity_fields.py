from __future__ import annotations

import re
from typing import Any

ENTITY_FIELDS = (
    "observed_at",
    "longitude",
    "latitude",
    "altitude_m",
    "english_name",
    "target_name",
    "callsign",
    "batch_number",
    "tail_number",
    "country",
    "service",
    "affiliation",
    "target_nature",
    "target_category",
    "aircraft_model",
    "ship_class",
    "category",
    "reconnaissance_system_name",
    "identification_number",
    "registration_number",
    "ip",
    "mmsi",
    "imo",
    "transponder_number",
    "radar_station_number",
)

IDENTITY_FIELDS = {
    "aircraft": ("tail_number", "batch_number"),
    "vessel": ("imo", "mmsi"),
}


def empty_entity_data() -> dict[str, Any]:
    return {field_name: None for field_name in ENTITY_FIELDS}


def normalize_identity_value(value: str) -> str:
    return re.sub(r"[^0-9A-Za-z]+", "", value.strip()).upper()


def identity_candidates(
    entity_type: str,
    data: dict[str, Any],
) -> list[tuple[str, str]]:
    candidates: list[tuple[str, str]] = []
    for field_name in IDENTITY_FIELDS[entity_type]:
        value = data.get(field_name)
        if not isinstance(value, str) or not value.strip():
            continue
        normalized = normalize_identity_value(value)
        if normalized:
            candidates.append((field_name, normalized))
    return candidates
