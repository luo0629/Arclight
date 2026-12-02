from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Event
from uuid import UUID

from sqlalchemy import select
from test_concurrency import require_postgres
from test_producer_research import (
    observed,
    prepare_producer,
    producer_call,
    quoted_gateway_call,
)
from test_production_state import finish_text, read

from arclight.application import producer_research
from arclight.application.commands import require_project
from arclight.application.gateway_accounting import latest_receipt, reconcile
from arclight.domain.model_gateway import GatewayUsage
from arclight.persistence.model_gateway import GatewayCall, GatewayReceipt
from arclight.persistence.models import AssetVersion


def test_postgres_observation_cannot_mix_state_policy_and_bill_across_a_commit(
    client, episode, settings, monkeypatch
):
    require_postgres(settings)
    completed = finish_text(client, episode, settings)
    project_id = UUID(episode["project_id"])
    episode_id = UUID(episode["id"])
    script_id = UUID(read(client, episode)["script_version_id"])
    with client.app.state.session_factory() as db:
        text_calls = list(
            db.scalars(select(GatewayCall).where(GatewayCall.project_id == project_id))
        )
        assert text_calls
        free_call_ids = {call.id for call in text_calls}
        free_receipt_ids = {}
        for call in text_calls:
            assert call.workflow_id == UUID(completed["id"])
            assert call.episode_id == episode_id and call.generation_attempt_id is None
            assert call.route_json["provider"] == "mock"
            receipt = latest_receipt(db, call.id)
            assert receipt is not None and receipt.status == "SUCCEEDED"
            assert receipt.actual_cost == Decimal("0")
            free_receipt_ids[call.id] = receipt.id
    call_id = quoted_gateway_call(client, episode)
    registry, run_id, actor = prepare_producer(client, episode, settings)
    with client.app.state.session_factory() as db:
        quoted = db.get(GatewayCall, call_id)
        assert quoted.id not in free_call_ids
        quoted_receipt = latest_receipt(db, call_id)
        assert quoted_receipt is not None and quoted_receipt.actual_cost is None
        original_receipt_id = quoted_receipt.id
        call_ids = set(
            db.scalars(select(GatewayCall.id).where(GatewayCall.project_id == project_id))
        )
        assert call_ids == free_call_ids | {call_id}
    before = observed(client, registry, producer_call(run_id, key="before"))
    attempted, committed = Event(), Event()
    original = producer_research.read_production_state
    pending = []

    def write():
        with client.app.state.session_factory.begin() as db:
            # Preserve the domain's project-before-policy/version/receipt lock order.
            attempted.set()
            require_project(db, project_id, actor, write=True, owner=True)
            db.get(AssetVersion, script_id).stale = True
            reconcile(
                db,
                db.get(GatewayCall, call_id),
                actor,
                "SUCCEEDED",
                GatewayUsage(actual_cost=Decimal("0.3")),
                "private-concurrent-invoice",
            )
        committed.set()

    with ThreadPoolExecutor(max_workers=1) as pool:

        def during_read(db, *args, **kwargs):
            if not pending:
                pending.append(pool.submit(write))
                assert attempted.wait(10)
                assert not committed.wait(0.3)
            return original(db, *args, **kwargs)

        monkeypatch.setattr(producer_research, "read_production_state", during_read)
        during = observed(client, registry, producer_call(run_id, key="during"))
        pending[0].result(timeout=10)
    monkeypatch.setattr(producer_research, "read_production_state", original)
    after = observed(client, registry, producer_call(run_id, key="after"))

    assert during["evidence_sha256"] == before["evidence_sha256"]
    assert "STALE_INPUT" not in during["production"]["issues"]
    assert "project_limit" not in during["budget"]
    assert after["evidence_sha256"] != before["evidence_sha256"]
    assert "STALE_INPUT" in after["production"]["issues"]
    assert "policy_revision" not in after["budget"]
    with client.app.state.session_factory() as db:
        assert (
            set(db.scalars(select(GatewayCall.id).where(GatewayCall.project_id == project_id)))
            == call_ids
        )
        assert db.get(GatewayReceipt, original_receipt_id).actual_cost is None
        assert latest_receipt(db, call_id).actual_cost == Decimal("0.3")
        assert {
            identity: latest_receipt(db, identity).id for identity in free_call_ids
        } == free_receipt_ids
        assert all(
            latest_receipt(db, identity).actual_cost == Decimal("0") for identity in free_call_ids
        )
    assert "private-concurrent-invoice" not in str(after)
