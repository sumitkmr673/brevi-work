from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

AssessmentVersion = Literal["standard", "extended"]
AssessmentAttemptStatus = Literal["in_progress", "completed", "abandoned"]
AssessmentDomain = Literal["EI", "SN", "TF", "JP", "WORK_PREF"]


class AssessmentQuestionPublic(BaseModel):
    """Strictly public question contract — never exposes scoring metadata."""

    id: UUID
    bank_version_id: UUID
    question_key: str
    domain: AssessmentDomain
    in_standard: bool
    in_extended: bool
    display_order: int
    prompt_text: str
    wording_version: int
    scoring_version: int


class AssessmentBankSummary(BaseModel):
    id: UUID
    version_key: str
    status: str
    is_active: bool
    standard_count: int
    extended_count: int
    published_at: datetime | None = None


class AssessmentAttemptSummary(BaseModel):
    id: UUID
    bank_version_id: UUID
    version: AssessmentVersion
    status: AssessmentAttemptStatus
    source_attempt_id: UUID | None = None
    last_question_key: str | None = None
    started_at: datetime
    completed_at: datetime | None = None
    abandoned_at: datetime | None = None
    updated_at: datetime


class AssessmentResponseItem(BaseModel):
    id: UUID
    attempt_id: UUID
    bank_version_id: UUID
    question_id: UUID
    question_key: str
    value: int = Field(..., ge=1, le=5)
    carried_from_attempt_id: UUID | None = None
    answered_at: datetime
    updated_at: datetime


class AssessmentStatusResponse(BaseModel):
    status: Literal[
        "not_started",
        "in_progress",
        "completed_standard",
        "completed_extended",
    ]
    active_bank: AssessmentBankSummary | None = None
    in_progress_attempt: AssessmentAttemptSummary | None = None
    answered_count: int = 0
    total_questions: int = 0
    latest_completed_standard: AssessmentAttemptSummary | None = None
    latest_completed_extended: AssessmentAttemptSummary | None = None
    history: list[AssessmentAttemptSummary] = []


class AssessmentAttemptDetailResponse(BaseModel):
    attempt: AssessmentAttemptSummary
    questions: list[AssessmentQuestionPublic]
    responses: list[AssessmentResponseItem]
    answered_count: int
    total_questions: int


class StartAttemptRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: AssessmentVersion
    replace_attempt_id: UUID | None = None


class ReplaceAttemptRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    replace_attempt_id: UUID | None = None


class SaveResponseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    question_key: str = Field(..., min_length=1, max_length=64)
    bank_version_id: UUID
    value: int = Field(..., ge=1, le=5)
    last_question_key: str | None = Field(default=None, max_length=64)


class UpdateLastQuestionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    last_question_key: str = Field(..., min_length=1, max_length=64)


class CompleteAttemptResponse(BaseModel):
    completed: bool
    attempt_id: UUID
    version: AssessmentVersion
    status: AssessmentAttemptStatus
    completed_at: datetime | None = None
    answered_count: int
    total_questions: int
    missing_question_keys: list[str] = []


class DichotomyScoreResponse(BaseModel):
    domain: Literal["EI", "SN", "TF", "JP"]
    first_pole: str
    second_pole: str
    raw_sum: int
    item_count: int
    normalized_score: float
    leaning: str | None = None
    is_near_tie: bool
    near_tie_threshold: float


class WorkPreferenceResponse(BaseModel):
    question_key: str
    label: str
    value: int = Field(..., ge=1, le=5)
    strength: Literal["low", "neutral", "high"]
    overrides_personality_heuristics: bool = True


class AssessmentResultResponse(BaseModel):
    attempt: AssessmentAttemptSummary
    provisional_code: str
    has_unresolved_dimensions: bool
    near_tie_threshold: float
    is_provisional: bool = True
    is_validated: bool = False
    disclaimer: str
    dichotomies: list[DichotomyScoreResponse]
    work_preferences: list[WorkPreferenceResponse]
