from uuid import UUID

from fastapi import APIRouter, Response

from app.api.dependencies import Actor, Database
from app.application.production_state import read_production_state
from app.application.series_episode import SeriesEpisodeEvidence, series_episode
from app.domain.production_state import EpisodeProductionState

router = APIRouter(prefix="/api/v1", tags=["production"])


@router.get("/episodes/{episode_id}/production-state")
def get_production_state(episode_id: UUID, db: Database, actor: Actor) -> EpisodeProductionState:
    return read_production_state(db, episode_id, actor)


@router.get("/episodes/{episode_id}/series-evidence")
def get_series_evidence(
    episode_id: UUID, db: Database, actor: Actor, response: Response
) -> SeriesEpisodeEvidence:
    response.headers["Cache-Control"] = "no-store"
    return series_episode(db, episode_id, actor)
