from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.api.dependencies import ServiceContainer, get_services
from app.api.schemas import UnifiedRecordRequest
from app.domain.unified_records import UnifiedRecord
from app.services.record_service import RecordProcessResult

router = APIRouter(tags=["records"])
Services = Annotated[ServiceContainer, Depends(get_services)]


@router.post("/records", status_code=201, response_model=None)
def create_record(
    request: UnifiedRecordRequest,
    services: Services,
) -> dict[str, Any] | JSONResponse:
    record = UnifiedRecord.model_validate(request.model_dump())
    result = services.records.process(record)
    payload = serialize_record_result(result)
    if result.status == "IDENTITY_CONFLICT":
        return JSONResponse(status_code=202, content=jsonable_encoder(payload))
    return payload


def serialize_record_result(result: RecordProcessResult) -> dict[str, Any]:
    return {
        "record_id": str(result.record_id),
        "status": result.status,
        "entity_uuid": str(result.entity_id) if result.entity_id is not None else None,
        "track_point_created": result.track_point_created,
        "review_task_id": (
            str(result.review_task_id) if result.review_task_id is not None else None
        ),
    }
