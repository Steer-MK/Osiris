from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import ServiceContainer, get_services
from app.api.schemas import EntityListQuery, TrackQuery

router = APIRouter(tags=["entities"])
Services = Annotated[ServiceContainer, Depends(get_services)]


@router.get("/entities")
def list_entities(
    services: Services,
    query: Annotated[EntityListQuery, Query()],
) -> dict[str, Any]:
    return services.entities.list_entities(query)


@router.get("/entities/{entity_id}")
def get_entity(entity_id: UUID, services: Services) -> dict[str, Any]:
    entity = services.entities.get_entity(entity_id)
    if entity is None:
        raise HTTPException(status_code=404, detail="entity not found")
    return entity


@router.get("/entities/{entity_id}/track")
def get_track(
    entity_id: UUID,
    services: Services,
    query: Annotated[TrackQuery, Query()],
) -> dict[str, Any]:
    track = services.entities.get_track(entity_id, query)
    if track is None:
        raise HTTPException(status_code=404, detail="entity not found")
    return track
