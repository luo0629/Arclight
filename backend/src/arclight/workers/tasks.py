import os
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import timedelta
from threading import Lock
from uuid import UUID

from celery.signals import worker_process_init, worker_process_shutdown
from sqlalchemy import String, cast, func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, aliased, sessionmaker

from arclight.application import generation_artifacts
from arclight.application.agent_workflows import WorkflowExecutionDeferred, WorkflowRecoveryFailed
from arclight.application.commands import emit
from arclight.application.generation_candidates import import_attempt, pending_attempts
from arclight.application.generation_delivery import consume_dispatch
from arclight.application.generation_events import publish_dispatches
from arclight.application.generation_leases import LeasePolicy
from arclight.application.generation_queues import QUEUES, claim_recovery_scan
from arclight.application.generation_recovery import recover_job, recovery_candidates
from arclight.application.media_services import connection_for_job
from arclight.application.model_gateway import lock_gate
from arclight.application.production_events import consume_stage_event, publish_stage_events
from arclight.application.render_dispatch import candidates as render_candidates
from arclight.application.render_execution import execute_render
from arclight.application.rendering import execute_preview
from arclight.application.runtime import execute_run
from arclight.core.config import Settings, get_settings
from arclight.domain.enums import RunStatus
from arclight.persistence.agent_limits import AgentRunLimit
from arclight.persistence.agent_loops import AgentLoop
from arclight.persistence.base import utcnow
from arclight.persistence.models import (
    GenerationAttempt,
    GenerationJob,
    OutboxEvent,
    RenderExecution,
    RenderJob,
    WorkflowRecoveryCounter,
    WorkflowRun,
)
from arclight.persistence.session import (
    build_engine as _default_build_engine,
)
from arclight.persistence.session import (
    session_factory,
)
from arclight.persistence.versions import VersionBinding
from arclight.providers.media_cancel import get_media_cancel_provider
from arclight.providers.media_outputs import get_media_output_provider
from arclight.providers.media_query import get_media_query_provider
from arclight.providers.media_submission import get_media_submission_provider
from arclight.workers.celery_app import celery_app

build_engine = _default_build_engine

MAX_WORKFLOW_RECOVERY_FAILURES = 7
WORKER_POOL_SIZE = 2
WORKER_MAX_OVERFLOW = 3
_worker_engine_lock = Lock()
_worker_engine_key: tuple[int, str] | None = None
_worker_engine: Engine | None = None


def _reset_worker_engine(*, dispose: bool) -> None:
    global _worker_engine_key, _worker_engine
    with _worker_engine_lock:
        engine = _worker_engine
        _worker_engine_key = None
        _worker_engine = None
    if dispose and engine is not None:
        engine.dispose()


@worker_process_init.connect
def _on_worker_process_init(**_kwargs: object) -> None:
    # Forked children must never reuse or close sockets inherited from the parent process.
    _reset_worker_engine(dispose=False)


@worker_process_shutdown.connect
def _on_worker_process_shutdown(**_kwargs: object) -> None:
    _reset_worker_engine(dispose=True)


def _acquire_worker_engine(settings: Settings) -> Engine:
    global _worker_engine_key, _worker_engine
    key = (os.getpid(), settings.database_url)
    stale: Engine | None = None
    with _worker_engine_lock:
        if _worker_engine is not None and _worker_engine_key == key:
            return _worker_engine
        if (
            _worker_engine is not None
            and _worker_engine_key is not None
            and _worker_engine_key[0] == key[0]
        ):
            stale = _worker_engine
        engine = build_engine(
            settings, pool_size=WORKER_POOL_SIZE, max_overflow=WORKER_MAX_OVERFLOW
        )
        _worker_engine_key = key
        _worker_engine = engine
    if stale is not None:
        stale.dispose()
    return engine


@contextmanager
def _task_session_factory(settings: Settings) -> Iterator[sessionmaker]:
    if build_engine is not _default_build_engine or settings.database_url.startswith("sqlite"):
        engine = build_engine(settings)
        try:
            yield session_factory(engine, settings)
        finally:
            engine.dispose()
        return
    engine = _acquire_worker_engine(settings)
    yield session_factory(engine, settings)


def _record_recovery_failure(db: Session, run_id: UUID, revision: int) -> bool:
    lock_gate(db)
    run = db.get(WorkflowRun, run_id, populate_existing=True, with_for_update=True)
    if (
        run is None
        or run.revision != revision
        or run.status != RunStatus.RUNNING
        or run.error_code is not None
    ):
        return False
    event = db.scalar(
        select(OutboxEvent)
        .where(OutboxEvent.run_id == run_id, OutboxEvent.revision == revision)
        .with_for_update()
    )
    if event is None:
        return False
    counter = db.get(WorkflowRecoveryCounter, event.id)
    if counter is None:
        counter = WorkflowRecoveryCounter(event_id=event.id, failure_count=1)
        db.add(counter)
    else:
        counter.failure_count += 1
    if counter.failure_count < MAX_WORKFLOW_RECOVERY_FAILURES:
        return True
    run.error_code = "WORKFLOW_RECOVERY_LIMIT"
    emit(db, run, "workflow.recovery_paused", {"code": run.error_code})
    return False


