# BreviWork MVP — Deployment Readiness Audit (Stage D1)

**Date:** 2026-12-27  
**Mode:** Read-only audit (no source, database, or infrastructure changes performed)  
**Target Architecture:** Frontend on **Vercel**, Backend on **Render**, Database & Auth on **Supabase Cloud** (`qrozuapuxtnnibvfcfux`, `ap-northeast-1`, PostgreSQL `17.12`)

---

## 1. Executive Summary

BreviWork's core application code, database schema, Row Level Security (RLS), and authentication boundaries are in strong shape and locally verified through C4.3.1. **However, the repository is NOT READY TO DEPLOY as-is** due to two concrete frontend deployment blockers:

1. **BLOCKER (Primary):** All **18 frontend API calls** use hardcoded relative `/api/...` paths with **no `VITE_API_BASE_URL`** support and **no Vercel rewrite rule**. On Vercel (a static Vite bundle with no Vite dev proxy), every `/api/*` request hits the frontend domain instead of the Render backend.
2. **BLOCKER:** **No `vercel.json` SPA fallback rewrite** exists, so direct navigation or browser refresh on client-side routes (`/tasks`, `/schedule`, `/assessment`, `/work-preferences`, etc.) will return HTTP `404` on Vercel.

**Verdict:** **`NOT READY TO DEPLOY`** *(becomes ready quickly once the two Vercel configuration blockers + Render start command / CORS / Supabase redirect URLs are set).*

---

## 2. Repository Integrity

| Finding | Status | Evidence | Impact | Recommended Action | Blocks MVP? |
|---|---|---|---|---|---|
| Active branch & uncommitted work | **WARNING** | Branch `main`; 12 modified files and 22+ untracked files/directories covering UI-1–UI-4, Phase A/B/C migrations, backend modules, frontend pages, and tests. | Deploying from GitHub on Vercel/Render will miss all uncommitted work until committed & pushed. | Review and commit all intended files to Git before connecting Vercel/Render. | **Yes** (operational prerequisite) |
| `.env` exclusion | **PASS** | `.gitignore:18-20` excludes `.env` and `.env.*` while keeping `.env.example`. | Local credentials are protected from accidental commit. | None. | No |
| Missing deployment manifests | **WARNING** | `vercel.json`, `frontend/vercel.json`, and `render.yaml` do not exist. | Hosting behavior relies entirely on manual dashboard settings. | Add `frontend/vercel.json` (required for SPA fallback) and optionally `render.yaml`. | Partial (`vercel.json` is a Blocker below) |
| Outdated `README.md` | **WARNING** | `README.md:1-50` still describes BreviWork as Phase 2 only ("Big Five Personality Assessment planned"). | Confuses reviewers/deployers about actual MVP features & env vars. | Update `README.md` after deployment config is finalized. | No |

---

## 3. Vercel Readiness (Frontend)

| Finding | Status | Evidence | Impact | Recommended Action | Blocks MVP? |
|---|---|---|---|---|---|
| **Relative `/api/...` calls without base URL** | **BLOCKER** | 18 calls across `frontend/src/lib/assessmentApi.ts` (lines 36, 48, 64, 79, 94, 113, 129, 144, 159), `schedulingApi.ts` (239, 258, 279, 300), `tasksApi.ts` (35, 48, 64, 79), and `workPreferencesApi.ts` (44). `frontend/src/vite-env.d.ts` defines only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. | Production static build has no Vite dev proxy (`vite.config.ts:17`); every API call fails against Vercel's origin. | Introduce a shared API base helper (`import.meta.env.VITE_API_BASE_URL ?? ''`) **or** add a Vercel `/api/*` rewrite pointing to Render. | **YES** |
| **Missing SPA fallback (`vercel.json`)** | **BLOCKER** | Neither `vercel.json` nor `frontend/vercel.json` exists. App uses `BrowserRouter` (`frontend/src/App.tsx`). | Refreshing or opening `/tasks`, `/schedule`, `/assessment`, `/work-preferences`, `/login`, or `/register` returns `404`. | Add `frontend/vercel.json` rewriting `/(.*)` → `/index.html` (excluding `/api/*` if proxying). | **YES** |
| Build command & output dir | **PASS** | `frontend/package.json:8` (`"build": "tsc && vite build"`). Verified `dist/` builds cleanly in C4.2 (`index-dLG7JR-N.js`, 125 modules, exit 0). | Standard Vercel Vite preset (`Root Directory: frontend`, `Output Directory: dist`). | Configure Vercel Root Directory to `frontend`. | No |
| Dependency lockfile | **PASS** | `frontend/package-lock.json` exists; `frontend/Dockerfile:6` runs `npm ci`. | Reproducible installs on Vercel. | None. | No |
| No secrets in frontend | **PASS** | Search of `frontend/src` found zero `service_role`, `localhost`, or `127.0.0.1` references. | Safe for public browser bundle. | None. | No |
| Node.js version | **WARNING** | `frontend/Dockerfile:1` uses `node:26-slim`; `frontend/package.json` has no `engines.node` field. | Vercel may default to Node 20/22 LTS unless specified (likely compatible with Vite 5, but unverified on Node 22). | Pin or verify Node LTS compatibility in `package.json` `engines` or Vercel settings. | No |
| Chunk size warning | **WARNING** | `vite build` reports `dist/assets/index-*.js` at ~`515 kB` (> 500 kB Rollup threshold). | Minor initial load overhead. | Optional route-level code splitting post-MVP. | No |

