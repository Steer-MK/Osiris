from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import TypeAdapter

from app.domain.enums import EntityType
from app.domain.resolution import EntityResolutionRule

_CONFIG_MAP_ADAPTER = TypeAdapter(dict[EntityType, EntityResolutionRule])


def load_entity_type_configs(path: Path) -> dict[EntityType, EntityResolutionRule]:
    payload = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("entity type configuration must be a mapping")

    rules: dict[str, dict[str, Any]] = {}
    for entity_type, rule_payload in payload.items():
        if not isinstance(rule_payload, dict):
            raise ValueError(f"configuration for {entity_type!r} must be a mapping")
        rules[str(entity_type)] = {
            "entity_type": entity_type,
            **rule_payload,
        }

    validated = _CONFIG_MAP_ADAPTER.validate_python(rules)
    expected_types = set(EntityType)
    if set(validated) != expected_types:
        missing = sorted(entity_type.value for entity_type in expected_types - set(validated))
        extra = sorted(str(entity_type) for entity_type in set(validated) - expected_types)
        expected = sorted(item.value for item in EntityType)
        raise ValueError(
            f"entity type configuration must define exactly {expected}; "
            f"missing={missing}, extra={extra}"
        )
    return validated
