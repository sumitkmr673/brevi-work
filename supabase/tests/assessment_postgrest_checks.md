# Phase A — Verification & PostgREST Checklist

Run checks **only after** explicit approval to apply `supabase/migrations/20261226182120_create_assessment_foundation.sql`.

---

## 0. Environment Prerequisites

A **plain PostgreSQL 17 instance is NOT sufficient** to run the migration or test suite directly unless Supabase-compatible auth objects, roles, and JWT behavior are bootstrapped:
- `auth` schema, `auth.users` table, and `auth.uid()` function.
- `anon` and `authenticated` roles with Supabase-compatible JWT claim lookup (`request.jwt.claims`).
- `postgres` administrative role with `CREATEROLE` semantics matching PostgreSQL 16/17.

**Recommended test environment:** A **disposable local Supabase environment** (`supabase start` with Docker), never the existing BreviWork Supabase Cloud project (`qrozuapuxtnnibvfcfux`).

---

## A. Locally Verifiable Checks (Disposable Local Supabase Instance)

1. Apply `supabase/migrations/20261226182120_create_assessment_foundation.sql` to a fresh disposable local Supabase database.
2. Execute `supabase/tests/assessment_foundation_sql_tests.sql` (wrapped in `BEGIN ... ROLLBACK`):
   - Role flags, `assessment_private.current_user_id()` wrapper contract (owned by `postgres`, `SECURITY DEFINER`, `STABLE`, `search_path = ''`, `EXECUTE` granted only to `assessment_owner`, no `auth` `USAGE`, no `auth.users` `SELECT`), strict membership allowlist, and exact 6 function signatures.
   - Orphan question bank rejection (`P0001`), invalid `target_pole` (`23514`), published-bank immutability (`42501` / `P0009`).
   - `anon` denial (`42501`).
   - `authenticated` column-level `INSERT` denial (`id`, `user_id`, `carried_from_attempt_id`, `answered_at`) and `UPDATE` denial (`carried_from_attempt_id`, `answered_at`) — all `42501`.
   - Legitimate client `INSERT` omitting `user_id` (`DEFAULT auth.uid()`).
   - Initial start, `NULL p_version` (`23514`), active replacement (`P0010` / `P0011` / exact match), `last_question_key` (`23514`), Extended-only rejection (`23514`), incomplete/complete/double-complete (`P0009`), completed-response mutation denial (with post-attempt check confirming `value` remains `4`), upgrade carry-over (38/40 excluding `wording_version` & `scoring_version` bumps), Extended retake replacement, cross-user isolation, and pre-rollback final state assertions (attempt counts, response totals, active bank flags).
3. Execute `supabase/tests/assessment_unsafe_member_negative_test.sql` (wrapped in `BEGIN ... ROLLBACK` with savepoints):
   - Exercises the real `assessment_private.assert_assessment_owner_state()` and `assessment_private.assert_assessment_function_ownership()` validators against unexpected direct members, `SET TRUE`, `INHERIT TRUE`, `ADMIN OPTION`, wrong expected member, and wrong function owner.
   - Reruns `assert_assessment_owner_state(current_user)` after every savepoint rollback and `assert_assessment_function_ownership()` after `sp_fn_owner` rollback.
4. **Fail-closed migration precondition tests** (each on its own fresh disposable DB, NOT the already-migrated DB):
   - **Existing role:** Run `CREATE ROLE assessment_owner NOLOGIN;`, then execute `20261226182120_create_assessment_foundation.sql`. Expected: SQLSTATE `42501` (`Role assessment_owner already exists...`), and the pre-existing role is untouched.
   - **Existing schema:** On a second fresh DB, run `CREATE SCHEMA assessment_private;`, then execute `20261226182120_create_assessment_foundation.sql`. Expected: SQLSTATE `42501` (`Schema assessment_private already exists...`), and the pre-existing schema is untouched.

---

## B. Reproducible Two-Session Concurrency Tests

Run using **two separate `psql` connections** (Session 1 and Session 2) against the disposable local Supabase database with a published bank and test user JWT (`SET ROLE authenticated; SELECT set_config('request.jwt.claims', '{"sub":"<USER_A_UUID>","role":"authenticated","aud":"authenticated"}', false);`).

### 1. Simultaneous Initial Attempt Creation
- **Session 1:** `BEGIN; SELECT public.start_assessment_attempt('standard');` (hold transaction open).
- **Session 2:** `SELECT public.start_assessment_attempt('standard');` (blocks on per-user `pg_advisory_xact_lock`).
- **Session 1:** `COMMIT;`.
- **Expected:** Session 1 succeeds and creates the attempt; Session 2 unblocks and fails with `P0010` (active attempt already exists). Zero duplicate `in_progress` rows and no uncontrolled `23505`.

