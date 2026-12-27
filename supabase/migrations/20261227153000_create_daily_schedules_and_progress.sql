-- BreviWork C4.1: Daily schedule snapshots, daily task progress tracking,
-- transition history preservation, RLS, and transactional progress RPC.
-- Preserves existing public.tasks schema and status check ('pending' | 'completed').
-- Does NOT modify Phase A assessment tables or seed data.

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table public.daily_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  schedule_date date not null,
  work_start text not null check (work_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  work_end text not null check (work_end ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  unavailable_blocks jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(unavailable_blocks) = 'array'),
  snapshot jsonb not null
    check (pg_catalog.jsonb_typeof(snapshot) = 'object'),
  generated_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint uq_daily_schedules_user_date unique (user_id, schedule_date),
  constraint chk_daily_schedules_hours_order check (work_end > work_start)
);

create index idx_daily_schedules_user_date_desc
  on public.daily_schedules (user_id, schedule_date desc);

create table public.daily_task_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  schedule_date date not null,
  -- task_id becomes NULL if the underlying task is deleted, preserving history.
  task_id uuid references public.tasks(id) on delete set null,
  -- source_task_id preserves the original task UUID so uniqueness holds even
  -- when task_id is NULL (avoiding PostgreSQL's nullable UNIQUE pitfall).
  source_task_id uuid not null,
  task_title_snapshot text not null
    check (pg_catalog.char_length(pg_catalog.btrim(task_title_snapshot)) between 1 and 200),
  planned_minutes integer
    check (planned_minutes is null or (planned_minutes > 0 and planned_minutes <= 14400)),
  status text not null default 'not_started'
    check (status in ('not_started', 'in_progress', 'completed', 'skipped')),
  actual_minutes integer
    check (actual_minutes is null or (actual_minutes > 0 and actual_minutes <= 14400)),
  started_at timestamptz,
  completed_at timestamptz,
  completed_outside_schedule boolean not null default false,
  -- Append-only lightweight transition log preserving prior completed_at events
  -- when a task is reopened, without introducing a full event-sourcing table.
  transition_history jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(transition_history) = 'array'),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint uq_daily_task_progress_user_date_source
    unique (user_id, schedule_date, source_task_id),
  constraint chk_progress_task_matches_source
    check (task_id is null or task_id = source_task_id),
  constraint chk_progress_completed_ts
    check ((status = 'completed') = (completed_at is not null))
);

create index idx_daily_task_progress_user_date
  on public.daily_task_progress (user_id, schedule_date desc);

-- ============================================================================
-- 2. UPDATED_AT TRIGGERS
-- ============================================================================

create or replace function public.set_schedule_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

create trigger trg_daily_schedules_set_updated_at
  before update on public.daily_schedules
  for each row
  execute function public.set_schedule_updated_at();

create trigger trg_daily_task_progress_set_updated_at
  before update on public.daily_task_progress
  for each row
  execute function public.set_schedule_updated_at();

-- ============================================================================
-- 3. GRANTS, REVOKES & ROW LEVEL SECURITY
-- ============================================================================

revoke all on public.daily_schedules from public, anon;
revoke all on public.daily_task_progress from public, anon;

grant select, insert, update, delete on public.daily_schedules to authenticated;
grant select, insert, update on public.daily_task_progress to authenticated;

alter table public.daily_schedules enable row level security;
alter table public.daily_task_progress enable row level security;

create policy "Users can view own daily schedules"
  on public.daily_schedules for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create own daily schedules"
  on public.daily_schedules for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own daily schedules"
  on public.daily_schedules for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own daily schedules"
  on public.daily_schedules for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can view own daily task progress"
  on public.daily_task_progress for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create own daily task progress"
  on public.daily_task_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own daily task progress"
  on public.daily_task_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. TRANSACTIONAL PROGRESS UPDATE RPC (SECURITY INVOKER — NO BYPASSRLS)
-- ============================================================================

