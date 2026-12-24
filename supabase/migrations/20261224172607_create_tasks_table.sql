-- BreviWork Phase 2: Tasks table, updated_at trigger, indexes, grants, and RLS policies

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (description is null or char_length(description) <= 2000),
  priority text not null check (priority in ('low', 'medium', 'high', 'urgent')),
  estimated_minutes integer not null check (estimated_minutes > 0 and estimated_minutes <= 14400),
  deadline timestamptz,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep updated_at current on every update
create or replace function public.set_tasks_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_tasks_set_updated_at
  before update on public.tasks
  for each row
  execute function public.set_tasks_updated_at();

-- Indexes
create index idx_tasks_user_status_created
  on public.tasks (user_id, status, created_at desc);

create index idx_tasks_user_deadline
  on public.tasks (user_id, deadline asc)
  where deadline is not null;

-- Data API privileges (RLS enforces row ownership)
revoke all on public.tasks from anon;
revoke all on public.tasks from public;
grant select, insert, update, delete on public.tasks to authenticated;

-- Row Level Security
alter table public.tasks enable row level security;

create policy "Users can view own tasks"
  on public.tasks
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create own tasks"
  on public.tasks
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own tasks"
  on public.tasks
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own tasks"
  on public.tasks
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
