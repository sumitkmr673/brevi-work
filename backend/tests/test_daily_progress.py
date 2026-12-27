import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from app.auth import AuthUser, get_current_user
from app.main import app
from app.scheduling_router import _compute_completion_stats, _to_progress_item


class TestDailyProgressHelpersAndRoutes(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_unauthenticated_endpoints_rejected(self) -> None:
        self.assertEqual(self.client.get("/api/schedule?date=2026-12-28").status_code, 401)
        self.assertEqual(
            self.client.put(
                f"/api/schedule/2026-12-28/progress/{uuid4()}",
                json={"status": "completed"},
            ).status_code,
            401,
        )
        self.assertEqual(self.client.get("/api/schedule/history").status_code, 401)

    def test_overrun_and_deleted_task_mapping(self) -> None:
        src_id = str(uuid4())
        row = {
            "id": str(uuid4()),
            "schedule_date": "2026-12-28",
            "task_id": None,  # deleted task!
            "source_task_id": src_id,
            "task_title_snapshot": "Legacy Deleted Task",
            "planned_minutes": 45,
            "status": "completed",
            "actual_minutes": 65,
            "started_at": "2026-12-28T09:00:00Z",
            "completed_at": "2026-12-28T10:05:00Z",
            "completed_outside_schedule": True,
            "transition_history": [
                {"from": None, "to": "completed", "at": "2026-12-28T10:05:00Z", "actual_minutes": 65}
            ],
            "updated_at": "2026-12-28T10:05:00Z",
        }
        item = _to_progress_item(row)
        self.assertTrue(item.is_deleted)
        self.assertEqual(item.overrun_minutes, 20)
        self.assertTrue(item.completed_outside_schedule)
        self.assertEqual(len(item.transition_history), 1)

    def test_completion_stats_never_fabricate_actual_minutes(self) -> None:
        t1, t2 = str(uuid4()), str(uuid4())
        snapshot = {
            "schedule": [
                {"kind": "task", "task_id": t1},
                {"kind": "task", "task_id": t2},
            ]
        }
        progress = [
            {"source_task_id": t1, "status": "completed", "actual_minutes": None},
            {"source_task_id": t2, "status": "in_progress", "actual_minutes": None},
        ]
        planned_c, completed_c, in_prog_c, pct, total_actual = _compute_completion_stats(
            snapshot, progress
        )
        self.assertEqual((planned_c, completed_c, in_prog_c), (2, 1, 1))
        self.assertEqual(pct, 50.0)
        self.assertIsNone(total_actual)

    def test_get_daily_schedule_empty_state(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()), access_token="fake-token"
        )
        with patch(
            "app.scheduling_router._supabase_request",
            new=AsyncMock(return_value=httpx.Response(200, json=[])),
        ):
            resp = self.client.get("/api/schedule?date=2026-12-28")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertFalse(body["available"])
        self.assertIsNone(body["snapshot"])
        self.assertEqual(body["progress"], [])

    def test_invalid_progress_status_and_minutes_rejected(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()), access_token="fake-token"
        )
        tid = str(uuid4())
        self.assertEqual(
            self.client.put(
                f"/api/schedule/2026-12-28/progress/{tid}",
                json={"status": "bogus"},
            ).status_code,
            422,
        )
        self.assertEqual(
            self.client.put(
                f"/api/schedule/2026-12-28/progress/{tid}",
                json={"status": "completed", "actual_minutes": 0},
            ).status_code,
            422,
        )

    def test_history_endpoint_empty(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()), access_token="fake-token"
        )
        with patch(
            "app.scheduling_router._supabase_request",
            new=AsyncMock(return_value=httpx.Response(200, json=[])),
        ):
            resp = self.client.get("/api/schedule/history?limit=14")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["items"], [])


if __name__ == "__main__":
    unittest.main()
