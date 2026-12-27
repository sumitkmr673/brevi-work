from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

TaskPriority = Literal["low", "medium", "high", "urgent"]
TimelineBlockKind = Literal["task", "break", "buffer", "unavailable"]


def parse_hhmm(value: str) -> int:
    """Parse strict HH:MM (24-hour) string into minutes since midnight (0..1440)."""
    if not isinstance(value, str):
        raise ValueError("Time must be in HH:MM format")
    parts = value.strip().split(":")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        raise ValueError("Time must be in HH:MM 24-hour format")
    hour, minute = int(parts[0]), int(parts[1])
    if hour == 24 and minute == 0:
        return 1440
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError("Time must be between 00:00 and 24:00")
    return hour * 60 + minute


def format_hhmm(minutes: int) -> str:
    """Format minutes since midnight into HH:MM string."""
    clamped = max(0, min(1440, minutes))
    return f"{clamped // 60:02d}:{clamped % 60:02d}"


class UnavailableBlockInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_time: str = Field(..., description="Start time in HH:MM (24-hour)")
    end_time: str = Field(..., description="End time in HH:MM (24-hour)")
    label: str = Field(default="Unavailable", min_length=1, max_length=100)

    @field_validator("start_time", "end_time")
    @classmethod
    def _validate_time(cls, v: str) -> str:
        parse_hhmm(v)
        return v.strip()


class ScheduleGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schedule_date: date
    work_start: str = Field(..., description="Configured start of working day (HH:MM)")
    work_end: str = Field(..., description="Configured end of working day (HH:MM)")
    unavailable_blocks: list[UnavailableBlockInput] = Field(default_factory=list)

    @field_validator("work_start", "work_end")
    @classmethod
    def _validate_time(cls, v: str) -> str:
        parse_hhmm(v)
        return v.strip()


class ScheduledBlock(BaseModel):
    kind: TimelineBlockKind
    start_time: str
    end_time: str
    duration_minutes: int
    task_id: UUID | None = None
    title: str
    priority: TaskPriority | None = None
    deadline: datetime | None = None
    is_overdue: bool = False
    is_at_risk: bool = False
    reason: str


class UnscheduledTaskItem(BaseModel):
    task_id: UUID
    title: str
    priority: TaskPriority
    estimated_minutes: int | None = None
    deadline: datetime | None = None
    is_overdue: bool = False
    is_at_risk: bool = False
    reason: str


class AppliedPreferenceNote(BaseModel):
    question_key: str
    category: str
    response: int | None = None
    applied: bool
    note: str


class PersonalityContextSummary(BaseModel):
    available: bool
    provisional_code: str | None = None
    has_unresolved_dimensions: bool = False
    note: str


class ScheduleSummary(BaseModel):
    total_window_minutes: int
    unavailable_minutes: int
    buffer_minutes: int
    break_minutes: int
    available_minutes: int
    scheduled_minutes: int
    remaining_minutes: int
    scheduled_count: int
    unscheduled_count: int
    overdue_count: int
    at_risk_count: int


class ScheduleGenerateResponse(BaseModel):
    generated_at: datetime
    schedule_date: date
    work_start: str
    work_end: str
    work_preferences_available: bool
    personality_context: PersonalityContextSummary
    applied_preferences: list[AppliedPreferenceNote]
    schedule: list[ScheduledBlock]
    unscheduled_tasks: list[UnscheduledTaskItem]
    summary: ScheduleSummary
    notes: list[str] = []
    saved: bool = False


ProgressStatus = Literal["not_started", "in_progress", "completed", "skipped"]


class ProgressTransitionEvent(BaseModel):
    model_config = ConfigDict(extra="ignore")

    from_status: str | None = Field(default=None, alias="from")
    to_status: str = Field(alias="to")
    at: datetime
    actual_minutes: int | None = None


class DailyTaskProgressItem(BaseModel):
    id: UUID
    schedule_date: date
    task_id: UUID | None = None
    source_task_id: UUID
    task_title_snapshot: str
    planned_minutes: int | None = None
    status: ProgressStatus
    actual_minutes: int | None = None
    overrun_minutes: int | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    completed_outside_schedule: bool = False
    is_deleted: bool = False
    transition_history: list[dict] = []
    updated_at: datetime


class UpdateTaskProgressRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ProgressStatus
    actual_minutes: int | None = Field(default=None, gt=0, le=14400)
    planned_minutes: int | None = Field(default=None, gt=0, le=14400)
    completed_outside_schedule: bool = False


class DailyScheduleResponse(BaseModel):
    available: bool
    schedule_date: date
    schedule_id: UUID | None = None
    work_start: str | None = None
    work_end: str | None = None
    unavailable_blocks: list[UnavailableBlockInput] = []
    generated_at: datetime | None = None
    updated_at: datetime | None = None
    snapshot: ScheduleGenerateResponse | None = None
    progress: list[DailyTaskProgressItem] = []
    planned_task_count: int = 0
    completed_task_count: int = 0
    completion_percent: float = 0.0
    total_actual_minutes: int | None = None


class ScheduleHistoryItem(BaseModel):
    schedule_date: date
    work_start: str
    work_end: str
    planned_task_count: int
    completed_task_count: int
    in_progress_task_count: int
    actual_minutes_recorded: int | None = None
    completion_percent: float
    generated_at: datetime


class ScheduleHistoryResponse(BaseModel):
    items: list[ScheduleHistoryItem] = []
