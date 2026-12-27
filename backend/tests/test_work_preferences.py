import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from app.auth import AuthUser, get_current_user
from app.main import app
from app.work_preferences import (
    EXPECTED_WORK_PREF_COUNT,
    build_work_preference_analysis,
    interpret_response,
)


def _sample_wp_questions() -> list[dict]:
    texts = [
        ("wp_01", 73, "I prefer scheduling my most demanding focus work in the morning rather than the afternoon."),
        ("wp_02", 74, "I prefer long, uninterrupted focus blocks of 90 minutes or more over shorter segments."),
        ("wp_03", 75, "I prefer to batch similar small tasks together in one dedicated session."),
        ("wp_04", 76, "I want buffer time built into my daily schedule for unexpected tasks or overruns."),
        ("wp_05", 77, "I prefer to cluster meetings together rather than spreading them throughout the day."),
        ("wp_06", 78, "For complex tasks, I prefer working independently rather than collaborating live with others."),
        ("wp_07", 79, "I work more steadily when I take short scheduled breaks between work blocks."),
        ("wp_08", 80, "I prefer finishing higher-priority tasks early in the day before moving to routine work."),
    ]
    return [
        {
            "id": str(uuid4()),
            "question_key": k,
            "domain": "WORK_PREF",
            "display_order": order,
            "prompt_text": text,
            "target_pole": "PREF",  # ensure scoring metadata is never leaked
            "reverse_scored": False,
        }
        for k, order, text in texts
    ]


class TestWorkPreferenceInterpretation(unittest.TestCase):
    def test_interpret_all_likert_values_and_missing(self) -> None:
        self.assertEqual(interpret_response(1), ("Strongly lower preference", "lower"))
        self.assertEqual(interpret_response(2), ("Lower preference", "lower"))
        self.assertEqual(interpret_response(3), ("Neutral / no clear preference", "neutral"))
        self.assertEqual(interpret_response(4), ("Higher preference", "higher"))
        self.assertEqual(interpret_response(5), ("Strongly higher preference", "higher"))
        self.assertEqual(interpret_response(None), ("Not answered", "missing"))
        with self.assertRaises(ValueError):
            interpret_response(0)
        with self.assertRaises(ValueError):
            interpret_response(6)

    def test_missing_response_never_substituted_with_neutral(self) -> None:
        qs = _sample_wp_questions()
        # Omit wp_04 intentionally and include a non-WORK_PREF row that must be ignored
        resps = [
            {"question_key": f"wp_0{i}", "value": 4 if i <= 3 else 2}
            for i in range(1, 9)
            if i != 4
        ] + [{"question_key": "ei_01", "value": 5}]

        result = build_work_preference_analysis(
            attempt_id=uuid4(),
            assessment_version="breviwork-v1.0.0",
            assessment_type="standard",
            completed_at=datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc),
            questions=qs,
            responses=resps,
        )
        self.assertTrue(result.available)
        self.assertFalse(result.is_complete)
        self.assertEqual(result.answered_count, 7)
        self.assertEqual(result.expected_count, EXPECTED_WORK_PREF_COUNT)
        self.assertEqual(result.missing_question_keys, ["wp_04"])
        wp4 = next(p for p in result.preferences if p.question_key == "wp_04")
        self.assertIsNone(wp4.response)
        self.assertEqual(wp4.interpretation, "Not answered")
        self.assertEqual(wp4.preference_band, "missing")
        assert result.summary is not None
        self.assertEqual(result.summary.missing_count, 1)
        self.assertEqual(result.summary.higher_count, 3)
        self.assertEqual(result.summary.lower_count, 4)


class TestWorkPreferencesEndpoint(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_unauthenticated_rejected(self) -> None:
        resp = self.client.get("/api/work-preferences")
        self.assertEqual(resp.status_code, 401)

    def test_no_completed_assessment_returns_empty_state(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()),
            access_token="fake-token",
        )
        mock_req = AsyncMock(return_value=httpx.Response(200, json=[]))
        with patch("app.work_preferences._supabase_request", new=mock_req):
            resp = self.client.get("/api/work-preferences")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertFalse(body["available"])
        self.assertEqual(body["preferences"], [])
        self.assertIsNone(body["summary"])

    def test_completed_standard_and_extended_return_all_8_without_scoring_metadata(self) -> None:
        for version in ("standard", "extended"):
            att_id = str(uuid4())
            bank_id = str(uuid4())
            qs = _sample_wp_questions()
            resps = [
                {
                    "id": str(uuid4()),
                    "attempt_id": att_id,
                    "bank_version_id": bank_id,
                    "question_id": q["id"],
                    "question_key": q["question_key"],
                    "value": (i % 5) + 1,
                    "carried_from_attempt_id": None,
                    "answered_at": "2026-12-27T12:00:00Z",
                    "updated_at": "2026-12-27T12:00:00Z",
                }
                for i, q in enumerate(qs)
            ]

            app.dependency_overrides[get_current_user] = lambda: AuthUser(
                user_id=str(uuid4()),
                access_token="fake-token",
            )

            async def _fake_supabase(method, path, **kwargs):
                if path == "assessment_attempts":
                    # Confirm endpoint orders by completed_at.desc and filters status=eq.completed
                    assert kwargs["params"]["status"] == "eq.completed"
                    assert "completed_at.desc" in kwargs["params"]["order"]
                    return httpx.Response(200, json=[{
                        "id": att_id,
                        "bank_version_id": bank_id,
                        "version": version,
                        "status": "completed",
                        "completed_at": "2026-12-27T12:30:00Z",
                        "started_at": "2026-12-27T12:00:00Z",
                    }])
                if path == "assessment_bank_versions":
                    return httpx.Response(200, json=[{"version_key": "breviwork-v1.0.0"}])
                if path == "assessment_questions":
                    assert kwargs["params"]["domain"] == "eq.WORK_PREF"
                    return httpx.Response(200, json=qs)
                raise AssertionError(f"Unexpected path: {path}")

            mock_resps = AsyncMock(return_value=[])
            with patch("app.work_preferences._supabase_request", new=_fake_supabase), patch(
                "app.work_preferences._fetch_responses",
                new=AsyncMock(return_value=[type("R", (), {"model_dump": lambda self, r=r: r})() for r in resps]),
            ):
                resp = self.client.get("/api/work-preferences")

            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertTrue(body["available"])
            self.assertTrue(body["is_complete"])
            self.assertEqual(body["assessment_type"], version)
            self.assertEqual(body["assessment_version"], "breviwork-v1.0.0")
            self.assertEqual(len(body["preferences"]), 8)
            for item in body["preferences"]:
                self.assertNotIn("target_pole", item)
                self.assertNotIn("reverse_scored", item)
                self.assertNotIn("weight", item)
                self.assertTrue(item["overrides_personality_heuristics"])
            _ = mock_resps


if __name__ == "__main__":
    unittest.main()
