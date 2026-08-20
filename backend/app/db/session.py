from collections.abc import Callable

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker


def create_session_factory(
    database_url: str,
    *,
    engine_factory: Callable[..., Engine] = create_engine,
) -> sessionmaker[Session]:
    engine = engine_factory(database_url, pool_pre_ping=True)
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
