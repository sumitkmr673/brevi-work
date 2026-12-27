import os
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.assessment_schemas import (
    AssessmentAttemptDetailResponse,
    AssessmentAttemptSummary,
    AssessmentBankSummary,
    AssessmentQuestionPublic,
    AssessmentResponseItem,
    AssessmentResultResponse,
    AssessmentStatusResponse,
    AssessmentVersion,
    CompleteAttemptResponse,
    DichotomyScoreResponse,
    ReplaceAttemptRequest,
    SaveResponseRequest,
    StartAttemptRequest,
    UpdateLastQuestionRequest,
    WorkPreferenceResponse,
)
from app.assessment_scoring import score_completed_responses
from app.auth import AuthUser, get_current_user, get_supabase_url

router = APIRouter(prefix="/api/assessment", tags=["assessment"])

HTTP_TIMEOUT = httpx.Timeout(10.0)
PUBLIC_QUESTION_SELECT = (
    "id,bank_version_id,question_key,domain,in_standard,in_extended,"
    "display_order,prompt_text,wording_version,scoring_version"
)


def _get_publishable_key() -> str:
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_PUBLISHABLE_KEY is not configured on the server",
        )
    return key


def _build_headers(access_token: str, *, prefer: str | None = None) -> dict[str, str]:
    headers = {
        "apikey": _get_publishable_key(),
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _rest_url(path: str) -> str:
    return f"{get_supabase_url()}/rest/v1/{path}"


def _extract_postgrest_error(response: httpx.Response) -> tuple[str, str]:
    code = ""
    message = "Assessment database request failed"
    try:
        payload = response.json()
        if isinstance(payload, dict):
            code = str(payload.get("code") or "")
            raw_msg = payload.get("message")
            if isinstance(raw_msg, str) and raw_msg.strip():
                message = raw_msg.strip()
    except ValueError:
        pass
    return code, message


def _map_postgrest_error(response: httpx.Response) -> HTTPException:
    code, message = _extract_postgrest_error(response)

    if code == "P0002":
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=message)
    if code in ("P0009", "P0010", "P0011", "P0012", "23505"):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=message)
    if code in ("23514", "22P02", "23503", "P0001"):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)
    if code == "42501":
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=message)
    if response.status_code == 401:
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication rejected by database service",
        )
    if response.status_code == 403:
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=message)
    if response.status_code == 404:
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=message)
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=message)


async def _supabase_request(
    method: str,
    path: str,
    *,
    access_token: str,
    params: dict[str, str] | None = None,
    json_body: dict | list | None = None,
    prefer: str | None = None,
) -> httpx.Response:
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
            response = await client.request(
                method,
                _rest_url(path),
                headers=_build_headers(access_token, prefer=prefer),
                params=params,
                json=json_body,
            )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach assessment storage service",
        )

    if response.status_code >= 400:
        raise _map_postgrest_error(response)

    return response


async def _fetch_active_bank(access_token: str) -> AssessmentBankSummary | None:
    response = await _supabase_request(
        "GET",
        "assessment_bank_versions",
        access_token=access_token,
        params={
            "select": "id,version_key,status,is_active,standard_count,extended_count,published_at",
            "is_active": "eq.true",
            "status": "eq.published",
            "limit": "1",
        },
    )
    rows = response.json()
    return AssessmentBankSummary.model_validate(rows[0]) if rows else None


async def _fetch_questions(
    access_token: str,
    *,
    bank_version_id: UUID,
    version: AssessmentVersion,
) -> list[AssessmentQuestionPublic]:
    params: dict[str, str] = {
        "select": PUBLIC_QUESTION_SELECT,
        "bank_version_id": f"eq.{bank_version_id}",
        "order": "display_order.asc",
    }
    if version == "standard":
        params["in_standard"] = "eq.true"
    else:
        params["in_extended"] = "eq.true"

    response = await _supabase_request(
        "GET",
        "assessment_questions",
        access_token=access_token,
        params=params,
    )
    return [AssessmentQuestionPublic.model_validate(row) for row in response.json()]


async def _fetch_attempt(
    access_token: str,
    attempt_id: UUID,
) -> AssessmentAttemptSummary:
    response = await _supabase_request(
        "GET",
        "assessment_attempts",
        access_token=access_token,
        params={"select": "*", "id": f"eq.{attempt_id}", "limit": "1"},
    )
    rows = response.json()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment attempt not found",
        )
    return AssessmentAttemptSummary.model_validate(rows[0])


async def _fetch_responses(
    access_token: str,
    attempt_id: UUID,
) -> list[AssessmentResponseItem]:
    response = await _supabase_request(
        "GET",
        "assessment_responses",
        access_token=access_token,
        params={"select": "*", "attempt_id": f"eq.{attempt_id}"},
    )
    return [AssessmentResponseItem.model_validate(row) for row in response.json()]


