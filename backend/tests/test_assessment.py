import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
from fastapi.testclient import TestClient

from app.assessment import _map_postgrest_error
from app.assessment_scoring import (
    NEAR_TIE_THRESHOLD,
    SCORING_KEY_V1,
    score_completed_responses,
)
from app.auth import AuthUser, get_current_user
from app.main import app


def _standard_keys() -> list[str]:
    ei = ["ei_01", "ei_03", "ei_05", "ei_10", "ei_13", "ei_16", "ei_17", "ei_18"]
    sn = ["sn_01", "sn_02", "sn_07", "sn_10", "sn_13", "sn_14", "sn_16", "sn_17"]
    tf = ["tf_01", "tf_02", "tf_07", "tf_10", "tf_11", "tf_12", "tf_16", "tf_17"]
    jp = ["jp_01", "jp_02", "jp_07", "jp_08", "jp_11", "jp_12", "jp_15", "jp_16"]
    wp = [f"wp_0{i}" for i in range(1, 9)]
    return ei + sn + tf + jp + wp


class TestAssessmentScoring(unittest.TestCase):
    def test_scoring_key_has_80_balanced_items(self) -> None:
        self.assertEqual(len(SCORING_KEY_V1), 80)
        for p1, p2, dom in [
            ("E", "I", "EI"),
            ("S", "N", "SN"),
            ("T", "F", "TF"),
            ("J", "P", "JP"),
        ]:
            c1 = sum(1 for d, p in SCORING_KEY_V1.values() if d == dom and p == p1)
            c2 = sum(1 for d, p in SCORING_KEY_V1.values() if d == dom and p == p2)
            self.assertEqual((c1, c2), (9, 9), f"Imbalance on {dom}")
        wp = sum(1 for d, p in SCORING_KEY_V1.values() if d == "WORK_PREF" and p == "PREF")
        self.assertEqual(wp, 8)

    def test_axis_relative_scoring_inverts_second_pole(self) -> None:
        keys = _standard_keys()
        # Answer 5 to all E/S/T/J items and 1 to all I/N/F/P items => D = +100 on all 4
        responses = []
        for k in keys:
            dom, pole = SCORING_KEY_V1[k]
            if dom == "WORK_PREF":
                val = 1  # low work-pref must NOT affect personality totals
            elif pole in ("E", "S", "T", "J"):
                val = 5
            else:
                val = 1
            responses.append({"question_key": k, "value": val})

        res = score_completed_responses(responses, expected_question_keys=keys)
        self.assertEqual(res.provisional_code, "ESTJ")
        self.assertFalse(res.has_unresolved_dimensions)
        self.assertTrue(res.is_provisional)
        self.assertFalse(res.is_validated)
        for d in res.dichotomies:
            self.assertEqual(d.normalized_score, 100.0)
            self.assertEqual(d.raw_sum, 16)
        self.assertEqual(len(res.work_preferences), 8)
        self.assertTrue(all(wp.strength == "low" for wp in res.work_preferences))
        self.assertTrue(all(wp.overrides_personality_heuristics for wp in res.work_preferences))

    def test_second_pole_strong_preference_scores_negative_100(self) -> None:
        keys = _standard_keys()
        responses = []
        for k in keys:
            dom, pole = SCORING_KEY_V1[k]
            if dom == "WORK_PREF":
                val = 5
            elif pole in ("I", "N", "F", "P"):
                val = 5
            else:
                val = 1
            responses.append({"question_key": k, "value": val})

        res = score_completed_responses(responses, expected_question_keys=keys)
        self.assertEqual(res.provisional_code, "INFP")
        for d in res.dichotomies:
            self.assertEqual(d.normalized_score, -100.0)
            self.assertEqual(d.raw_sum, -16)
        self.assertTrue(all(wp.strength == "high" for wp in res.work_preferences))

    def test_near_tie_boundary_leaves_dimension_unresolved(self) -> None:
        keys = _standard_keys()
        # Neutral everywhere except ei_01=5 (+2) => R=2 on 8 items => D=12.5 => near tie!
        responses = [{"question_key": k, "value": 3} for k in keys]
        for r in responses:
            if r["question_key"] == "ei_01":
                r["value"] = 5
        res = score_completed_responses(responses, expected_question_keys=keys)
        self.assertEqual(res.provisional_code, "XXXX")
        self.assertTrue(res.has_unresolved_dimensions)
        ei = next(d for d in res.dichotomies if d.domain == "EI")
        self.assertEqual(ei.normalized_score, NEAR_TIE_THRESHOLD)
        self.assertTrue(ei.is_near_tie)
        self.assertIsNone(ei.leaning)

        # Push ei_05 to 4 (+1) => R=3 => D=18.75 => resolves to E
        for r in responses:
            if r["question_key"] == "ei_05":
                r["value"] = 4
        res2 = score_completed_responses(responses, expected_question_keys=keys)
        self.assertEqual(res2.provisional_code, "EXXX")
        ei2 = next(d for d in res2.dichotomies if d.domain == "EI")
        self.assertEqual(ei2.normalized_score, 18.75)
        self.assertFalse(ei2.is_near_tie)
        self.assertEqual(ei2.leaning, "E")

    def test_extended_near_tie_boundary(self) -> None:
        keys = list(SCORING_KEY_V1.keys())
        responses = [{"question_key": k, "value": 3} for k in keys]
        # Set two I items to 5 (-2 each) => R=-4 on 18 items => D=-11.11 (unresolved)
        for r in responses:
            if r["question_key"] in ("ei_03", "ei_04"):
                r["value"] = 5
        res = score_completed_responses(responses, expected_question_keys=keys)
        ei = next(d for d in res.dichotomies if d.domain == "EI")
        self.assertEqual(ei.item_count, 18)
        self.assertTrue(ei.is_near_tie)
        self.assertIsNone(ei.leaning)

        # Add one more I item at 4 (-1) => R=-5 => D=-13.89 => resolves to I
        for r in responses:
            if r["question_key"] == "ei_09":
                r["value"] = 4
        res2 = score_completed_responses(responses, expected_question_keys=keys)
        ei2 = next(d for d in res2.dichotomies if d.domain == "EI")
        self.assertFalse(ei2.is_near_tie)
        self.assertEqual(ei2.leaning, "I")

    def test_missing_response_rejected(self) -> None:
        keys = _standard_keys()
        responses = [{"question_key": k, "value": 3} for k in keys[:-1]]
        with self.assertRaises(ValueError):
            score_completed_responses(responses, expected_question_keys=keys)

    def test_work_pref_does_not_affect_personality_scores(self) -> None:
        keys = _standard_keys()
        r1 = [{"question_key": k, "value": 1 if k.startswith("wp_") else 4} for k in keys]
        r2 = [{"question_key": k, "value": 5 if k.startswith("wp_") else 4} for k in keys]
        s1 = score_completed_responses(r1, expected_question_keys=keys)
        s2 = score_completed_responses(r2, expected_question_keys=keys)
        self.assertEqual(
            [d.normalized_score for d in s1.dichotomies],
            [d.normalized_score for d in s2.dichotomies],
        )


