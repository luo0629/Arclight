"""Pause admission and accept exact rendered works, never task-count completion."""

from uuid import UUID, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from arclight.application.agent_limits import validate_agent_execution
from arclight.application.agent_runtime_state import scope_for_run
from arclight.application.commands import emit
from arclight.application.human_reviews import require_review_actor
from arclight.application.model_gateway import lock_gate
from arclight.application.producer_interaction import pending_commands, require_producer
from arclight.application.producer_series import has_series_scope, read_scope
from arclight.application.production_versions import bind, find_binding
from arclight.core.errors import DomainError
from arclight.domain.agent_state import transition_agent_step
from arclight.domain.producer_series import SeriesCompletion, SeriesControl
from arclight.domain.versions import digest
from arclight.persistence.agent_limits import AgentRunLimit
from arclight.persistence.agent_loops import AgentLoop
from arclight.persistence.base import utcnow
from arclight.persistence.models import OutboxEvent, WorkflowRun
from arclight.persistence.versions import VersionBinding

CONTROL_KIND = "PRODUCER_SERIES_CONTROL"
COMPLETION_KIND = "PRODUCER_SERIES_COMPLETION"


def paused(db: Session, run: WorkflowRun) -> bool:
    if not has_series_scope(run):
        return False
    # Revision, rather than timestamps, orders commands even with an injected clock.
    rows = db.scalars(
        select(VersionBinding).where(
            VersionBinding.resource_type == CONTROL_KIND,
            VersionBinding.snapshot_json["run_id"].as_string() == str(run.id),
        )
    )
    latest = max(rows, key=lambda item: item.snapshot_json["revision"], default=None)
    return bool(latest and latest.snapshot_json["payload"]["action"] == "PAUSE")


def control_series(
    db: Session, run_id: UUID, actor: str, payload: SeriesControl, key: str
) -> WorkflowRun:
    lock_gate(db)
    run, episode = require_producer(db, run_id, actor, active=False)
    read_scope(db, run)
    value = payload.model_dump(mode="json")
    identity = uuid5(run.id, "series-control:" + key)
    previous = find_binding(db, episode.project_id, CONTROL_KIND, identity)
    if previous:
        if (
            previous.snapshot_json["payload"] != value
            or previous.snapshot_json["actor_id"] != actor
        ):
            raise DomainError("IDEMPOTENCY_CONFLICT", "暂停恢复键不能更换参数", 409)
        return run
    if run.status != "RUNNING" or run.revision != payload.expected_revision:
        raise DomainError("REVISION_CONFLICT", "多集运行已结束或修订变化", 409)
    if pending_commands(db, run, episode.project_id):
        raise DomainError("PRODUCER_COMMAND_PENDING", "请先完成或恢复原生产命令", 409)
    from arclight.application.model_gateway import utc

    loops = db.scalars(
        select(AgentLoop)
        .join(AgentRunLimit, AgentRunLimit.run_id == AgentLoop.run_id)
        .where(
            AgentRunLimit.root_run_id == run.id,
        )
    )
    if any(
        loop.lease_token is not None
        and loop.lease_expires_at is not None
        and utc(loop.lease_expires_at) > utcnow()
        for loop in loops
    ):
        raise DomainError("AGENT_LOOP_BUSY", "请等待正在执行的原子动作返回后暂停", 409)
    if paused(db, run) == (payload.action == "PAUSE"):
        raise DomainError("PRODUCER_SERIES_CONTROL", "当前状态不接受此暂停恢复动作", 409)
    with db.begin_nested():
        run.revision += 1
        bind(
            db,
            episode.project_id,
            CONTROL_KIND,
            identity,
            {"run_id": str(run.id), "actor_id": actor, "revision": run.revision, "payload": value},
        )
        if payload.action == "RESUME":
            # A failed admission cannot leave a resume receipt, even if its caller catches it.
            validate_agent_execution(db, run.id, "producer")
            # Republish interrupted children whose broker deliveries may have expired during pause.
            waiting = (
                select(AgentLoop.id)
                .where(
                    AgentLoop.run_id == WorkflowRun.id,
                    AgentLoop.status.in_(
                        ("WAITING_HUMAN", "WAITING_EXTERNAL", "RECOVERY_REQUIRED")
                    ),
                )
                .exists()
            )
            interrupted = db.execute(
                select(WorkflowRun, OutboxEvent)
                .join(AgentRunLimit, AgentRunLimit.run_id == WorkflowRun.id)
                .join(OutboxEvent, OutboxEvent.run_id == WorkflowRun.id)
                .where(
                    AgentRunLimit.root_run_id == run.id,
                    WorkflowRun.id != run.id,
                    WorkflowRun.status == "RUNNING",
                    WorkflowRun.error_code.is_(None),
                    WorkflowRun.pending_review["resource_type"].as_string().is_(None),
                    OutboxEvent.revision == WorkflowRun.revision,
                    ~waiting,
                )
            )
            for child, delivery in interrupted:
                child.status = "QUEUED"
                delivery.published_at = None
        emit(
            db,
            run,
            "producer.series.paused" if payload.action == "PAUSE" else "producer.series.resumed",
            {"reason": payload.reason},
        )
    return run