@router.get("/status", response_model=AssessmentStatusResponse)
async def get_assessment_status(
    current_user: AuthUser = Depends(get_current_user),
) -> AssessmentStatusResponse:
    active_bank = await _fetch_active_bank(current_user.access_token)
    attempts_resp = await _supabase_request(
        "GET",
        "assessment_attempts",
        access_token=current_user.access_token,
        params={"select": "*", "order": "started_at.desc"},
    )
    history = [AssessmentAttemptSummary.model_validate(row) for row in attempts_resp.json()]

    in_progress = next((a for a in history if a.status == "in_progress"), None)
    latest_std = next(
        (a for a in history if a.status == "completed" and a.version == "standard"),
        None,
    )
    latest_ext = next(
        (a for a in history if a.status == "completed" and a.version == "extended"),
        None,
    )

    answered_count = 0
    total_questions = 0
    if in_progress is not None:
        responses = await _fetch_responses(current_user.access_token, in_progress.id)
        answered_count = len(responses)
        total_questions = 40 if in_progress.version == "standard" else 80
        overall_status = "in_progress"
    elif latest_ext is not None:
        overall_status = "completed_extended"
    elif latest_std is not None:
        overall_status = "completed_standard"
    else:
        overall_status = "not_started"

    return AssessmentStatusResponse(
        status=overall_status,  # type: ignore[arg-type]
        active_bank=active_bank,
        in_progress_attempt=in_progress,
        answered_count=answered_count,
        total_questions=total_questions,
        latest_completed_standard=latest_std,
        latest_completed_extended=latest_ext,
        history=history,
    )


@router.get("/questions", response_model=list[AssessmentQuestionPublic])
async def get_questions(
    version: AssessmentVersion = Query(default="standard"),
    bank_version_id: UUID | None = Query(default=None),
    current_user: AuthUser = Depends(get_current_user),
) -> list[AssessmentQuestionPublic]:
    target_bank_id = bank_version_id
    if target_bank_id is None:
        active_bank = await _fetch_active_bank(current_user.access_token)
        if active_bank is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No active published assessment bank available",
            )
        target_bank_id = active_bank.id

    return await _fetch_questions(
        current_user.access_token,
        bank_version_id=target_bank_id,
        version=version,
    )


@router.get("/history", response_model=list[AssessmentAttemptSummary])
async def get_history(
    current_user: AuthUser = Depends(get_current_user),
) -> list[AssessmentAttemptSummary]:
    response = await _supabase_request(
        "GET",
        "assessment_attempts",
        access_token=current_user.access_token,
        params={"select": "*", "order": "started_at.desc"},
    )
    return [AssessmentAttemptSummary.model_validate(row) for row in response.json()]


