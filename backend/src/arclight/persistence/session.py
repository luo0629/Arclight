from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import sessionmaker

from arclight.core.config import Settings


def build_engine(
    settings: Settings,
    *,
    pool_size: int | None = None,
    max_overflow: int | None = None,
) -> Engine:
    is_sqlite = settings.database_url.startswith("sqlite")
    options = {"check_same_thread": False} if is_sqlite else {}
    kwargs: dict[str, object] = {"pool_pre_ping": True, "connect_args": options}
    if not is_sqlite:
        if pool_size is not None:
            kwargs["pool_size"] = pool_size
        if max_overflow is not None:
            kwargs["max_overflow"] = max_overflow
    engine = create_engine(settings.database_url, **kwargs)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _record):
            connection.execute("PRAGMA foreign_keys=ON")

    return engine


def session_factory(engine: Engine, settings: Settings | None = None) -> sessionmaker:
    return sessionmaker(engine, expire_on_commit=False, info={"settings": settings})
