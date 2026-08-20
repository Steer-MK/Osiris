from __future__ import annotations

from sqlalchemy.orm import Session

from app.api.dependencies import ServiceContainer
from app.services.audit_service import AuditService
from app.services.query_service import EntityQueryService
from app.services.recompute_service import RecomputeService
from app.services.record_service import RecordService
from app.services.review_service import ReviewService


def build_service_container(session: Session) -> ServiceContainer:
    audit = AuditService(session)
    review = ReviewService(session, audit=audit)
    return ServiceContainer(
        records=RecordService(session, review=review, audit=audit),
        entities=EntityQueryService(session),
        review=review,
        recompute=RecomputeService(session, audit=audit),
        audit=audit,
    )