class TestAssessmentApiErrorMappingAndRoutes(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_error_mapping(self) -> None:
        cases = [
            ("P0002", 404),
            ("P0009", 409),
            ("P0010", 409),
            ("P0011", 409),
            ("P0012", 409),
            ("23505", 409),
            ("23514", 400),
            ("P0001", 400),
            ("42501", 403),
        ]
        for pg_code, expected_http in cases:
            resp = httpx.Response(
                status_code=400,
                json={"code": pg_code, "message": f"err {pg_code}"},
            )
            exc = _map_postgrest_error(resp)
            self.assertEqual(exc.status_code, expected_http, f"Failed for {pg_code}")

    def test_unauthenticated_requests_rejected(self) -> None:
        for method, path in [
            ("GET", "/api/assessment/status"),
            ("GET", "/api/assessment/questions"),
            ("POST", "/api/assessment/attempts/start"),
        ]:
            resp = self.client.request(method, path, json={"version": "standard"} if method == "POST" else None)
            self.assertEqual(resp.status_code, 401)

    def test_public_questions_never_expose_scoring_metadata(self) -> None:
        bank_id = str(uuid4())
        q_id = str(uuid4())
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()),
            access_token="fake-test-token",
        )
        fake_row = {
            "id": q_id,
            "bank_version_id": bank_id,
            "question_key": "ei_01",
            "domain": "EI",
            "in_standard": True,
            "in_extended": True,
            "display_order": 1,
            "prompt_text": "Test prompt",
            "wording_version": 1,
            "scoring_version": 1,
            "target_pole": "E",  # should be stripped by Pydantic model!
            "reverse_scored": False,
        }
        mock_resp = httpx.Response(200, json=[fake_row])
        with patch("app.assessment._supabase_request", new=AsyncMock(return_value=mock_resp)):
            resp = self.client.get(f"/api/assessment/questions?version=standard&bank_version_id={bank_id}")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()[0]
        self.assertNotIn("target_pole", body)
        self.assertNotIn("reverse_scored", body)
        self.assertNotIn("weight", body)

    def test_results_rejected_for_non_completed_attempt(self) -> None:
        att_id = str(uuid4())
        app.dependency_overrides[get_current_user] = lambda: AuthUser(
            user_id=str(uuid4()),
            access_token="fake-test-token",
        )
        attempt_row = {
            "id": att_id,
            "bank_version_id": str(uuid4()),
            "version": "standard",
            "status": "in_progress",
            "source_attempt_id": None,
            "last_question_key": None,
            "started_at": "2026-12-27T00:00:00Z",
            "completed_at": None,
            "abandoned_at": None,
            "updated_at": "2026-12-27T00:00:00Z",
        }
        mock_resp = httpx.Response(200, json=[attempt_row])
        with patch("app.assessment._supabase_request", new=AsyncMock(return_value=mock_resp)):
            resp = self.client.get(f"/api/assessment/attempts/{att_id}/results")
        self.assertEqual(resp.status_code, 409)

    def test_concurrent_first_time_response_saves_resolve_without_conflict(self) -> None:
        """Simulates two concurrent first-time PUTs for the same question:
        first INSERT succeeds; second INSERT hits 23505 and retries as PATCH
        updating only `value`, returning the persisted row with no 409 conflict.
        """
        import asyncio
        from app.assessment import save_response
        from app.assessment_schemas import SaveResponseRequest

        att_id = uuid4()
        bank_id = uuid4()
        q_id = uuid4()
        user = AuthUser(user_id=str(uuid4()), access_token="fake-test-token")

        store: dict[tuple[str, str], dict] = {}
        insert_attempts = 0
        patch_payloads: list[dict] = []

        class _FakeAsyncClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

            async def request(self, method, url, headers=None, params=None, json=None):
                nonlocal insert_attempts
                if method == "POST" and url.endswith("/assessment_responses"):
                    insert_attempts += 1
                    key = (json["attempt_id"], json["question_id"])
                    # Yield so both concurrent tasks enter POST before returning.
                    await asyncio.sleep(0.01)
                    if key in store:
                        return httpx.Response(
                            409,
                            json={"code": "23505", "message": "duplicate key value violates unique constraint"},
                        )
                    row = {
                        "id": str(uuid4()),
                        "attempt_id": json["attempt_id"],
                        "bank_version_id": json["bank_version_id"],
                        "question_id": json["question_id"],
                        "question_key": json["question_key"],
                        "value": json["value"],
                        "carried_from_attempt_id": None,
                        "answered_at": "2026-12-27T00:00:00Z",
                        "updated_at": "2026-12-27T00:00:00Z",
                    }
                    store[key] = row
                    return httpx.Response(201, json=[row])

                if method == "PATCH" and url.endswith("/assessment_responses"):
                    patch_payloads.append(dict(json or {}))
                    a_key = params["attempt_id"].removeprefix("eq.")
                    q_key = params["question_id"].removeprefix("eq.")
                    row = store.get((a_key, q_key))
                    if row is None:
                        return httpx.Response(200, json=[])
                    row["value"] = json["value"]
                    row["updated_at"] = "2026-12-27T00:00:01Z"
                    return httpx.Response(200, json=[dict(row)])

                if method == "PATCH" and url.endswith("/assessment_attempts"):
                    return httpx.Response(204)

                raise AssertionError(f"Unexpected request: {method} {url}")

        async def _run():
            req1 = SaveResponseRequest(
                question_id=q_id,
                question_key="ei_01",
                bank_version_id=bank_id,
                value=4,
                last_question_key="ei_01",
            )
            req2 = SaveResponseRequest(
                question_id=q_id,
                question_key="ei_01",
                bank_version_id=bank_id,
                value=5,
                last_question_key="ei_01",
            )
            with patch("app.assessment.httpx.AsyncClient", _FakeAsyncClient), patch(
                "app.assessment.get_supabase_url", return_value="http://127.0.0.1:54321"
            ), patch("app.assessment._get_publishable_key", return_value="sb_test_key"):
                return await asyncio.gather(
                    save_response(att_id, req1, user),
                    save_response(att_id, req2, user),
                )

        res1, res2 = asyncio.run(_run())
        self.assertEqual(insert_attempts, 2)
        self.assertEqual(len(patch_payloads), 1)
        # Fallback PATCH must ONLY touch the client-permitted `value` column.
        self.assertEqual(set(patch_payloads[0].keys()), {"value"})
        self.assertIn(res1.value, (4, 5))
        self.assertIn(res2.value, (4, 5))
        self.assertEqual(store[(str(att_id), str(q_id))]["value"], 5)
        self.assertEqual(len(store), 1)

    def test_non_unique_insert_error_is_not_retried(self) -> None:
        from fastapi import HTTPException
        from app.assessment import save_response
        from app.assessment_schemas import SaveResponseRequest
        import asyncio

        att_id = uuid4()
        bank_id = uuid4()
        q_id = uuid4()
        user = AuthUser(user_id=str(uuid4()), access_token="fake-test-token")
        calls: list[str] = []

        class _FakeAsyncClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

            async def request(self, method, url, **kwargs):
                calls.append(method)
                return httpx.Response(400, json={"code": "P0009", "message": "Attempt is not in progress"})

        async def _run():
            req = SaveResponseRequest(
                question_id=q_id,
                question_key="ei_01",
                bank_version_id=bank_id,
                value=3,
            )
            with patch("app.assessment.httpx.AsyncClient", _FakeAsyncClient), patch(
                "app.assessment.get_supabase_url", return_value="http://127.0.0.1:54321"
            ), patch("app.assessment._get_publishable_key", return_value="sb_test_key"):
                await save_response(att_id, req, user)

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(_run())
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertEqual(calls, ["POST"])


if __name__ == "__main__":
    unittest.main()
