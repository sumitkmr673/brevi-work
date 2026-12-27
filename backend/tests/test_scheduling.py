import copy
import unittest
from datetime import date, datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from app.auth import AuthUser, get_current_user
from app.main import app
from app.scheduling import generate_daily_schedule
from app.scheduling_schemas import (
    PersonalityContextSummary,
    ScheduleGenerateRequest,
    UnavailableBlockInput,
)


def _task(
    title: str,
    *,
    priority: str = "medium",
    estimated_minutes: int | None = 60,
    deadline: str | None = None,
    status: str = "pending",
    created_at: str = "2026-12-27T08:00:00Z",
) -> dict:
    return {
        "id": str(uuid4()),
        "title": title,
        "priority": priority,
        "estimated_minutes": estimated_minutes,
        "deadline": deadline,
        "status": status,
        "created_at": created_at,
    }


class TestSchedulingEngine(unittest.TestCase):
    def setUp(self) -> None:
        self.day = date(2026, 12, 28)
        self.fixed_now = datetime(2026, 12, 28, 7, 0, tzinfo=timezone.utc)

    def test_priority_preserved_and_original_tasks_not_mutated(self) -> None:
        tasks = [
            _task("Low task", priority="low", estimated_minutes=30),
            _task("Urgent task", priority="urgent", estimated_minutes=30),
            _task("High task", priority="high", estimated_minutes=30),
            _task("Medium task", priority="medium", estimated_minutes=30),
        ]
        snapshot = copy.deepcopy(tasks)
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="12:00",
        )
        res = generate_daily_schedule(request=req, tasks=tasks, generated_at=self.fixed_now)
        self.assertEqual(tasks, snapshot)
        order = [b.title for b in res.schedule if b.kind == "task"]
        self.assertEqual(order, ["Urgent task", "High task", "Medium task", "Low task"])
        self.assertEqual(
            [b.priority for b in res.schedule if b.kind == "task"],
            ["urgent", "high", "medium", "low"],
        )

    def test_overdue_and_deadline_ordering(self) -> None:
        tasks = [
            _task("Due next week", priority="high", deadline="2027-01-05T17:00:00Z"),
            _task("Due today", priority="high", deadline="2026-12-28T17:00:00Z"),
            _task("Overdue high", priority="high", deadline="2026-12-26T17:00:00Z"),
            _task("Overdue low", priority="low", deadline="2026-12-27T17:00:00Z"),
            _task("Urgent future", priority="urgent", deadline="2027-01-10T17:00:00Z"),
        ]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="16:00",
        )
        res = generate_daily_schedule(request=req, tasks=tasks, generated_at=self.fixed_now)
        order = [b.title for b in res.schedule if b.kind == "task"]
        # User-assigned priority strictly governs ordering; overdue orders within same priority.
        self.assertEqual(
            order,
            ["Urgent future", "Overdue high", "Due today", "Due next week", "Overdue low"],
        )
        self.assertEqual(res.summary.overdue_count, 2)
        self.assertEqual(res.summary.at_risk_count, 3)

    def test_wp05_wp06_wp08_honest_applied_flags(self) -> None:
        tasks = [_task("Alpha", priority="high", estimated_minutes=30)]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="12:00",
        )
        res = generate_daily_schedule(
            request=req,
            tasks=tasks,
            work_preferences={"wp_05": 5, "wp_06": 5, "wp_08": 5},
            generated_at=self.fixed_now,
        )
        by_key = {n.question_key: n for n in res.applied_preferences}
        self.assertFalse(by_key["wp_05"].applied)
        self.assertFalse(by_key["wp_06"].applied)
        self.assertFalse(by_key["wp_08"].applied)

    def test_available_time_and_unavailable_blocks_enforced(self) -> None:
        tasks = [
            _task("Task A", priority="high", estimated_minutes=60),
            _task("Task B", priority="medium", estimated_minutes=60),
        ]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="12:00",
            unavailable_blocks=[
                UnavailableBlockInput(start_time="10:00", end_time="11:00", label="Lunch")
            ],
        )
        res = generate_daily_schedule(request=req, tasks=tasks, generated_at=self.fixed_now)
        self.assertEqual(res.summary.total_window_minutes, 180)
        self.assertEqual(res.summary.unavailable_minutes, 60)
        self.assertEqual(res.summary.available_minutes, 120)
        timeline = [(b.kind, b.start_time, b.end_time) for b in res.schedule]
        self.assertEqual(
            timeline,
            [
                ("task", "09:00", "10:00"),
                ("unavailable", "10:00", "11:00"),
                ("task", "11:00", "12:00"),
            ],
        )

    def test_work_preferences_buffer_and_breaks(self) -> None:
        tasks = [
            _task("Task 1", priority="high", estimated_minutes=60),
            _task("Task 2", priority="medium", estimated_minutes=60),
        ]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="13:00",  # 240 min -> 15% buffer = 36 min
        )
        prefs = {"wp_04": 5, "wp_07": 5}
        res = generate_daily_schedule(
            request=req,
            tasks=tasks,
            work_preferences=prefs,
            generated_at=self.fixed_now,
        )
        self.assertTrue(res.work_preferences_available)
        self.assertEqual(res.summary.buffer_minutes, 36)
        self.assertEqual(res.summary.break_minutes, 10)
        kinds = [b.kind for b in res.schedule]
        self.assertEqual(kinds, ["task", "break", "task", "buffer"])

    def test_missing_work_preferences_and_personality_assessment(self) -> None:
        tasks = [_task("Solo task", priority="high", estimated_minutes=45)]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="11:00",
        )
        res = generate_daily_schedule(request=req, tasks=tasks, generated_at=self.fixed_now)
        self.assertFalse(res.work_preferences_available)
        self.assertFalse(res.personality_context.available)
        self.assertEqual(res.summary.buffer_minutes, 0)
        self.assertEqual(res.summary.break_minutes, 0)
        self.assertEqual(res.summary.scheduled_count, 1)

    def test_unresolved_personality_axes_never_override_preferences(self) -> None:
        tasks = [_task("Focus task", priority="high", estimated_minutes=60)]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="17:00",
            unavailable_blocks=[
                UnavailableBlockInput(start_time="12:00", end_time="13:00", label="Break")
            ],
        )
        p_ctx = PersonalityContextSummary(
            available=True,
            provisional_code="EXXX",
            has_unresolved_dimensions=True,
            note="Optional secondary context only",
        )
        # Explicit wp_01=1 (afternoon focus) must be honored regardless of personality code
        res = generate_daily_schedule(
            request=req,
            tasks=tasks,
            work_preferences={"wp_01": 1},
            personality_context=p_ctx,
            generated_at=self.fixed_now,
        )
        task_block = next(b for b in res.schedule if b.kind == "task")
        self.assertEqual(task_block.start_time, "13:00")
        self.assertIn("afternoon focus preference", task_block.reason)
        self.assertTrue(res.personality_context.has_unresolved_dimensions)
        self.assertEqual(res.personality_context.provisional_code, "EXXX")

    def test_insufficient_capacity_and_long_task_and_missing_estimate(self) -> None:
        tasks = [
            _task("Fits", priority="urgent", estimated_minutes=60),
            _task("Too long", priority="high", estimated_minutes=240),
            _task("No room", priority="low", estimated_minutes=90),
            _task("No estimate", priority="medium", estimated_minutes=None),
            _task("Done task", priority="urgent", estimated_minutes=30, status="completed"),
        ]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="11:00",  # 120 min
        )
        res = generate_daily_schedule(request=req, tasks=tasks, generated_at=self.fixed_now)
        self.assertEqual(res.summary.scheduled_count, 1)
        self.assertEqual(res.summary.unscheduled_count, 3)
        reasons = {u.title: u.reason for u in res.unscheduled_tasks}
        self.assertIn("splitting disabled", reasons["Too long"])
        self.assertIn("Insufficient remaining", reasons["No room"])
        self.assertIn("Missing or invalid estimated duration", reasons["No estimate"])
        self.assertNotIn("Done task", reasons)

    def test_deterministic_repeated_generation(self) -> None:
        tasks = [
            _task("Alpha", priority="high", estimated_minutes=45, created_at="2026-12-27T08:00:00Z"),
            _task("Beta", priority="high", estimated_minutes=30, created_at="2026-12-27T08:05:00Z"),
            _task("Gamma", priority="medium", estimated_minutes=60, created_at="2026-12-27T08:10:00Z"),
        ]
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="14:00",
        )
        r1 = generate_daily_schedule(
            request=req, tasks=tasks, work_preferences={"wp_04": 4, "wp_07": 4}, generated_at=self.fixed_now
        )
        r2 = generate_daily_schedule(
            request=req, tasks=tasks, work_preferences={"wp_04": 4, "wp_07": 4}, generated_at=self.fixed_now
        )
        self.assertEqual(r1.model_dump(), r2.model_dump())

    def test_invalid_working_hours_rejected(self) -> None:
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="17:00",
            work_end="09:00",
        )
        with self.assertRaises(ValueError):
            generate_daily_schedule(request=req, tasks=[], generated_at=self.fixed_now)

    def test_fragmented_availability_and_no_overlap_invariants(self) -> None:
        tasks = [
            _task("Exact fit 60", priority="urgent", estimated_minutes=60),
            _task("Long 90", priority="high", estimated_minutes=90),
            _task("Short A", priority="medium", estimated_minutes=20),
            _task("Short B", priority="medium", estimated_minutes=25),
            _task("Too huge", priority="low", estimated_minutes=180),
        ]
        # Unavailable at start (09:00-09:30), middle (10:30-11:00), and end (16:00-17:00)
        req = ScheduleGenerateRequest(
            schedule_date=self.day,
            work_start="09:00",
            work_end="17:00",
            unavailable_blocks=[
                UnavailableBlockInput(start_time="09:00", end_time="09:30", label="Standup"),
                UnavailableBlockInput(start_time="10:30", end_time="11:00", label="Sync"),
                UnavailableBlockInput(start_time="16:00", end_time="17:00", label="Wrap"),
            ],
        )
        res = generate_daily_schedule(
            request=req,
            tasks=tasks,
            work_preferences={"wp_01": 5, "wp_02": 5, "wp_03": 5, "wp_04": 5, "wp_07": 5},
            generated_at=self.fixed_now,
        )
        # Every eligible pending task appears exactly once across scheduled + unscheduled
        sched_ids = [str(b.task_id) for b in res.schedule if b.kind == "task"]
        unsched_ids = [str(u.task_id) for u in res.unscheduled_tasks]
        self.assertEqual(len(sched_ids) + len(unsched_ids), len(tasks))
        self.assertEqual(len(set(sched_ids) | set(unsched_ids)), len(tasks))
        self.assertEqual(set(sched_ids) & set(unsched_ids), set())

        # No overlap and every block stays inside [09:00, 17:00]
        from app.scheduling_schemas import parse_hhmm
        prev_end = parse_hhmm("09:00")
        for block in res.schedule:
            s = parse_hhmm(block.start_time)
            e = parse_hhmm(block.end_time)
            self.assertGreaterEqual(s, prev_end, f"Overlap at {block}")
            self.assertLessEqual(e, parse_hhmm("17:00"), f"Outside hours at {block}")
            self.assertEqual(e - s, block.duration_minutes)
            prev_end = e


