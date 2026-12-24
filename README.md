# BreviWork

Final year project: **Personalized Adaptive Workload Management System**.

BreviWork is a web application designed to help users capture, prioritize, and track their tasks, laying the foundation for future adaptive scheduling and workload management features. The repository currently contains the completed **Phase 2** foundation: Supabase authentication, protected routing, FastAPI JWT verification, and Row Level Security (RLS)-backed task management.

> **Status note:** BreviWork is an active development project. No production-readiness or deployment claims are made at this stage.

## Current Implementation Status

### Implemented

- Supabase Authentication: registration, login, session persistence (with auto-refresh), and logout.
- Protected frontend routes (`/`) redirecting unauthenticated users to `/login`.
- FastAPI JWT verification using Supabase JWKS (`ES256`, cached keys).
- Task CRUD: create, view, edit, delete, and mark completed/pending.
- Task priority management (`low`, `medium`, `high`, `urgent`).
- Task status filtering (`all`, `pending`, `completed`).
- Supabase PostgreSQL task storage via PostgREST.
- PostgreSQL Row Level Security (RLS) enforcing per-user row ownership.
- Docker Compose local development environment.

**Manually verified:**

- Authentication flow (registration, login, session persistence, logout).
- Authenticated task CRUD operations.
- Task persistence across browser refreshes.
- Task ownership isolation and database RLS behavior.

### Partially Implemented