@celery_app.task(
    name="arclight.execute_workflow",
    autoretry_for=(WorkflowExecutionDeferred,),
    # Allow a crashed worker's 60-second Agent lease to expire before giving up a delivery.
    max_retries=MAX_WORKFLOW_RECOVERY_FAILURES,
    retry_kwargs={"countdown": 10},
)
def execute_workflow(run_id: str, revision: int) -> None:
    settings = get_settings()
    identity = UUID(run_id)
    with _task_session_factory(settings) as factory:
        try:
            execute_run(factory, settings, identity, revision)
        except WorkflowRecoveryFailed:
            with factory.begin() as db:
                retry = _record_recovery_failure(db, identity, revision)
            if retry:
                raise


@celery_app.task(name="arclight.execute_generation")
def execute_generation(
    job_id: str, event_id: str, permit_id: str | None = None, permit_epoch: int | None = None
) -> str:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        with factory() as db:
            job = db.get(GenerationJob, UUID(job_id))
            if job is None:
                return "NOT_FOUND"
            connection = connection_for_job(db, job, settings)
            provider = (
                get_media_submission_provider(job.provider, settings, connection=connection)
                if connection
                else get_media_submission_provider(job.provider, settings)
            )
        return consume_dispatch(
            factory,
            UUID(job_id),
            UUID(event_id),
            provider,
            policy=media_lease_policy(settings),
            execution_policy=settings.media_execution_policy,
            gateway_policy=settings.model_gateway_policy,
            permit_id=UUID(permit_id) if permit_id is not None else None,
            permit_epoch=permit_epoch,
            require_permit=True,
        )


def media_lease_policy(settings: Settings) -> LeasePolicy:
    return LeasePolicy(
        settings.media_lease_seconds, settings.media_heartbeat_seconds, settings.media_poll_seconds
    )


@celery_app.task(name="arclight.recover_generation")
def recover_generation(job_id: str) -> str:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        with factory() as db:
            job = db.get(GenerationJob, UUID(job_id))
            if job is None:
                return "NOT_FOUND"
            connection = connection_for_job(db, job, settings)
        query_provider = get_media_query_provider()
        cancel_provider = get_media_cancel_provider()
        if connection is not None:
            from arclight.providers.native_media import NativeMediaProvider

            native = NativeMediaProvider(settings, connection)
            query_provider = native
            cancel_provider = native
        return recover_job(
            factory,
            UUID(job_id),
            query_provider,
            policy=media_lease_policy(settings),
            execution_policy=settings.media_execution_policy,
            cancel_provider=cancel_provider,
        )


@celery_app.task(name="arclight.execute_preview")
def execute_render_preview(run_id: str) -> str:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        return execute_preview(factory, settings, UUID(run_id))


@celery_app.task(name="arclight.execute_render")
def execute_manifest_render(run_id: str) -> str:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        return execute_render(factory, settings, UUID(run_id))


def publish_generation(
    job_id: UUID, event_id: UUID, permit_id: UUID, epoch: int, lane: str
) -> None:
    execute_generation.apply_async(
        args=[str(job_id), str(event_id), str(permit_id), epoch], queue=QUEUES[lane]
    )


@celery_app.task(name="arclight.coordinate_production")
def coordinate_production(event_id: str) -> str:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        result = consume_stage_event(factory, UUID(event_id))
        return result.disposition


def publish_production(event_id: UUID) -> None:
    coordinate_production.apply_async(args=[str(event_id)], queue="scheduler.control")


@celery_app.task(name="arclight.import_generation_candidates")
def import_generation_candidates(attempt_id: str) -> int:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        with factory() as db:
            attempt = db.get(GenerationAttempt, UUID(attempt_id))
            job = db.get(GenerationJob, attempt.job_id) if attempt is not None else None
            if job is None:
                return 0
            connection = connection_for_job(db, job, settings, for_output=True)
        importer = (
            import_attempt if job.task_type == "IMAGE" else generation_artifacts.import_attempt
        )
        provider = (
            get_media_output_provider(job.provider, settings, connection=connection)
            if connection
            else get_media_output_provider(job.provider, settings)
        )
        return importer(factory, settings, UUID(attempt_id), provider)


