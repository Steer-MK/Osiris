from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import ServiceContainer, get_services
from app.api.schemas import AuditListQuery

router = APIRouter(tags=["audit"])
Services = Annotated[ServiceContainer, Depends(get_services)]


@router.get("/audit-events")
def list_audit_events(
    services: Services,
    query: Annotated[AuditListQuery, Query()],
) -> dict[str, Any]:
    return services.audit.list_events(query)