- None currently. (See [Known Limitations and Planned Features](#known-limitations-and-planned-features) for behaviors intentionally deferred to later phases.)

### Planned (Not Implemented Yet)

- Work Preference Analysis.
- Big Five Personality Assessment.
- Scheduling Engine.
- Schedule Presentation beyond basic task management.
- Workload / time-pressure analysis.
- Reports and Insights.

## Technology Stack & Architecture

- **Frontend:** React 18, TypeScript, Vite 5, Tailwind CSS, React Router, `@supabase/supabase-js` (containerized with `node:26-slim`).
- **Backend:** Python (`python:3.15.3-slim`), FastAPI, Uvicorn, PyJWT (with `cryptography`), HTTPX.
- **Database & Auth:** Supabase cloud-hosted PostgreSQL and Supabase Auth (PostgREST + JWKS).
- **Local Orchestration:** Docker Compose (v2) with a shared `breviwork-net` bridge network.

For component responsibilities, request/data flow, and security boundaries, see [docs/architecture.md](docs/architecture.md).

## Project Structure

```text
brevi-work/
├── docker-compose.yml
├── docs/
│   ├── architecture.md
│   ├── database.md
│   └── development.md
├── frontend/                  # React + TypeScript + Vite + Tailwind CSS
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── .env.example
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── components/        # ProtectedRoute, TaskForm, TaskItem
│       ├── context/           # AuthContext
│       ├── lib/               # supabase client, tasksApi wrapper
│       ├── pages/             # HomePage, LoginPage, RegisterPage
│       └── types/             # Task TypeScript types
├── backend/                   # Python 3.15.3 + FastAPI
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── .env.example
│   ├── requirements.txt
│   └── app/
│       ├── __init__.py
│       ├── auth.py            # JWKS-based JWT verification
│       ├── main.py            # FastAPI app, CORS, health & /api/me routes
│       ├── schemas.py         # Pydantic task request/response models
│       └── tasks.py           # /api/tasks CRUD endpoints via PostgREST
├── supabase/
│   └── migrations/
│       └── 20261224172607_create_tasks_table.sql
├── .gitignore
└── README.md
```

## Prerequisites

- **Docker Desktop** with Docker Compose v2.
- A **Supabase cloud project** with Auth and PostgreSQL enabled.

## Local Development Setup (Docker Compose)

1. **Create local environment files** from the templates:

   ```powershell
   Copy-Item backend/.env.example backend/.env
   Copy-Item frontend/.env.example frontend/.env
   ```

2. **Fill in your Supabase project values** in both `.env` files (see [Environment Variables](#environment-variables) below).

3. **Build and start the stack** from the repository root:

   ```powershell
   docker compose config
   docker compose build
   docker compose up -d
   ```

4. **Verify the running services:**

   - Frontend: http://localhost:5173/
   - Backend API root: http://localhost:8000/
   - Backend health check: http://localhost:8000/api/health
   - Interactive API docs (Swagger UI): http://localhost:8000/docs

For detailed development notes (Vite `/api` proxy, Windows Docker bind-mount polling, common commands, and troubleshooting), see [docs/development.md](docs/development.md).

## Environment Variables

Local `.env` files are excluded from Git and Docker images via `.gitignore` and `.dockerignore`. Never commit `.env` files or place Supabase `service_role` / secret keys in either service.

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `CORS_ORIGINS` | No (default `http://localhost:5173`) | Comma-separated list of allowed browser origins for CORS. |
| `SUPABASE_URL` | Yes | Supabase project URL (`https://<project-ref>.supabase.co`). Used for JWT issuer, JWKS URL, and PostgREST API. |
| `SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key (`sb_publishable_...`). Sent as `apikey` alongside the user's JWT so RLS remains enforced. |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Yes | Supabase project URL (`https://<project-ref>.supabase.co`). |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable key (`sb_publishable_...`). |
| `VITE_API_PROXY_TARGET` | No (default `http://localhost:8000`) | Target used by the Vite `/api` dev proxy. Set to `http://backend:8000` in `docker-compose.yml`. |

## Supabase Project Configuration

- Create a Supabase project and obtain its **Project URL** and **publishable key** (`sb_publishable_...`).
- Ensure **ES256** asymmetric JWT signing is active in Supabase Auth (the backend verifies tokens exclusively against `ES256` keys from `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`).
- Apply the SQL migration in `supabase/migrations/20261224172607_create_tasks_table.sql` to create `public.tasks`, its trigger, indexes, privileges, and RLS policies.
- Configure email/password authentication (note: if email confirmation is enabled in Supabase, newly registered users must confirm their email before signing in; the registration UI handles this state).

## Authentication & Task Management Workflows

- **Authentication:** Users register at `/register` or sign in at `/login` via Supabase Auth. Sessions are persisted in browser storage with automatic token refresh. Signing out clears the session and returns the user to `/login`.
- **Protected Access:** The root task view (`/`) is wrapped in `ProtectedRoute`, redirecting unauthenticated visitors to `/login`.
- **Task Management:** Authenticated users can create tasks (title, optional description, priority, estimated duration in minutes, optional deadline), view their tasks ordered newest-first, filter by status (`all`, `pending`, `completed`), edit task details, toggle completion status, and delete tasks. All task API calls attach the user's Supabase access token as a `Bearer` token.

## API Endpoints

All `/api/tasks` endpoints and `/api/me` require an `Authorization: Bearer <access_token>` header verified against Supabase JWKS.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/` | No | Returns a simple API running status message. |
| `GET` | `/api/health` | No | Health check returning `{"status": "ok"}`. |
| `GET` | `/api/me` | Bearer JWT | Returns the authenticated user's `user_id` (`sub` claim). |
| `GET` | `/api/tasks` | Bearer JWT | Lists the current user's tasks ordered by `created_at` descending. Optional query param: `?status=pending\|completed`. |
| `GET` | `/api/tasks/{task_id}` | Bearer JWT | Returns a single task owned by the current user (`404` if not found or not owned). |
| `POST` | `/api/tasks` | Bearer JWT | Creates a task (`201`). `user_id` is omitted from the insert payload so PostgreSQL sets `default auth.uid()`. |
| `PATCH` | `/api/tasks/{task_id}` | Bearer JWT | Partially updates a task owned by the current user (`422` if body is empty, `404` if not found). |
| `DELETE` | `/api/tasks/{task_id}` | Bearer JWT | Deletes a task owned by the current user (`204`, or `404` if not found). |

## Database Schema & RLS Security

Task records are stored in `public.tasks` with check constraints on title length, description length, priority (`low`, `medium`, `high`, `urgent`), estimated duration (`1`–`14400` minutes), and status (`pending`, `completed`).

Row Level Security is enabled with four policies restricting `select`, `insert`, `update`, and `delete` operations to rows where `(select auth.uid()) = user_id` for the `authenticated` role. Direct access from `anon` and `public` is revoked. The FastAPI backend forwards the caller's JWT and publishable key to PostgREST instead of using a privileged `service_role` key.

For full column definitions, constraints, trigger, indexes, and migration instructions, see [docs/database.md](docs/database.md).

## Known Limitations and Planned Features

- **Completed tasks can currently be edited.** A reopen-before-edit workflow may be introduced in a later phase.
- **No automatic scheduling or reprioritisation exists yet.** Tasks are ordered strictly by creation time (`created_at desc`).
- **No personality-based or work-preference-based personalisation exists yet.** Work Preference Analysis and the Big Five Personality Assessment are planned for future phases.
- **No workload/time-pressure analysis, schedule presentation, or reports/insights exist yet.**
- **No deployment or production-readiness configuration exists yet.** The current setup is intended solely for local development.

## Documentation

- [Architecture](docs/architecture.md) — high-level design, component responsibilities, and request/data flow.
- [Database](docs/database.md) — `public.tasks` schema, constraints, indexes, RLS policies, and migration guidance.
- [Development](docs/development.md) — Docker Compose setup, Vite proxy and polling notes, common commands, and troubleshooting.
