from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import ServiceContainer, get_services
from app.api.schemas import ReviewDecisionCommand, ReviewTaskListQuery

router = APIRouter(prefix="/review", tags=["review"])
Services = Annotated[ServiceContainer, Depends(get_services)]


@router.get("/tasks")
def list_review_tasks(
    services: Services,
    query: Annotated[ReviewTaskListQuery, Query()],
) -> dict[str, Any]:
    return services.review.list_tasks(query)


@router.post("/tasks/{task_id}/resolve")
def resolve_review_task(
    task_id: UUID,
    command: ReviewDecisionCommand,
    services: Services,
) -> dict[str, Any]:
    if command.task_id != task_id:
        raise HTTPException(
            status_code=422,
            detail="path task_id does not match request task_id",
        )
    return services.review.resolve(command)
