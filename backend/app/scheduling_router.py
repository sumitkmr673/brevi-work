"""FastAPI router for the BreviWork Scheduling Engine & Daily Progress (C3 / C4.1)."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.assessment import _fetch_responses, _supabase_request
from app.assessment_scoring import score_completed_responses
from app.auth import AuthUser, get_current_user
from app.scheduling import generate_daily_schedule
from app.scheduling_schemas import (
    DailyScheduleResponse,
    DailyTaskProgressItem,
    PersonalityContextSummary,
    ScheduleGenerateRequest,
    ScheduleGenerateResponse,
    ScheduleHistoryItem,
    ScheduleHistoryResponse,
    UnavailableBlockInput,
    UpdateTaskProgressRequest,
)
from app.tasks import _build_headers as _tasks_headers
from app.tasks import _supabase_request as _tasks_request
from app.tasks import _tasks_url

router = APIRouter(prefix="/api/schedule", tags=["schedule"])


def _to_progress_item(row: dict) -> DailyTaskProgressItem:
    planned = row.get("planned_minutes")
    actual = row.get("actual_minutes")
    overrun: int | None = None
    if isinstance(planned, int) and isinstance(actual, int) and actual > planned:
        overrun = actual - planned
    return DailyTaskProgressItem(
        id=row["id"],
        schedule_date=row["schedule_date"],
        task_id=row.get("task_id"),
        source_task_id=row["source_task_id"],
        task_title_snapshot=row["task_title_snapshot"],
        planned_minutes=planned,
        status=row["status"],
        actual_minutes=actual,
        overrun_minutes=overrun,
        started_at=row.get("started_at"),
        completed_at=row.get("completed_at"),
        completed_outside_schedule=bool(row.get("completed_outside_schedule", False)),
        is_deleted=row.get("task_id") is None,
        transition_history=row.get("transition_history") or [],
        updated_at=row["updated_at"],
    )


def _compute_completion_stats(
    snapshot: dict | None,
    progress_rows: list[dict],
) -> tuple[int, int, int, float, int | None]:
    planned_ids: set[str] = set()
    if isinstance(snapshot, dict):
        for block in snapshot.get("schedule") or []:
            if block.get("kind") == "task" and block.get("task_id"):
                planned_ids.add(str(block["task_id"]))

    completed_ids = {
        str(p["source_task_id"]) for p in progress_rows if p.get("status") == "completed"
    }
    in_progress_ids = {
        str(p["source_task_id"]) for p in progress_rows if p.get("status") == "in_progress"
    }

    # Count only recorded actual_minutes — never fabricate duration for unrecorded tasks.
    recorded_vals = [
        p["actual_minutes"]
        for p in progress_rows
        if isinstance(p.get("actual_minutes"), int) and p["actual_minutes"] > 0
    ]
    total_actual = sum(recorded_vals) if recorded_vals else None

    planned_count = len(planned_ids)
    completed_count = len(completed_ids)
    in_progress_count = len(in_progress_ids)
    if planned_count > 0:
        pct = round((len(completed_ids & planned_ids) / planned_count) * 100.0, 1)
    elif completed_count > 0:
        pct = 100.0
    else:
        pct = 0.0

    return planned_count, completed_count, in_progress_count, pct, total_actual


async def _fetch_existing_progress(access_token: str, schedule_date: date) -> list[dict]:
    resp = await _supabase_request(
        "GET",
        "daily_task_progress",
        access_token=access_token,
        params={
            "select": "*",
            "schedule_date": f"eq.{schedule_date.isoformat()}",
            "order": "created_at.asc",
        },
    )
    return resp.json()


async def _upsert_daily_schedule_snapshot(
    access_token: str,
    payload: ScheduleGenerateRequest,
    schedule_resp: ScheduleGenerateResponse,
) -> None:
    # Check existing snapshot for (user_id, schedule_date) via RLS.
    existing_resp = await _supabase_request(
        "GET",
        "daily_schedules",
        access_token=access_token,
        params={
            "select": "id",
            "schedule_date": f"eq.{payload.schedule_date.isoformat()}",
            "limit": "1",
        },
    )
    existing_rows = existing_resp.json()
    snapshot_json = schedule_resp.model_dump(mode="json")
    unavail_json = [b.model_dump(mode="json") for b in payload.unavailable_blocks]

    if existing_rows:
        sched_id = existing_rows[0]["id"]
        await _supabase_request(
            "PATCH",
            "daily_schedules",
            access_token=access_token,
            params={"id": f"eq.{sched_id}"},
            json_body={
                "work_start": payload.work_start,
                "work_end": payload.work_end,
                "unavailable_blocks": unavail_json,
                "snapshot": snapshot_json,
                "generated_at": schedule_resp.generated_at.isoformat(),
            },
        )
    else:
        await _supabase_request(
            "POST",
            "daily_schedules",
            access_token=access_token,
            json_body={
                "schedule_date": payload.schedule_date.isoformat(),
                "work_start": payload.work_start,
                "work_end": payload.work_end,
                "unavailable_blocks": unavail_json,
                "snapshot": snapshot_json,
                "generated_at": schedule_resp.generated_at.isoformat(),
            },
        )


@router.post("/generate", response_model=ScheduleGenerateResponse)
async def generate_schedule(
    payload: ScheduleGenerateRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> ScheduleGenerateResponse:
    """Generate and persist a deterministic daily schedule for the caller.

    Regeneration preserves all existing completed/in_progress progress entries
    in daily_task_progress and never resets actual_minutes or transition history.
    """
    # 1. Fetch caller's pending tasks (RLS-scoped to verified JWT).
    tasks_resp = await _tasks_request(
        "GET",
        _tasks_url(),
        headers=_tasks_headers(current_user.access_token),
        params={
            "select": "id,title,priority,estimated_minutes,deadline,status,created_at",
            "status": "eq.pending",
            "order": "created_at.asc",
        },
    )
    pending_tasks: list[dict] = tasks_resp.json()

    # 2. Fetch latest completed assessment (if any) for explicit work preferences
    #    and optional secondary personality context.
    work_preferences: dict[str, int | None] = {}
    personality_context = PersonalityContextSummary(
        available=False,
        provisional_code=None,
        has_unresolved_dimensions=False,
        note="No completed personality assessment available; scheduling ran without personality context.",
    )

    try:
        attempt_resp = await _supabase_request(
            "GET",
            "assessment_attempts",
            access_token=current_user.access_token,
            params={
                "select": "id,bank_version_id,version,status,completed_at",
                "status": "eq.completed",
                "order": "completed_at.desc,started_at.desc",
                "limit": "1",
            },
        )
        attempts = attempt_resp.json()
    except HTTPException as exc:
        if exc.status_code in (401, 403):
            raise
        attempts = []

    if attempts:
        latest = attempts[0]
        attempt_id = latest["id"]
        bank_version_id = latest["bank_version_id"]
        version = latest["version"]

        responses = await _fetch_responses(current_user.access_token, attempt_id)
        for r in responses:
            if r.question_key.startswith("wp_"):
                work_preferences[r.question_key] = r.value

        try:
            q_params: dict[str, str] = {
                "select": "question_key",
                "bank_version_id": f"eq.{bank_version_id}",
                "in_standard" if version == "standard" else "in_extended": "eq.true",
            }
            q_resp = await _supabase_request(
                "GET",
                "assessment_questions",
                access_token=current_user.access_token,
                params=q_params,
            )
            expected_keys = [row["question_key"] for row in q_resp.json()]
            computed = score_completed_responses(
                [r.model_dump() for r in responses],
                expected_question_keys=expected_keys,
            )
            personality_context = PersonalityContextSummary(
                available=True,
                provisional_code=computed.provisional_code,
                has_unresolved_dimensions=computed.has_unresolved_dimensions,
                note=(
                    "Optional secondary context only (unvalidated, provisional). "
                    "Never overrides user-assigned task priorities or explicit work preferences. "
                    "Unresolved ('X') dimensions are never forced."
                ),
            )
        except Exception:
            pass

    try:
        generated = generate_daily_schedule(
            request=payload,
            tasks=pending_tasks,
            work_preferences=work_preferences,
            personality_context=personality_context,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

    # Persist snapshot cleanly; daily_task_progress rows are never overwritten here.
    await _upsert_daily_schedule_snapshot(current_user.access_token, payload, generated)
    return generated.model_copy(update={"saved": True})


@router.get("", response_model=DailyScheduleResponse)
async def get_daily_schedule(
    schedule_date: date = Query(..., alias="date"),
    current_user: AuthUser = Depends(get_current_user),
) -> DailyScheduleResponse:
    """Retrieve saved daily schedule snapshot and actual progress for a date."""
    sched_resp = await _supabase_request(
        "GET",
        "daily_schedules",
        access_token=current_user.access_token,
        params={
            "select": "*",
            "schedule_date": f"eq.{schedule_date.isoformat()}",
            "limit": "1",
        },
    )
    sched_rows = sched_resp.json()
    progress_rows = await _fetch_existing_progress(current_user.access_token, schedule_date)
    progress_items = [_to_progress_item(row) for row in progress_rows]

    if not sched_rows:
        planned_c, completed_c, _, pct, total_actual = _compute_completion_stats(
            None, progress_rows
        )
        return DailyScheduleResponse(
            available=False,
            schedule_date=schedule_date,
            progress=progress_items,
            planned_task_count=planned_c,
            completed_task_count=completed_c,
            completion_percent=pct,
            total_actual_minutes=total_actual,
        )

    row = sched_rows[0]
    snapshot_dict = row.get("snapshot") or {}
    planned_c, completed_c, _, pct, total_actual = _compute_completion_stats(
        snapshot_dict, progress_rows
    )
    unavail = [
        UnavailableBlockInput.model_validate(b)
        for b in (row.get("unavailable_blocks") or [])
    ]

    return DailyScheduleResponse(
        available=True,
        schedule_date=schedule_date,
        schedule_id=row["id"],
        work_start=row["work_start"],
        work_end=row["work_end"],
        unavailable_blocks=unavail,
        generated_at=row["generated_at"],
        updated_at=row["updated_at"],
        snapshot=ScheduleGenerateResponse.model_validate(snapshot_dict),
        progress=progress_items,
        planned_task_count=planned_c,
        completed_task_count=completed_c,
        completion_percent=pct,
        total_actual_minutes=total_actual,
    )


@router.put("/{schedule_date}/progress/{task_id}", response_model=DailyTaskProgressItem)
async def update_daily_task_progress(
    schedule_date: date,
    task_id: UUID,
    payload: UpdateTaskProgressRequest,
    current_user: AuthUser = Depends(get_current_user),
) -> DailyTaskProgressItem:
    """Atomically record daily task progress and sync public.tasks.status."""
    rpc_resp = await _supabase_request(
        "POST",
        "rpc/upsert_daily_task_progress",
        access_token=current_user.access_token,
        json_body={
            "p_schedule_date": schedule_date.isoformat(),
            "p_task_id": str(task_id),
            "p_status": payload.status,
            "p_actual_minutes": payload.actual_minutes,
            "p_planned_minutes": payload.planned_minutes,
            "p_completed_outside_schedule": payload.completed_outside_schedule,
        },
    )
    return _to_progress_item(rpc_resp.json())


@router.get("/history", response_model=ScheduleHistoryResponse)
async def get_schedule_history(
    limit: int = Query(default=14, ge=1, le=90),
    current_user: AuthUser = Depends(get_current_user),
) -> ScheduleHistoryResponse:
    """Return recent saved daily schedule summaries without fabricating actual times."""
    sched_resp = await _supabase_request(
        "GET",
        "daily_schedules",
        access_token=current_user.access_token,
        params={
            "select": "schedule_date,work_start,work_end,snapshot,generated_at",
            "order": "schedule_date.desc",
            "limit": str(limit),
        },
    )
    sched_rows = sched_resp.json()
    if not sched_rows:
        return ScheduleHistoryResponse(items=[])

    dates = [r["schedule_date"] for r in sched_rows]
    min_date = min(dates)
    max_date = max(dates)

    prog_resp = await _supabase_request(
        "GET",
        "daily_task_progress",
        access_token=current_user.access_token,
        params={
            "select": "schedule_date,source_task_id,status,actual_minutes",
            "schedule_date": f"gte.{min_date}",
            "order": "schedule_date.desc",
        },
    )
    prog_by_date: dict[str, list[dict]] = {}
    for p in prog_resp.json():
        d = str(p["schedule_date"])
        if d <= max_date:
            prog_by_date.setdefault(d, []).append(p)

    items: list[ScheduleHistoryItem] = []
    for row in sched_rows:
        d = str(row["schedule_date"])
        p_rows = prog_by_date.get(d, [])
        planned_c, completed_c, in_prog_c, pct, total_actual = _compute_completion_stats(
            row.get("snapshot"), p_rows
        )
        items.append(
            ScheduleHistoryItem(
                schedule_date=row["schedule_date"],
                work_start=row["work_start"],
                work_end=row["work_end"],
                planned_task_count=planned_c,
                completed_task_count=completed_c,
                in_progress_task_count=in_prog_c,
                actual_minutes_recorded=total_actual,
                completion_percent=pct,
                generated_at=row["generated_at"],
            )
        )

    return ScheduleHistoryResponse(items=items)
