# BreviWork MVP — Deployment Preparation (Stage D2)

**Date:** 2026-12-27  
**Target Stack:** Frontend on **Vercel**, Backend on **Render**, Database & Auth on **Supabase Cloud** (`qrozuapuxtnnibvfcfux`)

---

## 1. Changes Implemented

### Shared Frontend API URL Helper
- Created [`frontend/src/lib/apiConfig.ts`](../../frontend/src/lib/apiConfig.ts) exporting `API_BASE_URL` and `apiUrl(path)`:
  - Trims whitespace and strips trailing slashes (`replace(/\/+$/, '')`).
  - Defaults to `""` when `VITE_API_BASE_URL` is unset/empty so local development continues to use the Vite `/api` proxy unchanged.
  - Never hardcodes any production or `localhost` URL.
- Updated **all 18 API calls** to use `apiUrl(...)`:
  - `frontend/src/lib/assessmentApi.ts` — 9 calls
  - `frontend/src/lib/schedulingApi.ts` — 4 calls
  - `frontend/src/lib/tasksApi.ts` — 4 calls
  - `frontend/src/lib/workPreferencesApi.ts` — 1 call
- Added `readonly VITE_API_BASE_URL?: string;` to `frontend/src/vite-env.d.ts`.
- Documented `VITE_API_BASE_URL=` in `frontend/.env.example`.

### Vercel SPA Fallback Configuration
- Created [`frontend/vercel.json`](../../frontend/vercel.json):
  ```json
  {
    "rewrites": [
      {
        "source": "/((?!assets/|favicon\\.ico|robots\\.txt|.*\\..*).*)",
        "destination": "/index.html"
      }
    ]
  }
  ```
- Supports direct navigation and browser refresh for `/`, `/tasks`, `/schedule`, `/assessment`, `/work-preferences`, `/login`, and `/register`.
- Excludes static assets (`assets/*`, `favicon.ico`, `robots.txt`, and dotted filenames) so assets resolve normally.
- **No `/api/*` proxy:** The frontend talks directly to the Render backend via `VITE_API_BASE_URL`.

### Render Production Start Configuration
Preserved `backend/Dockerfile` unchanged for local Docker development (`--reload`, port `8000`).  
When creating the Render Web Service:
- **Runtime:** Docker (recommended for Python `3.15.3` consistency)
- **Root Directory:** `backend`
- **Start / Docker Command override (no `--reload`, dynamic `$PORT`):**
  ```sh
  sh -c "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"
  ```
- **Health Check Path:** `/api/health`

---

## 2. Production Environment Variables (Placeholders Only)

### Render (Backend)
| Variable | Example / Placeholder | Purpose |
|---|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | JWT issuer, JWKS endpoint, and PostgREST base URL |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_<...>` | Sent as `apikey` alongside the user's JWT (RLS enforced) |
| `CORS_ORIGINS` | `https://<your-frontend>.vercel.app` | Comma-separated allowed browser origins (no wildcards) |

### Vercel (Frontend — Root Directory: `frontend`)
| Variable | Example / Placeholder | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `https://<your-backend>.onrender.com` | Public Render backend origin (no trailing slash needed) |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` | Supabase project URL for Auth client |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_<...>` | Public Supabase publishable key |

---

## 3. Verification Results

| Check | Result |
|---|---|
| All 18 API calls use `apiUrl()` | **PASS** — `apiUrl() call count: 18`, `raw /api/ fetch hits: []` |
| `apiUrl()` empty & trailing-slash unit tests | **PASS** — `'' + '/api/tasks' → '/api/tasks'`, `'https://breviwork-api.onrender.com///' + '/api/tasks' → 'https://breviwork-api.onrender.com/api/tasks'` |
| Frontend TypeScript check & Vite build | **PASS** — `tsc && vite build` exited `0` (`126` modules, `dist/assets/index-BXg_-8Rx.js 515.92 kB`, `15.47s`) |
| Backend regression suite (38 tests) | **PASS** — `test_assessment`, `test_work_preferences`, `test_scheduling`, `test_daily_progress` (`38 passed, 0 failed`, `1.860s`) |
| Local Docker dev stack unchanged | **PASS** — `http://127.0.0.1:5173/` → `200`, `http://127.0.0.1:8000/api/health` → `200` (`{"status":"ok"}`) |

---

## 4. Remaining Deployment Prerequisites

1. **Commit and push** the working tree to GitHub before connecting Render and Vercel.
2. **Deploy Render backend first** using the start command and env vars above; verify `GET https://<render-url>/api/health` returns `{"status":"ok"}`.
3. **Deploy Vercel frontend** with Root Directory `frontend`, Build Command `npm run build`, Output Directory `dist`, and the three `VITE_*` variables.
4. **Update `CORS_ORIGINS` on Render** to the exact deployed Vercel URL (`https://<your-app>.vercel.app`).
5. **Update Supabase Auth URL Configuration** (Dashboard → Authentication → URL Configuration): set **Site URL** and **Additional Redirect URLs** to the Vercel URL.
6. **Optional (separate approval required):** Publish `breviwork-v1.0.0` (Phase B4.2) so users can start new personality assessments on the hosted environment.
7. **Post-deploy smoke check:** Test registration/login, task CRUD, schedule generation/persistence, progress updates, Work Preferences, and direct URL refreshes (`/tasks`, `/schedule`, `/assessment`, `/work-preferences`).
