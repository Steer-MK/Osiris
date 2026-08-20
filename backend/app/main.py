from __future__ import annotations

import os
from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session, sessionmaker

from app.api import (
    audit,
    entities,
    recompute,
    records,
    review,
)
from app.api.dependencies import ServiceContainer
from app.db.session import create_session_factory
from app.services.review_service import (
    InvalidReviewTargetError,
    ReviewConflictError,
)


def create_app(
    services: ServiceContainer | None = None,
    *,
    session_factory: sessionmaker[Session] | Any | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if services is not None:
            app.state.services = services
        yield

    application = FastAPI(title="OSIRIS Semantic Platform API", lifespan=lifespan)
    if services is not None:
        application.state.services = services
    else:
        application.state.session_factory = session_factory or _create_runtime_session

    application.include_router(records.router)
    application.include_router(entities.router)
    application.include_router(review.router)
    application.include_router(recompute.router)
    application.include_router(audit.router)

    @application.get("/health", tags=["operations"])
    def health() -> dict[str, str]:
        return {"status": "healthy"}

    @application.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request,
        error: RequestValidationError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "request validation failed",
                    "details": _jsonable_errors(error.errors()),
                }
            },
        )

    @application.exception_handler(HTTPException)
    async def http_error_handler(
        _request: Request,
        error: HTTPException,
    ) -> JSONResponse:
        code = "NOT_FOUND" if error.status_code == 404 else "HTTP_ERROR"
        return JSONResponse(
            status_code=error.status_code,
            content={
                "error": {
                    "code": code,
                    "message": str(error.detail),
                }
            },
        )

    @application.exception_handler(LookupError)
    async def lookup_error_handler(
        _request: Request,
        error: LookupError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=404,
            content={
                "error": {
                    "code": "NOT_FOUND",
                    "message": str(error),
                }
            },
        )

    @application.exception_handler(InvalidReviewTargetError)
    async def invalid_review_target_handler(
        _request: Request,
        error: InvalidReviewTargetError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "INVALID_REVIEW_TARGET",
                    "message": str(error),
                }
            },
        )

    @application.exception_handler(ReviewConflictError)
    async def review_conflict_handler(
        _request: Request,
        error: ReviewConflictError,
    ) -> JSONResponse:
        return JSONResponse(
            status_code=409,
            content={
                "error": {
                    "code": "REVIEW_CONFLICT",
                    "message": str(error),
                }
            },
        )

    return application


def _jsonable_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for error in errors:
        item = dict(error)
        context = item.get("ctx")
        if isinstance(context, dict):
            item["ctx"] = {key: str(value) for key, value in context.items()}
        normalized.append(item)
    return normalized


def _create_runtime_session() -> Session:
    return _runtime_session_factory()()


@lru_cache(maxsize=1)
def _runtime_session_factory() -> sessionmaker[Session]:
    database_url = os.environ.get(
        "OSIRIS_DATABASE_URL",
        "postgresql+psycopg://osiris:osiris@postgres:5432/osiris",
    )
    return create_session_factory(database_url)


app = create_app()
