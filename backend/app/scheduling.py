"""Deterministic, rule-based daily Scheduling Engine (Phase C3).

Non-negotiable rules:
1. Never modifies original task records, priorities, deadlines, or durations.
2. Explicit user work preferences (C2) take precedence over personality context.
3. Never schedules outside the user's explicitly configured working hours or
   over unavailable blocks. Never invents an assumed 8-hour workday.
4. Highlights overdue and at-risk tasks; never silently discards unscheduled tasks.
5. Does not split tasks automatically.
6. Personality assessment is strictly optional secondary context and never
   overrides user priorities or stated work preferences.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from uuid import UUID

from app.scheduling_schemas import (
    AppliedPreferenceNote,
    PersonalityContextSummary,
    ScheduledBlock,
    ScheduleGenerateRequest,
    ScheduleGenerateResponse,
    ScheduleSummary,
    TaskPriority,
    UnscheduledTaskItem,
    format_hhmm,
    parse_hhmm,
)
from app.work_preferences import WORK_PREF_CATEGORIES

# Transparent ordering rank for user-assigned priorities (never mutated).
PRIORITY_RANK: dict[TaskPriority, int] = {
    "urgent": 0,
    "high": 1,
    "medium": 2,
    "low": 3,
}

BREAK_DURATION_MINUTES = 10
MIN_DAY_FOR_BUFFER_MINUTES = 120
BUFFER_RATIO = 0.15
MAX_BUFFER_MINUTES = 45
MIN_BUFFER_MINUTES = 15


@dataclass
class _Interval:
    start: int
    end: int

    @property
    def duration(self) -> int:
        return max(0, self.end - self.start)


def _merge_intervals(intervals: list[_Interval]) -> list[_Interval]:
    if not intervals:
        return []
    ordered = sorted((i for i in intervals if i.end > i.start), key=lambda x: (x.start, x.end))
    if not ordered:
        return []
    merged = [_Interval(ordered[0].start, ordered[0].end)]
    for cur in ordered[1:]:
        last = merged[-1]
        if cur.start <= last.end:
            last.end = max(last.end, cur.end)
        else:
            merged.append(_Interval(cur.start, cur.end))
    return merged


def _subtract_intervals(base: _Interval, blocked: list[_Interval]) -> list[_Interval]:
    free: list[_Interval] = []
    cursor = base.start
    for blk in blocked:
        clipped_start = max(base.start, blk.start)
        clipped_end = min(base.end, blk.end)
        if clipped_end <= clipped_start:
            continue
        if clipped_start > cursor:
            free.append(_Interval(cursor, clipped_start))
        cursor = max(cursor, clipped_end)
    if cursor < base.end:
        free.append(_Interval(cursor, base.end))
    return free


def _parse_deadline(raw: str | datetime | None) -> datetime | None:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw if raw.tzinfo is not None else raw.replace(tzinfo=timezone.utc)
    if isinstance(raw, str) and raw.strip():
        return datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
    return None


def _deadline_status(
    deadline: datetime | None,
    schedule_date: date,
) -> tuple[int, bool, bool]:
    """Return (deadline_bucket, is_overdue, is_at_risk) relative to schedule_date.

    Buckets:
      0 = overdue (deadline date < schedule_date)
      1 = due on schedule_date
      2 = due within next 3 days (at risk)
      3 = future deadline (> 3 days away)
      4 = no deadline
    """
    if deadline is None:
        return (4, False, False)
    dl_date = deadline.date()
    if dl_date < schedule_date:
        return (0, True, True)
    if dl_date == schedule_date:
        return (1, False, True)
    if dl_date <= schedule_date + timedelta(days=3):
        return (2, False, True)
    return (3, False, False)


def _build_preference_notes(
    prefs_by_key: dict[str, int | None],
    *,
    buffer_minutes: int,
    break_minutes_each: int,
    prefer_morning: bool,
    prefer_afternoon: bool,
    prefer_long_blocks: bool,
    prefer_batching: bool,
    prefer_priority_early: bool,
    lower_priority_early: bool,
) -> list[AppliedPreferenceNote]:
    notes: list[AppliedPreferenceNote] = []
    for key in ("wp_01", "wp_02", "wp_03", "wp_04", "wp_05", "wp_06", "wp_07", "wp_08"):
        cat = WORK_PREF_CATEGORIES[key]
        val = prefs_by_key.get(key)
        if val is None:
            notes.append(
                AppliedPreferenceNote(
                    question_key=key,
                    category=cat,
                    response=None,
                    applied=False,
                    note="No explicit response available; not invented.",
                )
            )
            continue

        if key == "wp_01":
            if prefer_morning:
                msg = "Placed demanding focus tasks in morning slots when available."
                applied = True
            elif prefer_afternoon:
                msg = "Placed demanding focus tasks in afternoon slots when available."
                applied = True
            else:
                msg = "Neutral response; no morning/afternoon shift applied."
                applied = False
        elif key == "wp_02":
            if prefer_long_blocks:
                msg = "Preferred longer contiguous slots for tasks >= 60 minutes."
                applied = True
            else:
                msg = "Standard first-fit slot selection used."
                applied = False
        elif key == "wp_03":
            if prefer_batching:
                msg = "Grouped short tasks (<= 30 min) sequentially where slots allow."
                applied = True
            else:
                msg = "No forced short-task batching applied."
                applied = False
        elif key == "wp_04":
            if buffer_minutes > 0:
                msg = f"Reserved {buffer_minutes} min end-of-day buffer for overruns."
                applied = True
            else:
                msg = "No automatic schedule buffer reserved."
                applied = False
        elif key == "wp_05":
            msg = "Not directly applied: tasks do not include meeting tags yet."
            applied = False
        elif key == "wp_06":
            msg = "Not directly applied: tasks do not include collaboration tags yet."
            applied = False
        elif key == "wp_07":
            if break_minutes_each > 0:
                msg = f"Inserted {break_minutes_each} min breaks between consecutive tasks."
                applied = True
            else:
                msg = "No automatic breaks inserted between tasks."
                applied = False
        else:  # wp_08
            if prefer_priority_early:
                msg = "Aligned with default priority-first ordering; no separate shift applied."
                applied = False
            elif lower_priority_early:
                msg = "Noted lower preference for front-loading high priority; user priority ordering remains preserved."
                applied = False
            else:
                msg = "Neutral response; standard priority ordering used."
                applied = False

        notes.append(
            AppliedPreferenceNote(
                question_key=key,
                category=cat,
                response=val,
                applied=applied,
                note=msg,
            )
        )
    return notes


def generate_daily_schedule(
    *,
    request: ScheduleGenerateRequest,
    tasks: list[dict],
    work_preferences: dict[str, int | None] | None = None,
    personality_context: PersonalityContextSummary | None = None,
    generated_at: datetime | None = None,
) -> ScheduleGenerateResponse:
    """Deterministically generate a daily schedule recommendation.

    Pure function: never mutates `tasks` or any external state.
    """
    now_ts = generated_at or datetime.now(timezone.utc)
    work_start_min = parse_hhmm(request.work_start)
    work_end_min = parse_hhmm(request.work_end)
    if work_end_min <= work_start_min:
        raise ValueError("work_end must be strictly after work_start")

    total_window_minutes = work_end_min - work_start_min
    base_window = _Interval(work_start_min, work_end_min)

    # Parse and merge unavailable blocks clipped to working window.
    raw_unavail: list[_Interval] = []
    unavail_blocks: list[ScheduledBlock] = []
    for blk in request.unavailable_blocks:
        bs = parse_hhmm(blk.start_time)
        be = parse_hhmm(blk.end_time)
        if be <= bs:
            raise ValueError(f"Unavailable block '{blk.label}' end_time must be after start_time")
        clipped_s = max(work_start_min, bs)
        clipped_e = min(work_end_min, be)
        if clipped_e > clipped_s:
            raw_unavail.append(_Interval(clipped_s, clipped_e))
            unavail_blocks.append(
                ScheduledBlock(
                    kind="unavailable",
                    start_time=format_hhmm(clipped_s),
                    end_time=format_hhmm(clipped_e),
                    duration_minutes=clipped_e - clipped_s,
                    title=blk.label,
                    reason="Configured unavailable period",
                )
            )

    merged_unavail = _merge_intervals(raw_unavail)
    unavailable_minutes = sum(i.duration for i in merged_unavail)
    free_slots = _subtract_intervals(base_window, merged_unavail)

    # Read explicit work preferences (never invent values when missing).
    prefs_map: dict[str, int | None] = dict(work_preferences) if work_preferences else {}
    wp_available = any(v is not None for v in prefs_map.values())

    wp_01 = prefs_map.get("wp_01")
    wp_02 = prefs_map.get("wp_02")
    wp_03 = prefs_map.get("wp_03")
    wp_04 = prefs_map.get("wp_04")
    wp_07 = prefs_map.get("wp_07")
    wp_08 = prefs_map.get("wp_08")

    prefer_morning = wp_01 is not None and wp_01 >= 4
    prefer_afternoon = wp_01 is not None and wp_01 <= 2
    prefer_long_blocks = wp_02 is not None and wp_02 >= 4
    prefer_batching = wp_03 is not None and wp_03 >= 4
    want_buffer = wp_04 is not None and wp_04 >= 4
    want_breaks = wp_07 is not None and wp_07 >= 4
    prefer_priority_early = wp_08 is not None and wp_08 >= 4
    lower_priority_early = wp_08 is not None and wp_08 <= 2

    break_len = BREAK_DURATION_MINUTES if want_breaks else 0

    # Reserve optional end-of-day buffer if requested via wp_04 >= 4.
    total_free_before_buffer = sum(s.duration for s in free_slots)
    buffer_minutes = 0
    buffer_block: ScheduledBlock | None = None
    if want_buffer and total_free_before_buffer >= MIN_DAY_FOR_BUFFER_MINUTES and free_slots:
        desired_buf = max(
            MIN_BUFFER_MINUTES,
            min(MAX_BUFFER_MINUTES, round(total_free_before_buffer * BUFFER_RATIO)),
        )
        last_slot = free_slots[-1]
        if last_slot.duration > desired_buf:
            buf_start = last_slot.end - desired_buf
            buf_end = last_slot.end
            last_slot.end = buf_start
            buffer_minutes = desired_buf
            buffer_block = ScheduledBlock(
                kind="buffer",
                start_time=format_hhmm(buf_start),
                end_time=format_hhmm(buf_end),
                duration_minutes=desired_buf,
                title="Schedule buffer",
                reason="Reserved buffer time for unexpected tasks or overruns (wp_04)",
            )

    available_minutes = sum(s.duration for s in free_slots)

    # Filter incomplete tasks & detect missing durations.
    eligible: list[dict] = []
    unscheduled: list[UnscheduledTaskItem] = []
    overdue_count = 0
    at_risk_count = 0

    for t in tasks:
        if t.get("status") == "completed":
            continue
        tid = UUID(str(t["id"]))
        title = str(t["title"])
        priority: TaskPriority = t["priority"]
        est = t.get("estimated_minutes")
        deadline = _parse_deadline(t.get("deadline"))
        bucket, is_overdue, is_at_risk = _deadline_status(deadline, request.schedule_date)
        if is_overdue:
            overdue_count += 1
        if is_at_risk:
            at_risk_count += 1

        if est is None or isinstance(est, bool) or not isinstance(est, int) or est <= 0:
            unscheduled.append(
                UnscheduledTaskItem(
                    task_id=tid,
                    title=title,
                    priority=priority,
                    estimated_minutes=est if isinstance(est, int) else None,
                    deadline=deadline,
                    is_overdue=is_overdue,
                    is_at_risk=is_at_risk,
                    reason="Missing or invalid estimated duration",
                )
            )
            continue

        eligible.append(
            {
                "id": tid,
                "title": title,
                "priority": priority,
                "estimated_minutes": est,
                "deadline": deadline,
                "bucket": bucket,
                "is_overdue": is_overdue,
                "is_at_risk": is_at_risk,
                "created_at": str(t.get("created_at") or ""),
            }
        )

    # Deterministic ordering:
    # 1. User-assigned priority strictly FIRST (urgent -> high -> medium -> low)
    #    so an overdue low-priority task never silently overrides an urgent task.
    # 2. Deadline urgency bucket within the same priority (overdue -> due today -> <= 3d -> future -> none)
    # 3. Earliest deadline timestamp
    # 4. If wp_03 batching enabled, group short tasks (<= 30m) within same priority/bucket
    # 5. Creation timestamp, then task ID
    far_future = datetime(9999, 12, 31, tzinfo=timezone.utc)
    eligible.sort(
        key=lambda item: (
            PRIORITY_RANK[item["priority"]],
            item["bucket"],
            item["deadline"] if item["deadline"] is not None else far_future,
            (0 if item["estimated_minutes"] <= 30 else 1) if prefer_batching else 0,
            item["created_at"],
            str(item["id"]),
        )
    )

    # Working copy of remaining free slots + track last task end per slot for breaks.
    remaining = [_Interval(s.start, s.end) for s in free_slots]
    midpoint = work_start_min + (total_window_minutes // 2)
    scheduled_tasks: list[ScheduledBlock] = []
    break_blocks: list[ScheduledBlock] = []
    scheduled_minutes = 0
    break_minutes = 0

    def _slot_preference_key(idx: int, duration_needed: int, is_focus: bool) -> tuple[int, int]:
        slot = remaining[idx]
        # Respect wp_01 (morning vs afternoon) for demanding focus tasks.
        time_penalty = 0
        if is_focus and prefer_morning and slot.start >= midpoint:
            time_penalty = 1
        elif is_focus and prefer_afternoon and slot.start < midpoint:
            time_penalty = 1

        # Respect wp_02 (longer uninterrupted blocks) for tasks >= 60 min.
        length_rank = -slot.duration if (prefer_long_blocks and duration_needed >= 60) else idx
        return (time_penalty, length_rank)

    # Track which tasks occupy which slot ends so breaks are inserted strictly between tasks.
    slot_has_prior_task = [False] * len(remaining)

    for item in eligible:
        est: int = item["estimated_minutes"]
        is_focus = item["priority"] in ("urgent", "high") or est >= 60

        candidate_indices: list[tuple[int, bool]] = []  # (slot_idx, needs_break)
        for idx, slot in enumerate(remaining):
            needs_brk = break_len > 0 and slot_has_prior_task[idx]
            needed = est + (break_len if needs_brk else 0)
            if slot.duration >= needed:
                candidate_indices.append((idx, needs_brk))

        if not candidate_indices:
            if available_minutes == 0:
                reason = "No available working time configured"
            elif est > max((s.duration for s in free_slots), default=0):
                reason = (
                    f"Duration ({est} min) exceeds longest contiguous available block "
                    "(automatic splitting disabled)"
                )
            else:
                reason = "Insufficient remaining available time on this day"
            unscheduled.append(
                UnscheduledTaskItem(
                    task_id=item["id"],
                    title=item["title"],
                    priority=item["priority"],
                    estimated_minutes=est,
                    deadline=item["deadline"],
                    is_overdue=item["is_overdue"],
                    is_at_risk=item["is_at_risk"],
                    reason=reason,
                )
            )
            continue

        chosen_idx, needs_brk = min(
            candidate_indices,
            key=lambda pair: _slot_preference_key(pair[0], est, is_focus),
        )
        slot = remaining[chosen_idx]
        if needs_brk:
            brk_start = slot.start
            brk_end = slot.start + break_len
            break_blocks.append(
                ScheduledBlock(
                    kind="break",
                    start_time=format_hhmm(brk_start),
                    end_time=format_hhmm(brk_end),
                    duration_minutes=break_len,
                    title="Short scheduled break",
                    reason="Inserted between consecutive tasks (wp_07)",
                )
            )
            slot.start = brk_end
            break_minutes += break_len

        t_start = slot.start
        t_end = slot.start + est
        slot.start = t_end
        slot_has_prior_task[chosen_idx] = True
        scheduled_minutes += est

        # Build concise, honest explanation for this placement.
        reasons: list[str] = [f"{item['priority'].capitalize()} user-assigned priority"]
        if item["is_overdue"]:
            reasons.append("overdue deadline")
        elif item["bucket"] == 1:
            reasons.append("due today")
        elif item["is_at_risk"]:
            reasons.append("upcoming deadline within 3 days")
        if is_focus and prefer_morning and t_start < midpoint:
            reasons.append("morning focus preference (wp_01)")
        elif is_focus and prefer_afternoon and t_start >= midpoint:
            reasons.append("afternoon focus preference (wp_01)")
        if prefer_long_blocks and est >= 60:
            reasons.append("contiguous focus block (wp_02)")

        scheduled_tasks.append(
            ScheduledBlock(
                kind="task",
                start_time=format_hhmm(t_start),
                end_time=format_hhmm(t_end),
                duration_minutes=est,
                task_id=item["id"],
                title=item["title"],
                priority=item["priority"],
                deadline=item["deadline"],
                is_overdue=item["is_overdue"],
                is_at_risk=item["is_at_risk"],
                reason="; ".join(reasons),
            )
        )

    timeline: list[ScheduledBlock] = sorted(
        scheduled_tasks
        + break_blocks
        + unavail_blocks
        + ([buffer_block] if buffer_block is not None else []),
        key=lambda b: (parse_hhmm(b.start_time), parse_hhmm(b.end_time)),
    )

    pref_notes = _build_preference_notes(
        prefs_map,
        buffer_minutes=buffer_minutes,
        break_minutes_each=break_len,
        prefer_morning=prefer_morning,
        prefer_afternoon=prefer_afternoon,
        prefer_long_blocks=prefer_long_blocks,
        prefer_batching=prefer_batching,
        prefer_priority_early=prefer_priority_early,
        lower_priority_early=lower_priority_early,
    )

    p_ctx = personality_context or PersonalityContextSummary(
        available=False,
        provisional_code=None,
        has_unresolved_dimensions=False,
        note="No completed personality assessment available; scheduling ran without personality context.",
    )

    system_notes: list[str] = [
        "Recommendations only: original task priorities, deadlines, durations, and statuses are never modified.",
    ]
    if not wp_available:
        system_notes.append(
            "No completed Work Preference Analysis found; schedule used priorities, deadlines, and configured availability only."
        )
    if available_minutes == 0:
        system_notes.append(
            "No free working time remains after subtracting unavailable blocks from your configured working hours."
        )

    remaining_minutes = max(0, available_minutes - scheduled_minutes - break_minutes)

    return ScheduleGenerateResponse(
        generated_at=now_ts,
        schedule_date=request.schedule_date,
        work_start=request.work_start,
        work_end=request.work_end,
        work_preferences_available=wp_available,
        personality_context=p_ctx,
        applied_preferences=pref_notes,
        schedule=timeline,
        unscheduled_tasks=unscheduled,
        summary=ScheduleSummary(
            total_window_minutes=total_window_minutes,
            unavailable_minutes=unavailable_minutes,
            buffer_minutes=buffer_minutes,
            break_minutes=break_minutes,
            available_minutes=available_minutes,
            scheduled_minutes=scheduled_minutes,
            remaining_minutes=remaining_minutes,
            scheduled_count=len(scheduled_tasks),
            unscheduled_count=len(unscheduled),
            overdue_count=overdue_count,
            at_risk_count=at_risk_count,
        ),
        notes=system_notes,
    )
