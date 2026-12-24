# Database

BreviWork uses Supabase cloud-hosted PostgreSQL for task persistence. Schema changes are tracked as SQL migrations under `supabase/migrations/`.

## Current Migration

- [`supabase/migrations/20261224172607_create_tasks_table.sql`](../supabase/migrations/20261224172607_create_tasks_table.sql) — creates `public.tasks`, the `updated_at` trigger, indexes, grants, and Row Level Security policies.

## Table: `public.tasks`

| Column | Type | Nullable | Default | Constraints |
| --- | --- | --- | --- | --- |
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key |
| `user_id` | `uuid` | No | `auth.uid()` | Foreign key to `auth.users(id) on delete cascade` |
| `title` | `text` | No | — | `char_length(btrim(title)) between 1 and 200` |
| `description` | `text` | Yes | `null` | `description is null or char_length(description) <= 2000` |
| `priority` | `text` | No | — | `priority in ('low', 'medium', 'high', 'urgent')` |
| `estimated_minutes` | `integer` | No | — | `estimated_minutes > 0 and estimated_minutes <= 14400` |
| `deadline` | `timestamptz` | Yes | `null` | — |
| `status` | `text` | No | `'pending'` | `status in ('pending', 'completed')` |
| `created_at` | `timestamptz` | No | `now()` | — |
| `updated_at` | `timestamptz` | No | `now()` | Maintained by `trg_tasks_set_updated_at` |

## Trigger

- **`trg_tasks_set_updated_at`** (`BEFORE UPDATE` on `public.tasks`): executes `public.set_tasks_updated_at()` (`security invoker`, `set search_path = ''`) to keep `updated_at` set to `now()` on every row update.

## Indexes

- **`idx_tasks_user_status_created`** on `(user_id, status, created_at desc)` — supports listing and status-filtered queries scoped by user and ordered newest-first.
- **`idx_tasks_user_deadline`** on `(user_id, deadline asc) where deadline is not null` — partial index supporting future deadline-ordered queries.

## Privileges & Row Level Security (RLS)

Data API privileges are restricted so anonymous and public roles have no access:

- `revoke all on public.tasks from anon;`
- `revoke all on public.tasks from public;`
- `grant select, insert, update, delete on public.tasks to authenticated;`

RLS is enabled on `public.tasks` with four policies for the `authenticated` role:

| Policy Name | Operation | Rule |
| --- | --- | --- |
| `Users can view own tasks` | `SELECT` | `using ((select auth.uid()) = user_id)` |
| `Users can create own tasks` | `INSERT` | `with check ((select auth.uid()) = user_id)` |
| `Users can update own tasks` | `UPDATE` | `using ((select auth.uid()) = user_id)` and `with check ((select auth.uid()) = user_id)` |
| `Users can delete own tasks` | `DELETE` | `using ((select auth.uid()) = user_id)` |

Wrapping `auth.uid()` in `(select auth.uid())` allows PostgreSQL to evaluate the caller's ID once per statement rather than per row.

## Applying Migrations

Apply `supabase/migrations/20261224172607_create_tasks_table.sql` to your Supabase project using either:

- **Supabase SQL Editor:** Paste and run the contents of the migration file in the Supabase Dashboard.
- **Supabase CLI:** Link your project and run `supabase db push` from the repository root (ensure migration history stays in sync with your remote project).

Do not alter an already-applied migration in place; add a new timestamped migration file for future schema changes.
