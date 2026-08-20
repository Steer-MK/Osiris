from __future__ import annotations

from collections.abc import Generator
from dataclasses import dataclass
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session


@dataclass(frozen=True, slots=True)
class ServiceContainer:
    records: Any
    entities: Any
    review: Any
    recompute: Any
    audit: Any


def get_services(request: Request) -> Generator[ServiceContainer, None, None]:
    services = getattr(request.app.state, "services", None)
    if services is not None:
        yield services
        return

    session_factory = getattr(request.app.state, "session_factory", None)
    if session_factory is None:
        raise RuntimeError("application services are not configured")

    from app.services.runtime import build_service_container

    session: Session = session_factory()
    try:
        yield build_service_container(session)
    finally:
        session.close()
