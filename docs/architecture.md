# Architecture

This document describes the current Phase 2 architecture of BreviWork. Planned modules (personality assessment, work preference analysis, scheduling engine, workload analysis, and reporting) are not yet part of the codebase.

## High-Level Diagram

```mermaid
flowchart LR
    Browser["Browser (React + TypeScript)"]
    Vite["Frontend Container (Vite Dev Server :5173)"]
    API["Backend Container (FastAPI :8000)"]
    SupaAuth["Supabase Auth (JWKS + Sessions)"]
    SupaREST["Supabase PostgREST (/rest/v1/tasks)"]
    PG["PostgreSQL (public.tasks + RLS)"]

    Browser -- "Loads UI & /api/*" --> Vite
    Vite -- "Proxies /api/* to VITE_API_PROXY_TARGET" --> API
    Browser -- "Sign up / Sign in / Refresh / Sign out" --> SupaAuth
    API -- "Fetches ES256 public keys (cached 600s)" --> SupaAuth
    API -- "Forwards apikey + user Bearer JWT" --> SupaREST
    SupaREST -- "Enforces RLS via auth.uid()" --> PG
```

## Component Responsibilities

### Frontend (`frontend/`)

- **Routing & Guards:** `src/App.tsx` defines `/login`, `/register`, and the protected `/` route wrapped in `src/components/ProtectedRoute.tsx`.
- **Auth State:** `src/context/AuthContext.tsx` wraps `@supabase/supabase-js` (`src/lib/supabase.ts`), managing session hydration, `onAuthStateChange` updates, sign-in, sign-up (including email-confirmation detection), and sign-out.
- **API Client:** `src/lib/tasksApi.ts` sends requests to relative `/api/tasks` paths with `Authorization: Bearer <access_token>`.
- **UI Components:** `src/pages/HomePage.tsx` handles status filtering and coordinates CRUD actions; `src/components/TaskForm.tsx` and `src/components/TaskItem.tsx` handle task creation, editing, completion toggling, and deletion.

### Backend (`backend/`)

- **App Entry & Middleware:** `app/main.py` initializes the FastAPI application, configures CORS from `CORS_ORIGINS`, mounts the tasks router, and exposes `/`, `/api/health`, and `/api/me`.
- **Authentication:** `app/auth.py` validates incoming Bearer tokens against Supabase's JWKS endpoint (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`). Only `ES256` tokens with valid `exp`, `iss`, `aud` (`authenticated`), and UUID `sub` claims are accepted. Signing keys are cached for 600 seconds via `PyJWKClient`.
- **Validation Schemas:** `app/schemas.py` defines strict Pydantic models (`extra="forbid"`) for `TaskCreate`, `TaskUpdate`, and `TaskResponse`, mirroring database constraints (trimmed non-empty titles, description length, priority enum, duration bounds, and status enum).
- **Task Endpoints:** `app/tasks.py` exposes CRUD routes under `/api/tasks`. Each request calls Supabase PostgREST using `httpx.AsyncClient` with a 10-second timeout, forwarding both `SUPABASE_PUBLISHABLE_KEY` (`apikey` header) and the caller's verified access token (`Authorization: Bearer ...`).

### Supabase (Cloud-Hosted)

- **Supabase Auth:** Manages user accounts, password authentication, session tokens, and publishes ES256 public keys via JWKS.
- **PostgreSQL & PostgREST:** Stores task data in `public.tasks` and enforces ownership via Row Level Security (see [database.md](database.md)).

## Request & Security Flow

1. **Authentication:** The browser authenticates directly with Supabase Auth using the publishable key. Supabase returns a session containing a JWT access token.
2. **API Request:** The frontend calls `/api/tasks...` with the JWT in the `Authorization` header. In local development, Vite proxies `/api` requests to the backend container (`http://backend:8000`).
3. **JWT Verification:** FastAPI verifies the JWT signature, algorithm (`ES256`), expiration, issuer, audience, and UUID subject claim. Invalid or missing tokens return `401 Unauthorized`.
4. **Database Enforcement:** FastAPI forwards the request to Supabase PostgREST with the publishable key and the user's JWT. On `POST`, `user_id` is intentionally omitted so PostgreSQL populates `default auth.uid()`.
5. **Defense in Depth:** Because no `service_role` or secret key is used, PostgreSQL RLS policies independently enforce that users can only read, create, update, or delete their own rows.
