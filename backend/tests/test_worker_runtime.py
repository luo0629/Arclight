from pathlib import Path
from types import SimpleNamespace

from arclight.core.config import Settings
from arclight.persistence import session as session_module
from arclight.workers import tasks
from arclight.workers.celery_app import celery_app


def _pg_settings(url: str = "postgresql+psycopg://u:p@localhost:5432/arclight") -> Settings:
    return Settings(environment="test", database_url=url, checkpoint_url=url)


def test_task_routes_isolate_heavy_preview_and_candidate_imports() -> None:
    routes = celery_app.conf.task_routes
    assert celery_app.conf.task_default_queue == "workflow"
    assert routes["arclight.execute_generation"] == {"queue": "generation.interactive"}
    assert routes["arclight.execute_preview"] == {"queue": "generation.batch"}
    assert routes["arclight.execute_render"] == {"queue": "generation.batch"}
    assert routes["arclight.dispatch_outbox"] == {"queue": "scheduler.control"}
    assert routes["arclight.coordinate_production"] == {"queue": "scheduler.control"}
    assert routes["arclight.recover_generation"] == {"queue": "generation.recovery"}
    assert routes["arclight.import_generation_candidates"] == {"queue": "generation.recovery"}


def test_build_engine_passes_pool_bounds_only_for_non_sqlite(monkeypatch) -> None:
    captured: list[tuple[str, dict[str, object]]] = []

    def fake_create_engine(url: str, **kwargs: object):
        captured.append((url, kwargs))
        return SimpleNamespace(dialect=SimpleNamespace(name="postgresql"))

    monkeypatch.setattr(session_module, "create_engine", fake_create_engine)
    session_module.build_engine(_pg_settings(), pool_size=2, max_overflow=3)
    assert captured[-1][1]["pool_size"] == 2
    assert captured[-1][1]["max_overflow"] == 3
    assert captured[-1][1]["pool_pre_ping"] is True

    sqlite_settings = Settings(environment="test", database_url="sqlite:///:memory:")
    captured.clear()
    session_module.build_engine(sqlite_settings, pool_size=2, max_overflow=3)
    assert "pool_size" not in captured[-1][1]
    assert "max_overflow" not in captured[-1][1]


def test_worker_engine_reuses_per_pid_and_handles_fork_url_change_and_shutdown(
    monkeypatch,
) -> None:
    tasks._reset_worker_engine(dispose=False)
    created: list[SimpleNamespace] = []

    def fake_default_build(settings: Settings, *, pool_size=None, max_overflow=None):
        engine = SimpleNamespace(
            url=settings.database_url,
            pool_size=pool_size,
            max_overflow=max_overflow,
            disposed=0,
        )
        engine.dispose = lambda: setattr(engine, "disposed", engine.disposed + 1)
        created.append(engine)
        return engine

    monkeypatch.setattr(tasks, "_default_build_engine", fake_default_build)
    monkeypatch.setattr(tasks, "build_engine", fake_default_build)
    monkeypatch.setattr(tasks, "session_factory", lambda engine, settings: engine)

    pid = 1001
    monkeypatch.setattr(tasks.os, "getpid", lambda: pid)

    try:
        settings_a = _pg_settings("postgresql+psycopg://u:p@localhost:5432/db_a")
        with tasks._task_session_factory(settings_a) as first:
            pass
        with tasks._task_session_factory(settings_a) as second:
            pass
        assert first is second
        assert len(created) == 1
        assert created[0].pool_size == tasks.WORKER_POOL_SIZE
        assert created[0].max_overflow == tasks.WORKER_MAX_OVERFLOW
        assert created[0].disposed == 0

        # Changing URL within the same PID disposes the replaced engine cleanly.
        settings_b = _pg_settings("postgresql+psycopg://u:p@localhost:5432/db_b")
        with tasks._task_session_factory(settings_b) as third:
            pass
        assert third is not first
        assert created[0].disposed == 1
        assert created[1].disposed == 0

        # Simulate fork: child gets new PID and worker_process_init must NOT close parent socket.
        pid = 1002
        tasks._on_worker_process_init()
        assert created[1].disposed == 0
        with tasks._task_session_factory(settings_b) as child_engine:
            pass
        assert child_engine is not third
        assert created[1].disposed == 0
        assert created[2].disposed == 0

        # Shutdown disposes the current process engine cleanly.
        tasks._on_worker_process_shutdown()
        assert created[2].disposed == 1
    finally:
        tasks._reset_worker_engine(dispose=False)


def test_sqlite_and_monkeypatched_build_engine_dispose_per_task(monkeypatch, tmp_path) -> None:
    tasks._reset_worker_engine(dispose=False)
    db_file = tmp_path / "worker.db"
    sqlite_settings = Settings(environment="test", database_url=f"sqlite:///{db_file.as_posix()}")

    # SQLite always disposes immediately and leaves cache empty so temp DB files can be deleted.
    with tasks._task_session_factory(sqlite_settings) as factory:
        assert factory is not None
    assert tasks._worker_engine is None

    # Monkeypatching tasks.build_engine bypasses the shared cache and disposes per call.
    disposed = 0

    def patched_build(_settings: Settings):
        def _dispose() -> None:
            nonlocal disposed
            disposed += 1

        return SimpleNamespace(dispose=_dispose)

    monkeypatch.setattr(tasks, "build_engine", patched_build)
    monkeypatch.setattr(tasks, "session_factory", lambda engine, settings: engine)
    with tasks._task_session_factory(_pg_settings()):
        pass
    assert disposed == 1
    assert tasks._worker_engine is None


def test_compose_redis_locks_noeviction_policy() -> None:
    compose = (Path(__file__).resolve().parents[2] / "compose.yaml").read_text(encoding="utf-8")
    assert "--appendonly" in compose
    assert "--maxmemory-policy" in compose
    assert "noeviction" in compose
