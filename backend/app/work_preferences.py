"""Work Preference Analysis endpoint (Phase C2).

Provides a transparent, deterministic interpretation of the eight direct
WORK_PREF responses from the authenticated user's latest completed assessment.

IMPORTANT:
- Directly stated work preferences always take precedence over personality-based
  assumptions. Personality classifications (MBTI) are NOT read or used here.
- Does NOT expose private scoring metadata (target_pole, reverse_scored, weight).
- Never silently substitutes a neutral value (3) for a missing response.
- Does NOT perform scheduling or modify task priorities.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.assessment import _fetch_responses, _supabase_request
from app.auth import AuthUser, get_current_user

router = APIRouter(prefix="/api/work-preferences", tags=["work-preferences"])

EXPECTED_WORK_PREF_COUNT = 8

PROVISIONAL_INTERPRETATION_DISCLAIMER = (
    "These descriptions reflect your directly stated responses on a five-point "
    "scale from your latest completed assessment. They are provisional and not "
    "scientifically validated behavioral measurements. A lower score does not "
    "prove you dislike an activity. Direct work preferences always take "
    "precedence over personality-based scheduling assumptions."
)

WORK_PREF_CATEGORIES: dict[str, str] = {
    "wp_01": "Focus Timing",
    "wp_02": "Focus Block Length",
    "wp_03": "Task Batching",
    "wp_04": "Schedule Buffer",
    "wp_05": "Meeting Clustering",
    "wp_06": "Solo vs. Collaboration",
    "wp_07": "Break Cadence",
    "wp_08": "Priority Timing",
}

RESPONSE_INTERPRETATIONS: dict[int, tuple[str, Literal["lower", "neutral", "higher"]]] = {
    1: ("Strongly lower preference", "lower"),
    2: ("Lower preference", "lower"),
    3: ("Neutral / no clear preference", "neutral"),
    4: ("Higher preference", "higher"),
    5: ("Strongly higher preference", "higher"),
}


class WorkPreferenceItem(BaseModel):
    question_key: str
    category: str
    question: str
    display_order: int
    response: int | None = Field(default=None, ge=1, le=5)
    interpretation: str
    preference_band: Literal["lower", "neutral", "higher", "missing"]
    overrides_personality_heuristics: bool = True


class WorkPreferenceSummary(BaseModel):
    higher_count: int = 0
    neutral_count: int = 0
    lower_count: int = 0
    missing_count: int = 0
    higher_categories: list[str] = []
    neutral_categories: list[str] = []
    lower_categories: list[str] = []
    overview: str


class WorkPreferenceAnalysisResponse(BaseModel):
    available: bool
    assessment_attempt_id: UUID | None = None
    assessment_version: str | None = None
    assessment_type: Literal["standard", "extended"] | None = None
    completed_at: datetime | None = None
    is_complete: bool = False
    answered_count: int = 0
    expected_count: int = EXPECTED_WORK_PREF_COUNT
    missing_question_keys: list[str] = []
    overrides_personality_heuristics: bool = True
    disclaimer: str = PROVISIONAL_INTERPRETATION_DISCLAIMER
    summary: WorkPreferenceSummary | None = None
    preferences: list[WorkPreferenceItem] = []


def interpret_response(value: int | None) -> tuple[str, Literal["lower", "neutral", "higher", "missing"]]:
    """Deterministic mapping of 1-5 Likert values to transparent labels."""
    if value is None:
        return ("Not answered", "missing")
    if isinstance(value, bool) or not isinstance(value, int) or value not in RESPONSE_INTERPRETATIONS:
        raise ValueError(f"Invalid work-preference response value: {value!r}")
    return RESPONSE_INTERPRETATIONS[value]


def build_work_preference_analysis(
    *,
    attempt_id: UUID,
    assessment_version: str,
    assessment_type: Literal["standard", "extended"],
    completed_at: datetime,
    questions: list[dict],
    responses: list[dict],
) -> WorkPreferenceAnalysisResponse:
    """Build deterministic WorkPreferenceAnalysisResponse from public questions and responses."""
    wp_questions = sorted(
        (q for q in questions if q.get("domain") == "WORK_PREF"),
        key=lambda q: int(q.get("display_order", 0)),
    )

    resp_by_key: dict[str, int] = {}
    for row in responses:
        qkey = row.get("question_key")
        val = row.get("value")
        if isinstance(qkey, str) and isinstance(val, int) and not isinstance(val, bool) and 1 <= val <= 5:
            resp_by_key[qkey] = val

    items: list[WorkPreferenceItem] = []
    missing_keys: list[str] = []
    higher_cats: list[str] = []
    neutral_cats: list[str] = []
    lower_cats: list[str] = []

    for q in wp_questions:
        qkey = str(q["question_key"])
        category = WORK_PREF_CATEGORIES.get(qkey, qkey)
        prompt = str(q["prompt_text"])
        display_order = int(q["display_order"])
        value = resp_by_key.get(qkey)

        label, band = interpret_response(value)
        if band == "missing":
            missing_keys.append(qkey)
        elif band == "higher":
            higher_cats.append(category)
        elif band == "neutral":
            neutral_cats.append(category)
        else:
            lower_cats.append(category)

        items.append(
            WorkPreferenceItem(
                question_key=qkey,
                category=category,
                question=prompt,
                display_order=display_order,
                response=value,
                interpretation=label,
                preference_band=band,
                overrides_personality_heuristics=True,
            )
        )

    answered_count = len(items) - len(missing_keys)
    expected_count = len(items) if items else EXPECTED_WORK_PREF_COUNT
    is_complete = len(items) == EXPECTED_WORK_PREF_COUNT and len(missing_keys) == 0

    parts: list[str] = []
    if higher_cats:
        parts.append(
            f"Higher stated preference (4–5) for {', '.join(higher_cats)} ({len(higher_cats)})"
        )
    if neutral_cats:
        parts.append(
            f"Neutral / no clear preference (3) for {', '.join(neutral_cats)} ({len(neutral_cats)})"
        )
    if lower_cats:
        parts.append(
            f"Lower stated preference (1–2) for {', '.join(lower_cats)} ({len(lower_cats)})"
        )
    if missing_keys:
        parts.append(
            f"{len(missing_keys)} unanswered item(s) excluded from neutral defaults"
        )
    overview = "; ".join(parts) + "." if parts else "No work-preference responses are available."

    return WorkPreferenceAnalysisResponse(
        available=True,
        assessment_attempt_id=attempt_id,
        assessment_version=assessment_version,
        assessment_type=assessment_type,
        completed_at=completed_at,
        is_complete=is_complete,
        answered_count=answered_count,
        expected_count=expected_count,
        missing_question_keys=missing_keys,
        overrides_personality_heuristics=True,
        summary=WorkPreferenceSummary(
            higher_count=len(higher_cats),
            neutral_count=len(neutral_cats),
            lower_count=len(lower_cats),
            missing_count=len(missing_keys),
            higher_categories=higher_cats,
            neutral_categories=neutral_cats,
            lower_categories=lower_cats,
            overview=overview,
        ),
        preferences=items,
    )


@router.get("", response_model=WorkPreferenceAnalysisResponse)
async def get_work_preferences(
    current_user: AuthUser = Depends(get_current_user),
) -> WorkPreferenceAnalysisResponse:
    """Return Work Preference Analysis for the authenticated user's latest completed assessment."""
    attempt_resp = await _supabase_request(
        "GET",
        "assessment_attempts",
        access_token=current_user.access_token,
        params={
            "select": "id,bank_version_id,version,status,completed_at,started_at",
            "status": "eq.completed",
            "order": "completed_at.desc,started_at.desc",
            "limit": "1",
        },
    )
    attempts = attempt_resp.json()
    if not attempts:
        return WorkPreferenceAnalysisResponse(available=False)

    latest = attempts[0]
    attempt_id = UUID(latest["id"])
    bank_version_id = UUID(latest["bank_version_id"])
    assessment_type: Literal["standard", "extended"] = latest["version"]
    completed_at_raw = latest.get("completed_at")
    if not completed_at_raw:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Completed assessment is missing completion timestamp",
        )
    completed_at = datetime.fromisoformat(str(completed_at_raw).replace("Z", "+00:00"))

    bank_resp = await _supabase_request(
        "GET",
        "assessment_bank_versions",
        access_token=current_user.access_token,
        params={
            "select": "version_key",
            "id": f"eq.{bank_version_id}",
            "limit": "1",
        },
    )
    bank_rows = bank_resp.json()
    assessment_version = str(bank_rows[0]["version_key"]) if bank_rows else "unknown"

    # Public columns only — never queries or exposes private scoring metadata.
    questions_resp = await _supabase_request(
        "GET",
        "assessment_questions",
        access_token=current_user.access_token,
        params={
            "select": "id,question_key,domain,display_order,prompt_text",
            "bank_version_id": f"eq.{bank_version_id}",
            "domain": "eq.WORK_PREF",
            "order": "display_order.asc",
        },
    )
    questions = questions_resp.json()

    responses = await _fetch_responses(current_user.access_token, attempt_id)
    response_dicts = [r.model_dump() for r in responses]

    return build_work_preference_analysis(
        attempt_id=attempt_id,
        assessment_version=assessment_version,
        assessment_type=assessment_type,
        completed_at=completed_at,
        questions=questions,
        responses=response_dicts,
    )
