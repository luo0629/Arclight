"""Exact, opt-in shot binding and durable Reviewer work identities."""

from uuid import UUID

from app.domain.continuity_reviews import ReviewRerun, ReviewTarget
from app.domain.generation_requests import MediaInput, ShotReviewBinding

REVIEW_WORKFLOW_VERSION = "continuity-review/1"
REVIEW_WORK_RESOURCE = "CONTINUITY_WORK"
REVIEW_BLOCK_RESOURCE = "CONTINUITY_BLOCK"


class CandidateReviewCreate(ShotReviewBinding):
    pass


class CandidateReviewWork(MediaInput):
    run_id: UUID
    candidate_id: UUID
    revision_id: UUID | None = None
    target: ReviewTarget
    rerun: ReviewRerun | None = None