class TestScheduleApiRoute(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_unauthenticated_rejected(self) -> None:
        resp = self.client.post(
            "/api/schedule/generate",
            json={"schedule_date": "2026-12-28", "work_start": "09:00", "work_end": "17:00"},
        )
        self.assertEqual(resp.status_code, 401)

    def test_missing_working_hours_rejected(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()), access_token="fake-token"
        )
        resp = self.client.post("/api/schedule/generate", json={"schedule_date": "2026-12-28"})
        self.assertEqual(resp.status_code, 422)

    def test_endpoint_generates_without_assessment_or_mutating_tasks(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()), access_token="fake-token"
        )
        sample_tasks = [_task("API Task", priority="high", estimated_minutes=45)]
        with patch(
            "app.scheduling_router._tasks_request",
            new=AsyncMock(return_value=httpx.Response(200, json=sample_tasks)),
        ), patch(
            "app.scheduling_router._supabase_request",
            new=AsyncMock(return_value=httpx.Response(200, json=[])),
        ):
            resp = self.client.post(
                "/api/schedule/generate",
                json={
                    "schedule_date": "2026-12-28",
                    "work_start": "09:00",
                    "work_end": "12:00",
                },
            )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["summary"]["scheduled_count"], 1)
        self.assertEqual(body["schedule"][0]["title"], "API Task")
        self.assertFalse(body["work_preferences_available"])
        self.assertFalse(body["personality_context"]["available"])


if __name__ == "__main__":
    unittest.main()
