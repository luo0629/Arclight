"""Public start contract for the existing durable art proposal operation."""

from uuid import UUID

from app.domain.agent_tools import AgentToolContract
from app.domain.art_concepts import CONCEPT_WORKFLOW_VERSION, ArtConceptPlan
from app.domain.art_direction import ArtDirectionTask

ART_WORKFLOW_VERSION = "art-proposal/1.0"
ART_WORKFLOW_VERSIONS = frozenset({ART_WORKFLOW_VERSION, CONCEPT_WORKFLOW_VERSION})


class ArtRunCreate(AgentToolContract):
    script_version_id: UUID
    task: ArtDirectionTask
    concept_plan: ArtConceptPlan | None = None