def pending_workflow_events(db: Session) -> list[OutboxEvent]:
    from arclight.application.producer_interaction import COMMAND, RECEIPT

    stamp = utcnow()
    due = OutboxEvent.published_at.is_(None) | (
        OutboxEvent.published_at < stamp - timedelta(seconds=30)
    )
    command, receipt = aliased(VersionBinding), aliased(VersionBinding)
    producer_pending = (
        select(command.id)
        .where(
            command.resource_type == COMMAND,
            func.replace(command.snapshot_json["run_id"].as_string(), "-", "")
            == func.replace(cast(WorkflowRun.id, String), "-", ""),
            command.snapshot_json["revision"].as_integer() == OutboxEvent.revision,
            ~select(receipt.id)
            .where(
                receipt.resource_type == RECEIPT,
                receipt.project_id == command.project_id,
                receipt.resource_id == command.resource_id,
            )
            .exists(),
        )
        .exists()
    )
    root = aliased(WorkflowRun)
    automatic_specialist = (
        select(AgentRunLimit.run_id)
        .join(root, root.id == AgentRunLimit.root_run_id)
        .where(
            AgentRunLimit.run_id == WorkflowRun.id,
            AgentRunLimit.parent_run_id == root.id,
            root.workflow_type == "producer",
            root.status == RunStatus.RUNNING,
            root.input_json["short_drama"]["script_version_id"].as_string().is_not(None),
        )
        .exists()
    )
    # External waits have their own readiness scan. Live leases keep their current delivery.
    specialist_busy = (
        select(AgentLoop.id)
        .where(
            AgentLoop.run_id == WorkflowRun.id,
            AgentLoop.status.in_(("WAITING_HUMAN", "WAITING_EXTERNAL"))
            | (AgentLoop.lease_token.is_not(None) & (AgentLoop.lease_expires_at > stamp)),
        )
        .exists()
    )
    # 任务可在 Broker 丢失消息后重新投递。Worker 以精确 revision 和状态领用。
    return list(
        db.scalars(
            select(OutboxEvent)
            .join(WorkflowRun, OutboxEvent.run_id == WorkflowRun.id)
            .where(
                (
                    (WorkflowRun.status == RunStatus.QUEUED)
                    | (
                        (WorkflowRun.workflow_type == "continuity_review")
                        & (WorkflowRun.status == RunStatus.RUNNING)
                        & WorkflowRun.pending_review["resource_type"].as_string().is_(None)
                    )
                    | (
                        (WorkflowRun.workflow_type == "producer")
                        & (WorkflowRun.status == RunStatus.RUNNING)
                        & WorkflowRun.input_json["short_drama"]["script_version_id"]
                        .as_string()
                        .is_not(None)
                        & producer_pending
                        & due
                    )
                    | (
                        WorkflowRun.workflow_type.in_(("art_proposal", "storyboard"))
                        & (WorkflowRun.status == RunStatus.RUNNING)
                        & automatic_specialist
                        & ~specialist_busy
                        & due
                    )
                ),
                OutboxEvent.revision == WorkflowRun.revision,
                WorkflowRun.error_code.is_distinct_from("ACCOUNT_BALANCE_INSUFFICIENT"),
                WorkflowRun.error_code.is_distinct_from("WORKFLOW_RECOVERY_LIMIT"),
            )
            .order_by(OutboxEvent.created_at)
            .limit(100)
            .with_for_update(skip_locked=True, of=OutboxEvent)
        )
    )


@celery_app.task(name="arclight.dispatch_outbox")
def dispatch_outbox() -> None:
    settings = get_settings()
    with _task_session_factory(settings) as factory:
        from arclight.application.agent_external_waits import queue_ready_external

        queue_ready_external(factory, settings)
        from arclight.application.continuity_workflow import queue_pending_reviews

        queue_pending_reviews(factory, settings)
        from arclight.application.short_drama_production import advance_pending

        advance_pending(factory, settings)
        with factory.begin() as db:
            for event in pending_workflow_events(db):
                execute_workflow.apply_async(args=[str(event.run_id), event.revision])
                event.published_at = utcnow()
                event.attempt_count += 1
        publish_dispatches(factory, publish_generation, settings.media_execution_policy)
        publish_stage_events(factory, publish_production)
        for attempt_id in [
            *pending_attempts(factory),
            *generation_artifacts.pending_attempts(factory),
        ]:
            import_generation_candidates.apply_async(args=[str(attempt_id)])
        if claim_recovery_scan(factory):
            for job_id in recovery_candidates(factory, media_lease_policy(settings)):
                recover_generation.apply_async(args=[str(job_id)])
        with factory() as db:
            previews = list(
                db.scalars(
                    select(RenderExecution.id)
                    .where(
                        RenderExecution.status == "QUEUED",
                        ~select(RenderJob.id).where(RenderJob.id == RenderExecution.id).exists(),
                    )
                    .order_by(RenderExecution.created_at)
                    .limit(100)
                )
            )
        # QUEUED rows survive broker failure; duplicate deliveries use a database CAS.
        for run_id in previews:
            execute_render_preview.apply_async(args=[str(run_id)])
        for run_id in render_candidates(factory):
            execute_manifest_render.apply_async(args=[str(run_id)])
