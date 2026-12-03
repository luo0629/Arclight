from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Request

from app.agents.script_rewrite import RewriteRequest
from app.api.dependencies import Actor, Database
from app.api.schemas import AcceptedRun
from app.application.script_rewrite import start_rewrite
from app.domain.screenwriter_revision import ScreenwriterRevisionOptions
from app.domain.script_drafts import ScriptWritingPurpose
from app.domain.script_narrative import NarrativeRequest

router = APIRouter(prefix="/api/v1/episodes/{episode_id}", tags=["script rewrite"])


class RewriteRunCreate(RewriteRequest, ScreenwriterRevisionOptions):
    purpose: ScriptWritingPurpose = "REVIEW_WORKFLOW"
    narrative: NarrativeRequest | None = None


@router.post("/script-rewrite-runs", status_code=202)
def create_rewrite(
    episode_id: UUID,
    payload: RewriteRunCreate,
    request: Request,
    db: Database,
    actor: Actor,
    key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=128)],
) -> AcceptedRun:
    run = start_rewrite(
        db,
        episode_id,
        actor,
        RewriteRequest.model_validate(
            payload.model_dump(include={"base_version_id", "target", "instructions"})
        ),
        key,
        request.state.request_id,
        request.app.state.settings,
        purpose=payload.purpose,
        professional=payload.professional,
        revision_rounds=payload.revision_rounds,
        narrative=payload.narrative,
    )
    return AcceptedRun(
        run_id=run.id,
        status=run.status,
        status_url=f"/api/v1/runs/{run.id}",
        events_url=f"/api/v1/runs/{run.id}/events",
    )