create or replace function public.upsert_daily_task_progress(
  p_schedule_date date,
  p_task_id uuid,
  p_status text,
  p_actual_minutes integer default null,
  p_planned_minutes integer default null,
  p_completed_outside_schedule boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_task public.tasks;
  v_existing public.daily_task_progress;
  v_now timestamptz := pg_catalog.now();
  v_started_at timestamptz;
  v_completed_at timestamptz;
  v_actual_minutes integer;
  v_planned_minutes integer;
  v_outside boolean;
  v_history jsonb;
  v_event jsonb;
  v_saved public.daily_task_progress;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_schedule_date is null or p_task_id is null then
    raise exception 'schedule_date and task_id are required' using errcode = '22023';
  end if;

  if p_status is null or p_status not in ('not_started', 'in_progress', 'completed', 'skipped') then
    raise exception 'Invalid progress status' using errcode = '23514';
  end if;

  if p_actual_minutes is not null and (p_actual_minutes <= 0 or p_actual_minutes > 14400) then
    raise exception 'actual_minutes must be between 1 and 14400' using errcode = '23514';
  end if;

  if p_planned_minutes is not null and (p_planned_minutes <= 0 or p_planned_minutes > 14400) then
    raise exception 'planned_minutes must be between 1 and 14400' using errcode = '23514';
  end if;

  -- Serialize concurrent updates for the same (user, date, task).
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(
      'breviwork:daily_progress:' || v_user_id::text || ':' ||
      p_schedule_date::text || ':' || p_task_id::text
    )
  );

  -- Lock caller-owned task row (RLS enforces ownership).
  select t.* into v_task
  from public.tasks t
  where t.id = p_task_id
    and t.user_id = v_user_id
  for update;

  -- Load any existing progress row for this (user, date, source_task_id).
  select p.* into v_existing
  from public.daily_task_progress p
  where p.user_id = v_user_id
    and p.schedule_date = p_schedule_date
    and p.source_task_id = p_task_id
  for update;

  if v_task.id is null then
    if v_existing.id is not null then
      raise exception 'Task has been deleted; historical progress is read-only'
        using errcode = 'P0009';
    end if;
    raise exception 'Task not found' using errcode = 'P0002';
  end if;

  -- Determine timestamps without losing prior completion history on reopen.
  if p_status = 'in_progress' then
    v_started_at := coalesce(v_existing.started_at, v_now);
    v_completed_at := null;
  elsif p_status = 'completed' then
    v_started_at := coalesce(v_existing.started_at, v_now);
    if v_existing.id is not null and v_existing.status = 'completed' and v_existing.completed_at is not null then
      v_completed_at := v_existing.completed_at;
    else
      v_completed_at := v_now;
    end if;
  else
    -- not_started or skipped
    v_started_at := case when p_status = 'not_started' then v_existing.started_at else v_existing.started_at end;
    v_completed_at := null;
  end if;

  -- Preserve previously recorded actual_minutes if omitted on subsequent update.
  v_actual_minutes := coalesce(p_actual_minutes, v_existing.actual_minutes);
  v_planned_minutes := coalesce(v_existing.planned_minutes, p_planned_minutes);
  v_outside := coalesce(v_existing.completed_outside_schedule, false) or coalesce(p_completed_outside_schedule, false);

  v_history := coalesce(v_existing.transition_history, '[]'::jsonb);
  if v_existing.id is null
     or v_existing.status is distinct from p_status
     or (p_actual_minutes is not null and p_actual_minutes is distinct from v_existing.actual_minutes) then
    v_event := pg_catalog.jsonb_build_object(
      'from', case when v_existing.id is not null then v_existing.status else null end,
      'to', p_status,
      'at', v_now,
      'actual_minutes', p_actual_minutes
    );
    v_history := v_history || pg_catalog.jsonb_build_array(v_event);
  end if;

  if v_existing.id is null then
    insert into public.daily_task_progress (
      user_id,
      schedule_date,
      task_id,
      source_task_id,
      task_title_snapshot,
      planned_minutes,
      status,
      actual_minutes,
      started_at,
      completed_at,
      completed_outside_schedule,
      transition_history
    )
    values (
      v_user_id,
      p_schedule_date,
      v_task.id,
      v_task.id,
      v_task.title,
      coalesce(p_planned_minutes, v_task.estimated_minutes),
      p_status,
      v_actual_minutes,
      v_started_at,
      v_completed_at,
      coalesce(p_completed_outside_schedule, false),
      v_history
    )
    returning * into v_saved;
  else
    update public.daily_task_progress
    set status = p_status,
        actual_minutes = v_actual_minutes,
        planned_minutes = v_planned_minutes,
        started_at = v_started_at,
        completed_at = v_completed_at,
        completed_outside_schedule = v_outside,
        transition_history = v_history
    where id = v_existing.id
    returning * into v_saved;
  end if;

  -- Atomically synchronize public.tasks.status ONLY (never priority, deadline, or estimated_minutes).
  if p_status = 'completed' and v_task.status is distinct from 'completed' then
    update public.tasks
    set status = 'completed'
    where id = v_task.id
      and user_id = v_user_id;
  elsif p_status in ('not_started', 'in_progress') and v_task.status = 'completed' then
    update public.tasks
    set status = 'pending'
    where id = v_task.id
      and user_id = v_user_id;
  end if;

  return pg_catalog.to_jsonb(v_saved);
end;
$$;

revoke all on function public.upsert_daily_task_progress(date, uuid, text, integer, integer, boolean)
  from public, anon;
grant execute on function public.upsert_daily_task_progress(date, uuid, text, integer, integer, boolean)
  to authenticated;