@router.post("/attempts/start", status_code=status.HTTP_201_CREATED)
async def start_attempt(
    payload: StartAttemptRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    body: dict = {"p_version": payload.version}
    if payload.replace_attempt_id is not None:
        body["p_replace_attempt_id"] = str(payload.replace_attempt_id)

    response = await _supabase_request(
        "POST",
        "rpc/start_assessment_attempt",
        access_token=current_user.access_token,
        json_body=body,
    )
    return response.json()


@router.post("/attempts/upgrade", status_code=status.HTTP_201_CREATED)
async def upgrade_to_extended(
    payload: ReplaceAttemptRequest | None = None,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    body: dict = {}
    if payload and payload.replace_attempt_id is not None:
        body["p_replace_attempt_id"] = str(payload.replace_attempt_id)

    response = await _supabase_request(
        "POST",
        "rpc/start_extended_upgrade",
        access_token=current_user.access_token,
        json_body=body,
    )
    return response.json()


@router.post("/attempts/retake", status_code=status.HTTP_201_CREATED)
async def retake_extended(
    payload: ReplaceAttemptRequest | None = None,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    body: dict = {}
    if payload and payload.replace_attempt_id is not None:
        body["p_replace_attempt_id"] = str(payload.replace_attempt_id)

    response = await _supabase_request(
        "POST",
        "rpc/start_extended_retake",
        access_token=current_user.access_token,
        json_body=body,
    )
    return response.json()


@router.get("/attempts/{attempt_id}", response_model=AssessmentAttemptDetailResponse)
async def get_attempt_detail(
    attempt_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> AssessmentAttemptDetailResponse:
    attempt = await _fetch_attempt(current_user.access_token, attempt_id)
    questions = await _fetch_questions(
        current_user.access_token,
        bank_version_id=attempt.bank_version_id,
        version=attempt.version,
    )
    responses = await _fetch_responses(current_user.access_token, attempt.id)
    return AssessmentAttemptDetailResponse(
        attempt=attempt,
        questions=questions,
        responses=responses,
        answered_count=len(responses),
        total_questions=len(questions),
    )


@router.put(
    "/attempts/{attempt_id}/responses",
    response_model=AssessmentResponseItem,
)
async def save_response(
    attempt_id: UUID,
    payload: SaveResponseRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> AssessmentResponseItem:
    # Optimistic INSERT first (omits user_id so PostgreSQL applies DEFAULT auth.uid()).
    # On unique conflict (23505) from an existing row or a concurrent first-time save,
    # fall back to PATCH updating only the client-permitted `value` column.
    # This preserves column-level grants, RLS, and lifecycle triggers without requiring
    # UPDATE grants on identity columns that PostgREST ON CONFLICT DO UPDATE would touch.
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
            insert_resp = await client.request(
                "POST",
                _rest_url("assessment_responses"),
                headers=_build_headers(
                    current_user.access_token,
                    prefer="return=representation",
                ),
                json={
                    "attempt_id": str(attempt_id),
                    "bank_version_id": str(payload.bank_version_id),
                    "question_id": str(payload.question_id),
                    "question_key": payload.question_key,
                    "value": payload.value,
                },
            )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach assessment storage service",
        )

    if insert_resp.status_code < 400:
        rows = insert_resp.json()
        if not rows:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Saving response returned no data",
            )
        saved = AssessmentResponseItem.model_validate(rows[0])
    else:
        pg_code, _ = _extract_postgrest_error(insert_resp)
        if pg_code != "23505":
            raise _map_postgrest_error(insert_resp)

        update_resp = await _supabase_request(
            "PATCH",
            "assessment_responses",
            access_token=current_user.access_token,
            params={
                "attempt_id": f"eq.{attempt_id}",
                "question_id": f"eq.{payload.question_id}",
            },
            json_body={"value": payload.value},
            prefer="return=representation",
        )
        rows = update_resp.json()
        if not rows:
            # Row filtered by UPDATE RLS (attempt completed/abandoned or not owned)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Responses can only be updated for an in-progress attempt",
            )
        saved = AssessmentResponseItem.model_validate(rows[0])

    if payload.last_question_key:
        await _supabase_request(
            "PATCH",
            "assessment_attempts",
            access_token=current_user.access_token,
            params={"id": f"eq.{attempt_id}"},
            json_body={"last_question_key": payload.last_question_key},
        )

    return saved


@router.patch(
    "/attempts/{attempt_id}/last-question",
    response_model=AssessmentAttemptSummary,
)
async def update_last_question(
    attempt_id: UUID,
    payload: UpdateLastQuestionRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> AssessmentAttemptSummary:
    response = await _supabase_request(
        "PATCH",
        "assessment_attempts",
        access_token=current_user.access_token,
        params={"id": f"eq.{attempt_id}"},
        json_body={"last_question_key": payload.last_question_key},
        prefer="return=representation",
    )
    rows = response.json()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot update progress on a non-active or missing attempt",
        )
    return AssessmentAttemptSummary.model_validate(rows[0])


@router.post(
    "/attempts/{attempt_id}/complete",
    response_model=CompleteAttemptResponse,
)
async def complete_attempt(
    attempt_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> CompleteAttemptResponse:
    response = await _supabase_request(
        "POST",
        "rpc/complete_assessment_attempt",
        access_token=current_user.access_token,
        json_body={"p_attempt_id": str(attempt_id)},
    )
    return CompleteAttemptResponse.model_validate(response.json())


@router.post("/attempts/{attempt_id}/abandon")
async def abandon_attempt(
    attempt_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> dict:
    response = await _supabase_request(
        "POST",
        "rpc/abandon_assessment_attempt",
        access_token=current_user.access_token,
        json_body={"p_attempt_id": str(attempt_id)},
    )
    return response.json()


@router.get(
    "/attempts/{attempt_id}/results",
    response_model=AssessmentResultResponse,
)
async def get_attempt_results(
    attempt_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> AssessmentResultResponse:
    attempt = await _fetch_attempt(current_user.access_token, attempt_id)
    if attempt.status != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only completed attempts have final results",
        )

    questions = await _fetch_questions(
        current_user.access_token,
        bank_version_id=attempt.bank_version_id,
        version=attempt.version,
    )
    responses = await _fetch_responses(current_user.access_token, attempt.id)

    try:
        computed = score_completed_responses(
            [r.model_dump() for r in responses],
            expected_question_keys=[q.question_key for q in questions],
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )

    return AssessmentResultResponse(
        attempt=attempt,
        provisional_code=computed.provisional_code,
        has_unresolved_dimensions=computed.has_unresolved_dimensions,
        near_tie_threshold=computed.near_tie_threshold,
        is_provisional=computed.is_provisional,
        is_validated=computed.is_validated,
        disclaimer=computed.disclaimer,
        dichotomies=[
            DichotomyScoreResponse(
                domain=d.domain,
                first_pole=d.first_pole,
                second_pole=d.second_pole,
                raw_sum=d.raw_sum,
                item_count=d.item_count,
                normalized_score=d.normalized_score,
                leaning=d.leaning,
                is_near_tie=d.is_near_tie,
                near_tie_threshold=d.near_tie_threshold,
            )
            for d in computed.dichotomies
        ],
        work_preferences=[
            WorkPreferenceResponse(
                question_key=wp.question_key,
                label=wp.label,
                value=wp.value,
                strength=wp.strength,
                overrides_personality_heuristics=wp.overrides_personality_heuristics,
            )
            for wp in computed.work_preferences
        ],
    )