### 2. Simultaneous Extended Upgrade
- Precondition: User A has one `completed` Standard attempt and no `in_progress` attempt.
- **Session 1:** `BEGIN; SELECT public.start_extended_upgrade();` (hold transaction open).
- **Session 2:** `SELECT public.start_extended_upgrade();` (blocks on per-user `pg_advisory_xact_lock`).
- **Session 1:** `COMMIT;`.
- **Expected:** Session 1 succeeds and creates the Extended upgrade attempt; Session 2 unblocks and fails with `P0010`.

### 3. Response `INSERT` Racing with `complete_assessment_attempt`
- Precondition: User A has an `in_progress` Standard attempt with all 40 questions answered (test updating an existing row or inserting a valid question after deleting one before starting).
- **Session 1:** `BEGIN; SELECT public.complete_assessment_attempt('<ATTEMPT_ID>');` (acquires `FOR UPDATE` on the attempt row; hold open).
- **Session 2:** `INSERT INTO public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value) VALUES (...);` (blocks on `FOR SHARE` attempt lock in `trg_guard_assessment_response`).
- **Session 1:** `COMMIT;`.
- **Expected:** Session 1 completes the attempt (`completed = true`); Session 2 unblocks, observes `status = 'completed'`, and fails with `P0009` (no response written after completion).
- **Reverse order check:** Start Session 2's `INSERT` inside `BEGIN;` first (acquires `FOR SHARE`), then call `complete_assessment_attempt` in Session 1 (blocks on `FOR UPDATE`). Commit Session 2; Session 1 unblocks and observes the committed response before validating completion.

### 4. Concurrent Bank Publication
- Precondition: Two valid draft banks (`v_bank_a`, `v_bank_b`).
- **Session 1 (admin):** `BEGIN; SELECT public.publish_assessment_bank('<BANK_A_ID>');` (acquires global `pg_advisory_xact_lock`; hold open).
- **Session 2 (admin):** `SELECT public.publish_assessment_bank('<BANK_B_ID>');` (blocks on global advisory lock).
- **Session 1:** `COMMIT;`.
- **Expected:** Session 1 publishes and activates `BANK_A`; Session 2 unblocks, deactivates `BANK_A`, and publishes/activates `BANK_B`. Exactly **one** bank has `is_active = true` at every committed state.

---

## C. Supabase Cloud Prerequisite Checks (Not Yet Verified)

None of the following can be confirmed until tested against the actual Supabase Cloud environment:

1. **Create dedicated owner role:** Confirm `postgres` can run `CREATE ROLE assessment_owner NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOSUPERUSER NOBYPASSRLS;`.
2. **Role membership & options:** Confirm `pg_auth_members` for `assessment_owner` contains **only** `current_user` with `admin_option = true`, `inherit_option = false`, `set_option = false` (no extra Supabase-managed member auto-added), and that `GRANT ... WITH SET TRUE, INHERIT FALSE` and `REVOKE SET OPTION FOR ...` succeed.
3. **Exact function ownership:** Confirm all 6 signatures in `assessment_private.assert_assessment_function_ownership()` transfer cleanly to `assessment_owner`.
4. **Schema ownership & grants:** Confirm `CREATE SCHEMA assessment_private;` succeeds and touches no existing `private` schema or unrelated objects.
5. **Identity wrapper isolation:** Confirm `assessment_private.current_user_id()` remains owned by `postgres`, is executable only by `assessment_owner` (not `PUBLIC`/`anon`/`authenticated`), and `assessment_owner` has zero `USAGE` on `auth` and zero `SELECT` on `auth.users`.
6. **RLS behavior under function owner:** Confirm `assessment_owner` (with `NOBYPASSRLS`) evaluates caller identity via `assessment_private.current_user_id()` correctly inside `SECURITY DEFINER` RPCs for both User A and User B.
7. **PostgREST exposure of `public` tables:** Confirm `assessment_bank_versions`, `assessment_questions`, `assessment_attempts`, and `assessment_responses` respect RLS via `/rest/v1/...`.
8. **Dedicated `assessment_private` schema NOT exposed:** Confirm in Dashboard → Data API settings that `assessment_private` is excluded, and `GET /rest/v1/assessment_question_scoring` with `$USER_A_JWT` returns `404` / `401` / `403`.
9. **Authenticated response `INSERT` restrictions:** Confirm `POST /rest/v1/assessment_responses` including `user_id`, `id`, `carried_from_attempt_id`, or `answered_at` returns `403` / `42501`, while supplying only `(attempt_id, bank_version_id, question_id, question_key, value)` succeeds on an `in_progress` attempt.
10. **Lifecycle RPC execution permissions:**
    - `POST /rest/v1/rpc/publish_assessment_bank` with `$USER_A_JWT` or `anon` → `403` / `404` / `42501`.
    - `POST /rest/v1/rpc/start_assessment_attempt`, `complete_assessment_attempt`, `abandon_assessment_attempt`, `start_extended_upgrade`, `start_extended_retake` with `anon` → `403` / `401` / `42501`.
    - Cross-user `p_replace_attempt_id` → `409` / `P0011`.
    - Run Supabase `get_advisors` (`security` and `performance`) after applying.