def completion_evidence(db: Session, scope: dict, actor: str, payload: SeriesCompletion) -> dict:
    from arclight.application.render_deliveries import read_delivery, read_delivery_report

    expected = {UUID(item["episode_id"]) for item in scope["episodes"]}
    ids = [item.episode_id for item in payload.deliveries]
    if set(ids) != expected or len(ids) != len(set(ids)):
        raise DomainError("PRODUCER_DELIVERY_SCOPE", "成片清单须精确覆盖本次全部剧集", 409)
    if payload.scope == "SERIES" and {item["episode_no"] for item in scope["episodes"]} != set(
        range(1, scope["target_episode_count"] + 1)
    ):
        raise DomainError(
            "PRODUCER_DELIVERY_SCOPE", "部分集只能确认批次成果，不能宣称整剧完成", 409
        )
    deliveries = []
    for item in payload.deliveries:
        delivery = read_delivery(db, item.episode_id, item.artifact_id, actor)
        machine = (
            read_delivery_report(db, item.episode_id, item.artifact_id, actor)
            if delivery.is_delivery and not delivery.stale
            else None
        )
        if machine is None or not machine.acceptance.is_delivery:
            raise DomainError(
                "PRODUCER_FORMAL_DELIVERY_REQUIRED",
                "需要当前有效的正式成片和机器报告，预览或旧稿不算完成",
                409,
            )
        deliveries.append(
            {
                "episode_id": str(item.episode_id),
                "artifact_id": str(delivery.id),
                "asset_version_id": str(delivery.asset_version_id),
                "sha256": delivery.sha256,
                "manifest_id": str(delivery.manifest_id),
                "manifest_sha256": delivery.manifest_sha256,
                "report_id": str(machine.report_id),
                "report_sha256": machine.report_sha256,
            }
        )
    return {
        "deliveries": deliveries,
        "whole_series_complete": payload.scope == "SERIES",
        "phase": "SERIES_COMPLETED" if payload.scope == "SERIES" else "BATCH_COMPLETED",
    }


def complete_series(
    db: Session, run_id: UUID, actor: str, payload: SeriesCompletion
) -> WorkflowRun:
    lock_gate(db)
    run, episode = require_producer(db, run_id, actor, active=False)
    scope = read_scope(db, run)
    require_review_actor(db, episode.project_id, actor, owner=True)
    previous = find_binding(db, episode.project_id, COMPLETION_KIND, run.id)
    if previous:
        if previous.snapshot_json["payload"] != payload.model_dump(mode="json"):
            raise DomainError("IDEMPOTENCY_CONFLICT", "完成清单不可覆盖，返修须另存", 409)
        return run
    if run.revision != payload.expected_revision or run.status != "RUNNING":
        raise DomainError("REVISION_CONFLICT", "多集运行已结束或修订变化", 409)
    if paused(db, run) or pending_commands(db, run, episode.project_id):
        raise DomainError("PRODUCER_COMMAND_PENDING", "请先恢复并完成原生产命令", 409)
    validate_agent_execution(db, run.id, "producer")
    children = db.scalars(
        select(WorkflowRun)
        .join(AgentRunLimit, AgentRunLimit.run_id == WorkflowRun.id)
        .where(
            AgentRunLimit.root_run_id == run.id,
            WorkflowRun.id != run.id,
        )
    )
    if any(
        child.status not in {"SUCCEEDED", "FAILED", "REJECTED", "CANCELLED"}
        for child in children
    ):
        raise DomainError("PRODUCER_PREREQUISITE_PENDING", "活动子任务尚未闭环", 409)
    evidence = completion_evidence(db, scope, actor, payload)
    bind(
        db,
        episode.project_id,
        COMPLETION_KIND,
        run.id,
        {
            "run_id": str(run.id),
            "actor_id": actor,
            "scope_sha256": digest(scope),
            "payload": payload.model_dump(mode="json"),
            **evidence,
        },
    )
    assert run.agent_state_json is not None
    run.agent_state_json = transition_agent_step(
        run.agent_state_json,
        scope_for_run(run, episode.project_id),
        expected_revision=run.agent_state_json["revision"],
        step_id="producer",
        target="SUCCEEDED",
    ).model_dump(mode="json")
    run.status, run.revision = "SUCCEEDED", run.revision + 1
    emit(
        db,
        run,
        "producer.series.completed",
        {"scope": payload.scope, "episode_count": len(payload.deliveries)},
    )
    return run


def public_series_progress(db: Session, run: WorkflowRun, actor: str) -> dict | None:
    if not has_series_scope(run):
        return None
    scope = read_scope(db, run)
    row = find_binding(db, UUID(scope["project_id"]), COMPLETION_KIND, run.id)
    completion, error = None, None
    if row:
        completion = row.snapshot_json
        try:
            current = completion_evidence(
                db, scope, actor, SeriesCompletion.model_validate(completion["payload"])
            )
            if any(current[key] != completion[key] for key in current):
                raise DomainError("PRODUCER_DELIVERY_SCOPE", "完成后的来源已有变化", 409)
        except DomainError as exc:
            error = exc.code
    return {
        "scope": scope,
        "scope_sha256": digest(scope),
        "paused": paused(db, run),
        "completion": completion,
        "completion_current": bool(completion and not error),
        "whole_series_complete": bool(
            completion and completion["whole_series_complete"] and not error
        ),
        "completion_blocking_code": error,
    }
