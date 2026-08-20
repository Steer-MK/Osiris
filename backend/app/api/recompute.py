from __future__ import annotations

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse

from app.api.dependencies import ServiceContainer, get_services
from app.api.schemas import RecomputeCommand

router = APIRouter(tags=["recompute"])
Services = Annotated[ServiceContainer, Depends(get_services)]


@router.post(
    "/recompute",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=None,
)
def start_recompute(
    command: RecomputeCommand,
    services: Services,
) -> dict[str, Any] | JSONResponse:
    result = services.recompute.start(command.semantic_scope(), command.actor)
    if result["status"] == "FAILED":
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "RECOMPUTE_FAILED",
                    "message": result.get("error") or "recompute failed",
                    "details": {"run_id": result["run_id"]},
                }
            },
        )
    return result


@router.get("/recompute/{run_id}")
def get_recompute_run(run_id: UUID, services: Services) -> dict[str, Any]:
    run = services.recompute.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail="recompute run not found")
    return run