---

## 4. Render Readiness (Backend)

| Finding | Status | Evidence | Impact | Recommended Action | Blocks MVP? |
|---|---|---|---|---|---|
| **`backend/Dockerfile` uses `--reload` & hardcoded port `8000`** | **WARNING** | `backend/Dockerfile:12`: `CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]`. | `--reload` wastes memory/CPU in production, and Render injects dynamic `$PORT`. | Use a production Render Start Command (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`) without `--reload` (or update Dockerfile for prod via shell/exec). | Yes if deploying Dockerfile unmodified |
| Unpinned Python dependency ranges | **WARNING** | `backend/requirements.txt:1-4` uses `>=` (`fastapi>=0.115.0`, `uvicorn[standard]>=0.32.0`, `PyJWT[crypto]>=2.10.0`, `httpx>=0.27.0`) with no lockfile. | Fresh Render builds may pull incompatible newer major versions. | Pin exact tested versions or generate a lockfile before prod deploy. | No |
| Python `3.15.3` availability | **WARNING** | `backend/Dockerfile:1` specifies `python:3.15.3-slim`. | Render's native Python buildpack may not yet support 3.15.3; Docker runtime avoids buildpack mismatch. | Prefer **Render Docker runtime** (with fixed prod `CMD`) or verify native Python version support. | No |
| Health endpoint | **PASS** | `backend/app/main.py:31-33`: `GET /api/health` returns `{"status": "ok"}`. | Ready for Render Health Check Path (`/api/health`). | Set Render health check path to `/api/health`. | No |
| Host binding | **PASS** | Binds `0.0.0.0`. | Reachable by Render's reverse proxy. | Ensure start command binds `0.0.0.0:$PORT`. | No |
| CORS configuration | **PASS** | `backend/app/main.py:13-22` parses comma-separated `CORS_ORIGINS` (default `http://localhost:5173`). | Properly supports production Vercel origin(s) via env var. | Set `CORS_ORIGINS=https://<your-app>.vercel.app` on Render. | Operational prerequisite |
| JWT / JWKS & RLS forwarding | **PASS** | `backend/app/auth.py` validates `ES256`, `iss`, `aud="authenticated"`, `exp`, `sub` UUID using cached JWKS (`600s` TTL). All routers forward only `SUPABASE_PUBLISHABLE_KEY` + caller JWT. | Zero `service_role` dependency; RLS enforced end-to-end. | Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on Render. | No |
| Local filesystem assumptions | **PASS** | Backend is stateless; no local disk writes or SQLite files. | Safe on Render's ephemeral filesystem. | None. | No |

---

## 5. Supabase Production Readiness

Verified directly via read-only `supabase_mcp` `execute_sql` on `qrozuapuxtnnibvfcfux`:

| Finding | Status | Evidence | Impact | Recommended Action | Blocks MVP? |
|---|---|---|---|---|---|
| PostgreSQL & migrations | **PASS** | `PostgreSQL 17.12`; `supabase_migrations.schema_migrations` has all 3 expected migrations: `20261224115634` (`create_tasks_table`), `20261227062126` (`create_assessment_foundation`), `20261227161011` (`create_daily_schedules_and_progress`). | Zero pending migrations required for MVP. | None. | No |
| `daily_task_progress` DELETE hardening | **PASS** | `has_table_privilege('authenticated', 'public.daily_task_progress', 'DELETE') = false`, `anon = false`. | C4.3.1 hardening confirmed active on hosted DB. | Record `REVOKE DELETE` in repo docs/follow-up migration for parity. | No |
| Private scoring schema isolation | **PASS** | `has_schema_privilege('anon'/'authenticated', 'assessment_private', 'USAGE') = false`. | Private scoring metadata cannot be read via PostgREST. | None. | No |
| Production data preservation | **PASS** | `auth_users = 1`, `tasks = 2`, `daily_schedules = 0`, `daily_task_progress = 0`, `attempts = 0`, `responses = 0`. | Real user data intact. | None. | No |
| Assessment bank state | **WARNING** | `breviwork-v1.0.0` (`bf22990b-557c-4ef8-8570-529c1df38e39`) is **`status = 'draft'`, `is_active = false`**. 3 disposable Phase A banks remain inactive (`is_active = false`). | Assessment UI works cleanly, **but users cannot start a new assessment** until `breviwork-v1.0.0` is published. | Publish `breviwork-v1.0.0` via `publish_assessment_bank` **only after explicit approval** (B4.2). | Depends on MVP scope |
| Supabase Auth Site URL & Redirect URLs | **NOT VERIFIED** | Not exposed via SQL inspection. | Email confirmation/password-reset links may redirect to `localhost` instead of Vercel. | Update Site URL & Additional Redirect URLs in Supabase Dashboard after Vercel URL is assigned. | Operational prerequisite |
| `REVOKE DELETE` repo migration parity | **WARNING** | C4.3.1 `REVOKE DELETE` was applied directly via SQL on hosted DB, not yet captured in a local migration file. | A fresh DB rebuilt purely from `supabase/migrations/` relies on RLS (still safe) rather than matching hosted grant state. | Optional tiny migration/doc note when committing. | No |

---

## 6. Feature Readiness

| Module | Status | Notes |
|---|---|---|
| 1. Authentication & protected routes | **PASS** | Login, register, session persistence, logout, and protected routes all working. |
| 2. Task Management | **PASS** | Full CRUD, priority (`low`–`urgent`), status filter, RLS ownership verified. |
| 3. Personality Assessment | **WARNING** | Code, UI, API, scoring, concurrency verified locally; **blocked on hosted** until `breviwork-v1.0.0` is published (B4.2). |
| 4. Work Preference Analysis | **PASS** | Fully functional; shows honest empty state until user completes an assessment. |
| 5. Scheduling Engine | **PASS** | Deterministic C3 engine, explicit availability, priority preservation, `wp_05`/`wp_06`/`wp_08` honestly unapplied. |
| 6. Schedule Presentation & Persistence | **PASS** | Saved snapshots, date navigation, history, and Dashboard summary live-verified locally (C4.2). |
| 7. Daily Progress Tracking | **PASS** | Atomic RPC, `in_progress`, `completed`, `skipped`, reopen history, overrun display, deleted-task snapshot, consistent metrics verified. |
| 8. Dashboard | **PASS** | Live task stats + today's saved schedule summary matching SchedulePage metric definitions. |

---

## 7. Security Findings

| Finding | Status | Evidence | Impact | Recommended Action |
|---|---|---|---|---|
| Secret / `service_role` exposure | **PASS** | Zero `service_role` keys in frontend or backend. | RLS cannot be bypassed by app servers or clients. | Keep only `SUPABASE_PUBLISHABLE_KEY` in Render & Vercel. |
| JWT & RLS boundaries | **PASS** | Strict `ES256` JWKS verification (`backend/app/auth.py`); RLS enabled on all public tables. | Strong per-user isolation. | None. |
| `CORS_ORIGINS` wildcards | **PASS** | Explicit comma-separated allowlist (`backend/app/main.py:13-22`), never `*`. | Prevents arbitrary cross-origin credentialed requests. | Set exact Vercel URL(s) in production. |
| Rate limiting / abuse protection | **WARNING** | No app-level rate limiting middleware in FastAPI (`main.py`). | Public `/api/*` endpoints rely only on platform/Supabase limits. | Acceptable for FYP MVP; consider Render/Cloudflare or SlowAPI post-MVP. |
| API error leakage | **PASS** | `tasks.py` and `assessment.py` map DB errors cleanly without stack traces or SQL dumps. | Low leakage risk. | None. |
| Dependency vulnerabilities | **NOT VERIFIED** | `npm audit` / `pip-audit` not run in this read-only audit to avoid network/tooling overhead. | Unknown transitive CVEs. | Run `npm audit --omit=dev` locally before launch. |
| Backups & recovery | **WARNING** | Local pre-Phase-A and pre-C4.1 JSON snapshots exist in scratch; Supabase Free tier has no automated PITR. | Limited rollback window on hosted free tier. | Export periodic manual backups during demo/evaluation. |

---

## 8. Hosting Costs & Limitations

| Service | Tier | Est. Cost | Key Constraints |
|---|---|---:|---|
| **Vercel** | Hobby (Free) | \$0 / mo | Non-commercial FYP use; static Vite build + SPA rewrites; generous bandwidth. |
| **Render** | Free Web Service | \$0 / mo | **Sleeps after ~15 min of inactivity** → 30–60s cold start on first API request; ephemeral disk (fine for stateless FastAPI). |
| **Render** | Starter (optional) | ~\$7 / mo | Always-on (eliminates cold starts for smoother FYP demos). |
| **Supabase** | Free (existing) | \$0 / mo | Project pauses after 7 days of inactivity; no automated PITR backups. |

**Minimum recurring MVP cost:** **\$0/month** (with Render cold-start caveat; **~\$7/month** if always-on backend is desired for live demos).

---

## 9. Deployment Blockers

1. **BLOCKER-1 (Primary):** Frontend makes 18 relative `/api/...` calls with no `VITE_API_BASE_URL` or Vercel rewrite proxy — API calls will fail completely on Vercel.
2. **BLOCKER-2:** Missing `frontend/vercel.json` SPA rewrite — direct navigation or refresh on any client-side route will return `404`.
3. **Operational Prerequisite:** Uncommitted local changes on `main` must be committed and pushed to GitHub before Vercel/Render can build them.
4. **Operational Prerequisite:** Render must override `backend/Dockerfile`'s dev `CMD` (`--reload`, fixed port `8000`) with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
5. **Operational Prerequisite:** Configure `CORS_ORIGINS` on Render and Site URL / Redirect URLs in Supabase Auth once Vercel URL is known.

---

## 10. Recommended Fix Order

1. **Fix BLOCKER-1:** Add a single `apiUrl(path)` helper reading `import.meta.env.VITE_API_BASE_URL ?? ''` across `assessmentApi.ts`, `schedulingApi.ts`, `tasksApi.ts`, and `workPreferencesApi.ts` (and type it in `vite-env.d.ts` + `.env.example`). *(Alternately, proxy `/api/:path*` via `vercel.json` to Render.)*
2. **Fix BLOCKER-2:** Add `frontend/vercel.json` with SPA rewrite `/(.*)` → `/index.html`.
3. **Fix Render production command:** Remove `--reload` and honor `$PORT` (or add a `render.yaml` / `Dockerfile` prod entrypoint).
4. **Pin backend versions:** Pin exact versions in `backend/requirements.txt`.
5. **Commit & push** the reviewed working tree (user-performed).
6. **Deploy** Render backend → set `VITE_API_BASE_URL` & deploy Vercel frontend → set `CORS_ORIGINS` on Render and Auth Redirect URLs in Supabase.
7. **Approve B4.2** separately if `breviwork-v1.0.0` should be live for the MVP demo.

---

## 11. Final Deployment Readiness Verdict

**`NOT READY TO DEPLOY`** — solely due to **BLOCKER-1** (relative `/api/...` calls without `VITE_API_BASE_URL`/proxy) and **BLOCKER-2** (missing `frontend/vercel.json` SPA rewrite), plus uncommitted changes and Render's dev `--reload` start command. Once those small configuration fixes are applied, the MVP is ready to deploy on Vercel + Render + existing Supabase Cloud.
