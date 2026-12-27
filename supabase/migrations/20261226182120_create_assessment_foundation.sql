-- BreviWork — Phase A: Personality Assessment Database Foundation
-- NOTE: Do NOT seed invented questionnaire items in this migration.
-- Apply via Supabase CLI or SQL Editor only after explicit review and approval.

-- ============================================================================
-- 1. SCHEMAS & DEDICATED NON-LOGIN OWNER ROLE
-- ============================================================================
-- Trust boundary: the migrating admin role (current_user, e.g. postgres) is trusted
-- to administer assessment_owner and assessment_private. It retains ADMIN OPTION only
-- because PostgreSQL 16/17 forbids a non-superuser creator from self-revoking creator
-- ADMIN OPTION; INHERIT and SET are both enforced to FALSE after ownership transfer.

do $$
begin
  -- Approach A (fail-closed): assessment_owner must be newly created by this migration.
  -- Rejecting any pre-existing role guarantees zero hidden object ownership, schema/table/
  -- sequence/function/database privileges, or unexpected memberships.
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'assessment_owner') then
    raise exception 'Role assessment_owner already exists; refusing to reuse an unverified existing role'
      using errcode = '42501';
  end if;

  create role assessment_owner
    nologin
    noinherit
    nocreatedb
    nocreaterole
    nosuperuser
    nobypassrls;
end;
$$;

-- Dedicated assessment-private schema (fail-closed: never touches any shared `private` schema)
do $$
begin
  if exists (select 1 from pg_catalog.pg_namespace where nspname = 'assessment_private') then
    raise exception 'Schema assessment_private already exists; refusing to reuse an unverified schema'
      using errcode = '42501';
  end if;

  create schema assessment_private;
end;
$$;

revoke all on schema assessment_private from public, anon, authenticated;
revoke assessment_owner from anon, authenticated;

-- Reusable fail-closed role & membership validator (called by migration AND SQL tests)
create or replace function assessment_private.assert_assessment_owner_state(
  p_expected_member text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_role record;
  v_unexpected_member text;
  v_parent_role text;
  v_member_rows integer;
  v_has_admin boolean;
  v_has_inherit boolean;
  v_has_set boolean;
begin
  select rolcanlogin, rolinherit, rolcreatedb, rolcreaterole, rolsuper, rolbypassrls
  into v_role
  from pg_catalog.pg_roles
  where rolname = 'assessment_owner';

  if not found then
    raise exception 'Role validation failed: assessment_owner does not exist'
      using errcode = 'P0002';
  end if;

  if v_role.rolcanlogin
     or v_role.rolinherit
     or v_role.rolcreatedb
     or v_role.rolcreaterole
     or v_role.rolsuper
     or v_role.rolbypassrls then
    raise exception 'Role validation failed: assessment_owner has unsafe privileges'
      using errcode = '42501';
  end if;

  select r_parent.rolname into v_parent_role
  from pg_catalog.pg_auth_members m
  join pg_catalog.pg_roles r_member on r_member.oid = m.member
  join pg_catalog.pg_roles r_parent on r_parent.oid = m.roleid
  where r_member.rolname = 'assessment_owner'
  limit 1;

  if found then
    raise exception 'Role validation failed: assessment_owner inherits role %', v_parent_role
      using errcode = '42501';
  end if;

  -- Strict allowlist: reject EVERY member except p_expected_member
  select r_member.rolname into v_unexpected_member
  from pg_catalog.pg_auth_members m
  join pg_catalog.pg_roles r_role on r_role.oid = m.roleid
  join pg_catalog.pg_roles r_member on r_member.oid = m.member
  where r_role.rolname = 'assessment_owner'
    and r_member.rolname <> p_expected_member
  limit 1;

  if found then
    raise exception 'Role validation failed: unexpected role % is a member of assessment_owner', v_unexpected_member
      using errcode = '42501';
  end if;

  -- Explicitly assert ALL three membership options across EVERY pg_auth_members row
  -- for p_expected_member (PG 16/17 may hold multiple rows with different grantors):
  --   admin_option   = true on at least one row (CREATEROLE creator; trusted admin role)
  --   inherit_option = false on EVERY row (never implicitly inherits assessment_owner)
  --   set_option     = false on EVERY row (temporary SET TRUE revoked after transfer)
  select
    pg_catalog.count(*)::integer,
    coalesce(pg_catalog.bool_or(m.admin_option), false),
    coalesce(pg_catalog.bool_or(m.inherit_option), false),
    coalesce(pg_catalog.bool_or(m.set_option), false)
  into v_member_rows, v_has_admin, v_has_inherit, v_has_set
  from pg_catalog.pg_auth_members m
  join pg_catalog.pg_roles r_role on r_role.oid = m.roleid
  join pg_catalog.pg_roles r_member on r_member.oid = m.member
  where r_role.rolname = 'assessment_owner'
    and r_member.rolname = p_expected_member;

  if v_member_rows = 0 then
    raise exception 'Role validation failed: expected membership row for % in assessment_owner not found', p_expected_member
      using errcode = '42501';
  end if;

  if not v_has_admin then
    raise exception 'Role validation failed: % must hold ADMIN OPTION on assessment_owner (expected PG 16/17 state)', p_expected_member
      using errcode = '42501';
  end if;

  if v_has_inherit then
    raise exception 'Role validation failed: % must not hold INHERIT OPTION on assessment_owner', p_expected_member
      using errcode = '42501';
  end if;

  if v_has_set then
    raise exception 'Role validation failed: % must not hold SET OPTION on assessment_owner', p_expected_member
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function assessment_private.assert_assessment_owner_state(text) from public, anon, authenticated;

-- Reusable exact function-signature ownership validator (called by migration AND SQL tests)
create or replace function assessment_private.assert_assessment_function_ownership()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_sig text;
  v_oid oid;
  v_owner text;
  v_expected_sigs text[] := array[
    'public.start_assessment_attempt(text, uuid)',
    'public.abandon_assessment_attempt(uuid)',
    'public.complete_assessment_attempt(uuid)',
    'public.start_extended_upgrade(uuid)',
    'public.start_extended_retake(uuid)',
    'public.publish_assessment_bank(uuid)'
  ];
begin
  foreach v_sig in array v_expected_sigs loop
    v_oid := pg_catalog.to_regprocedure(v_sig);
    if v_oid is null then
      raise exception 'Ownership verification failed: expected function % does not exist', v_sig
        using errcode = 'P0002';
    end if;

    select r.rolname into v_owner
    from pg_catalog.pg_proc p
    join pg_catalog.pg_roles r on r.oid = p.proowner
    where p.oid = v_oid;

    if v_owner is distinct from 'assessment_owner' then
      raise exception 'Ownership verification failed: function % is owned by %, expected assessment_owner', v_sig, v_owner
        using errcode = '42501';
    end if;
  end loop;
end;
$$;

revoke all on function assessment_private.assert_assessment_function_ownership() from public, anon, authenticated;

-- Initial role state check (before granting any temporary SET OPTION)
select assessment_private.assert_assessment_owner_state(current_user);

grant usage on schema public, assessment_private to assessment_owner;

-- Minimal identity wrapper owned by postgres (Supabase Cloud & local compatible).
-- In Supabase, schema `auth` is owned by supabase_admin and postgres has USAGE without
-- WITH GRANT OPTION, so postgres cannot grant USAGE ON SCHEMA auth to assessment_owner.
-- This narrow SECURITY DEFINER wrapper delegates directly to auth.uid() without exposing
-- auth.users, without custom JWT parsing, and without granting auth access to assessment_owner.
create or replace function assessment_private.current_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid();
$$;

revoke all on function assessment_private.current_user_id() from public, anon, authenticated;
grant execute on function assessment_private.current_user_id() to assessment_owner;

-- ============================================================================
-- 2. TABLES & CONSTRAINTS
-- ============================================================================

-- 2.1 Question-bank versions (catalog)
create table public.assessment_bank_versions (
  id uuid primary key default gen_random_uuid(),
  version_key text not null unique check (pg_catalog.char_length(pg_catalog.btrim(version_key)) > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  is_active boolean not null default false,
  standard_count integer not null default 40 check (standard_count > 0),
  extended_count integer not null default 80 check (extended_count >= standard_count),
  published_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),

  constraint chk_active_must_be_published
    check (not is_active or status = 'published'),
  constraint chk_published_timestamp
    check ((status in ('published', 'retired')) = (published_at is not null))
);

create unique index uq_assessment_bank_one_active
  on public.assessment_bank_versions (is_active)
  where is_active = true;

-- 2.2 Public question definitions (no answer keys / scoring direction here)
create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  bank_version_id uuid not null references public.assessment_bank_versions(id) on delete restrict,
  question_key text not null check (pg_catalog.char_length(pg_catalog.btrim(question_key)) > 0),
  domain text not null check (domain in ('EI', 'SN', 'TF', 'JP', 'WORK_PREF')),
  in_standard boolean not null default false,
  in_extended boolean not null default true,
  display_order integer not null check (display_order > 0),
  prompt_text text not null check (pg_catalog.char_length(pg_catalog.btrim(prompt_text)) > 0),
  wording_version integer not null default 1 check (wording_version > 0),
  scoring_version integer not null default 1 check (scoring_version > 0),
  created_at timestamptz not null default pg_catalog.now(),

  constraint chk_standard_implies_extended
    check (in_extended = true or in_standard = false),
  constraint uq_question_bank_key
    unique (bank_version_id, question_key),
  constraint uq_question_bank_order
    unique (bank_version_id, display_order),
  constraint uq_question_identity
    unique (id, bank_version_id, question_key)
);

create index idx_assessment_questions_bank_order
  on public.assessment_questions (bank_version_id, in_standard, display_order);

-- 2.3 Private scoring metadata (dedicated non-exposed schema; inaccessible via PostgREST)
create table assessment_private.assessment_question_scoring (
  question_id uuid primary key references public.assessment_questions(id) on delete restrict,
  scoring_version integer not null check (scoring_version > 0),
  domain text not null check (domain in ('EI', 'SN', 'TF', 'JP', 'WORK_PREF')),
  target_pole text not null check (pg_catalog.char_length(pg_catalog.btrim(target_pole)) > 0),
  reverse_scored boolean not null default false,
  weight numeric(5, 2) not null default 1.00 check (weight > 0),
  created_at timestamptz not null default pg_catalog.now(),

  constraint chk_scoring_target_pole_matches_domain check (
    (domain = 'EI' and target_pole in ('E', 'I'))
    or (domain = 'SN' and target_pole in ('S', 'N'))
    or (domain = 'TF' and target_pole in ('T', 'F'))
    or (domain = 'JP' and target_pole in ('J', 'P'))
    or (domain = 'WORK_PREF' and target_pole = 'PREF')
  )
);

-- 2.4 User-owned assessment attempts
create table public.assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bank_version_id uuid not null references public.assessment_bank_versions(id) on delete restrict,
  version text not null check (version in ('standard', 'extended')),
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'abandoned')),
  source_attempt_id uuid,
  last_question_key text,
  started_at timestamptz not null default pg_catalog.now(),
  completed_at timestamptz,
  abandoned_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now(),

  constraint chk_attempt_completed_ts
    check ((status = 'completed') = (completed_at is not null)),
  constraint chk_attempt_abandoned_ts
    check ((status = 'abandoned') = (abandoned_at is not null)),
  constraint chk_attempt_no_dual_terminal
    check (not (completed_at is not null and abandoned_at is not null)),
  constraint uq_attempt_id_user
    unique (id, user_id),
  constraint uq_attempt_identity
    unique (id, user_id, bank_version_id),
  constraint fk_attempt_source_same_user
    foreign key (source_attempt_id, user_id)
    references public.assessment_attempts (id, user_id)
    on delete restrict
);

create unique index uq_assessment_attempts_one_active_per_user
  on public.assessment_attempts (user_id)
  where status = 'in_progress';

create index idx_assessment_attempts_user_status_completed
  on public.assessment_attempts (user_id, status, completed_at desc, started_at desc);

-- 2.5 User-owned assessment responses (one row per answered question; unanswered = no row)
create table public.assessment_responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  bank_version_id uuid not null,
  question_id uuid not null,
  question_key text not null,
  value smallint not null check (value between 1 and 5),
  carried_from_attempt_id uuid,
  answered_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),

  constraint uq_response_attempt_question
    unique (attempt_id, question_id),
  constraint fk_response_attempt_identity
    foreign key (attempt_id, user_id, bank_version_id)
    references public.assessment_attempts (id, user_id, bank_version_id)
    on delete cascade,
  constraint fk_response_question_identity
    foreign key (question_id, bank_version_id, question_key)
    references public.assessment_questions (id, bank_version_id, question_key)
    on delete restrict,
  constraint fk_response_carried_from_same_user
    foreign key (carried_from_attempt_id, user_id)
    references public.assessment_attempts (id, user_id)
    on delete restrict
);

create index idx_assessment_responses_attempt_user
  on public.assessment_responses (attempt_id, user_id);

-- ============================================================================
-- 3. TRIGGERS (NO CUSTOM GUC AUTHORIZATION)
-- ============================================================================

-- 3.1 Generic updated_at trigger
create or replace function public.set_assessment_updated_at()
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

create trigger trg_assessment_attempts_set_updated_at
  before update on public.assessment_attempts
  for each row
  execute function public.set_assessment_updated_at();

create trigger trg_assessment_responses_set_updated_at
  before update on public.assessment_responses
  for each row
  execute function public.set_assessment_updated_at();

-- 3.2 Question-bank lifecycle transitions & immutability
create or replace function public.trg_guard_assessment_bank_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('published', 'retired') then
      raise exception 'Published or retired assessment banks cannot be deleted'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    -- Enforce immutable identity/count fields once published or retired
    if old.status in ('published', 'retired') then
      if new.id is distinct from old.id
         or new.version_key is distinct from old.version_key
         or new.standard_count is distinct from old.standard_count
         or new.extended_count is distinct from old.extended_count
         or new.published_at is distinct from old.published_at
         or new.created_at is distinct from old.created_at then
        raise exception 'Published or retired assessment bank metadata is immutable'
          using errcode = '42501';
      end if;
    end if;

    -- Strict lifecycle state transitions
    if new.status is distinct from old.status then
      if not (
        (old.status = 'draft' and new.status = 'published')
        or (old.status = 'published' and new.status = 'retired')
      ) then
        raise exception 'Invalid bank status transition: % -> %', old.status, new.status
          using errcode = 'P0009';
      end if;
    end if;

    -- Active flag rules
    if new.is_active and new.status <> 'published' then
      raise exception 'Only a published assessment bank can be active'
        using errcode = '23514';
    end if;

    if new.status = 'retired' and new.is_active then
      raise exception 'A retired assessment bank cannot be active'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_guard_assessment_bank_version
  before update or delete on public.assessment_bank_versions
  for each row
  execute function public.trg_guard_assessment_bank_version();

-- 3.3 Public questions immutability (parent-row FOR SHARE lock)
create or replace function public.trg_guard_assessment_question()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select b.status into v_status
    from public.assessment_bank_versions b
    where b.id = old.bank_version_id
    for share;

    if v_status is distinct from 'draft' then
      raise exception 'Published or retired question banks are immutable'
        using errcode = '42501';
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    if tg_op = 'INSERT' or new.bank_version_id is distinct from old.bank_version_id then
      select b.status into v_status
      from public.assessment_bank_versions b
      where b.id = new.bank_version_id
      for share;

      if v_status is distinct from 'draft' then
        raise exception 'Questions can only be added to a draft bank version'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger trg_guard_assessment_question
  before insert or update or delete on public.assessment_questions
  for each row
  execute function public.trg_guard_assessment_question();

-- 3.4 Private scoring metadata immutability (same parent-row FOR SHARE lock)
create or replace function assessment_private.trg_guard_assessment_question_scoring()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bank_id uuid;
  v_status text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    select q.bank_version_id into v_bank_id
    from public.assessment_questions q
    where q.id = old.question_id;

    select b.status into v_status
    from public.assessment_bank_versions b
    where b.id = v_bank_id
    for share;

    if v_status is distinct from 'draft' then
      raise exception 'Scoring metadata for published or retired banks is immutable'
        using errcode = '42501';
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    if tg_op = 'INSERT' or new.question_id is distinct from old.question_id then
      select q.bank_version_id into v_bank_id
      from public.assessment_questions q
      where q.id = new.question_id;

      select b.status into v_status
      from public.assessment_bank_versions b
      where b.id = v_bank_id
      for share;

      if v_status is distinct from 'draft' then
        raise exception 'Scoring metadata can only be added for a draft bank version'
          using errcode = '42501';
      end if;
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger trg_guard_assessment_question_scoring
  before insert or update or delete on assessment_private.assessment_question_scoring
  for each row
  execute function assessment_private.trg_guard_assessment_question_scoring();

-- 3.5 Attempt structural lifecycle, identity & last_question_key guard (no custom GUC)
create or replace function public.trg_guard_assessment_attempt()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status in ('completed', 'abandoned') then
      raise exception 'Completed or abandoned assessment attempts are immutable'
        using errcode = 'P0009';
    end if;

    if new.id is distinct from old.id
       or new.user_id is distinct from old.user_id
       or new.bank_version_id is distinct from old.bank_version_id
       or new.version is distinct from old.version
       or new.source_attempt_id is distinct from old.source_attempt_id
       or new.started_at is distinct from old.started_at then
      raise exception 'Assessment attempt identity columns are immutable'
        using errcode = '42501';
    end if;

    if new.status is distinct from old.status then
      if not (
        (old.status = 'in_progress' and new.status = 'completed')
        or (old.status = 'in_progress' and new.status = 'abandoned')
      ) then
        raise exception 'Invalid attempt status transition: % -> %', old.status, new.status
          using errcode = 'P0009';
      end if;
    end if;
  end if;

  -- Validate last_question_key belongs to pinned bank and selected version
  if new.last_question_key is not null then
    if not exists (
      select 1
      from public.assessment_questions q
      where q.bank_version_id = new.bank_version_id
        and q.question_key = new.last_question_key
        and (
          (new.version = 'standard' and q.in_standard = true)
          or (new.version = 'extended' and q.in_extended = true)
        )
    ) then
      raise exception 'Invalid last_question_key for this attempt bank and version'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_guard_assessment_attempt
  before insert or update on public.assessment_attempts
  for each row
  execute function public.trg_guard_assessment_attempt();

-- 3.6 Response ownership, attempt-state & question-membership guard
-- Lock order: attempt (FOR SHARE) -> response
create or replace function public.trg_guard_assessment_response()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_attempt record;
  v_existing_status text;
  v_question record;
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.attempt_id is distinct from old.attempt_id
       or new.user_id is distinct from old.user_id
       or new.bank_version_id is distinct from old.bank_version_id
       or new.question_id is distinct from old.question_id
       or new.question_key is distinct from old.question_key
       or new.carried_from_attempt_id is distinct from old.carried_from_attempt_id then
      raise exception 'Response identity columns are immutable'
        using errcode = '42501';
    end if;
  end if;

  select a.id, a.user_id, a.bank_version_id, a.version, a.status
  into v_attempt
  from public.assessment_attempts a
  where a.id = new.attempt_id
    and a.status = 'in_progress'
  for share;

  if not found then
    -- Separate ordinary SELECT (uses SELECT RLS policy only) distinguishes
    -- caller-owned terminal-state (P0009) from missing/other-user (P0002).
    select a.status
    into v_existing_status
    from public.assessment_attempts a
    where a.id = new.attempt_id
      and a.user_id = new.user_id;

    if not found then
      raise exception 'Assessment attempt not found'
        using errcode = 'P0002';
    end if;

    raise exception 'Responses can only be written for an in-progress attempt'
      using errcode = 'P0009';
  end if;

  if v_attempt.user_id is distinct from new.user_id then
    raise exception 'Response user does not match attempt owner'
      using errcode = '42501';
  end if;

  if v_attempt.bank_version_id is distinct from new.bank_version_id then
    raise exception 'Response bank version does not match attempt'
      using errcode = '23514';
  end if;

  if v_attempt.status is distinct from 'in_progress' then
    raise exception 'Responses can only be written for an in-progress attempt'
      using errcode = 'P0009';
  end if;

  select q.id, q.bank_version_id, q.question_key, q.in_standard, q.in_extended
  into v_question
  from public.assessment_questions q
  where q.id = new.question_id;

  if not found
     or v_question.bank_version_id is distinct from v_attempt.bank_version_id
     or v_question.question_key is distinct from new.question_key then
    raise exception 'Question does not match attempt bank version or key'
      using errcode = '23514';
  end if;

  if v_attempt.version = 'standard' and not v_question.in_standard then
    raise exception 'Question is not part of the Standard assessment'
      using errcode = '23514';
  end if;

  if v_attempt.version = 'extended' and not v_question.in_extended then
    raise exception 'Question is not part of the Extended assessment'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger trg_guard_assessment_response
  before insert or update on public.assessment_responses
  for each row
  execute function public.trg_guard_assessment_response();

-- ============================================================================
-- 4. GRANTS, REVOKES & ROW LEVEL SECURITY (RLS)
-- ============================================================================

revoke all on table assessment_private.assessment_question_scoring from public, anon, authenticated;

revoke all on public.assessment_bank_versions, public.assessment_questions
  from public, anon, authenticated;
grant select on public.assessment_bank_versions, public.assessment_questions
  to authenticated;

revoke all on public.assessment_attempts, public.assessment_responses
  from public, anon, authenticated;
grant select, update (last_question_key)
  on public.assessment_attempts to authenticated;
-- Column-level INSERT & UPDATE only: system-controlled columns (id, user_id,
-- carried_from_attempt_id, answered_at, updated_at) cannot be supplied by clients.
grant select,
      insert (attempt_id, bank_version_id, question_id, question_key, value),
      update (value)
  on public.assessment_responses to authenticated;

-- Dedicated owner privileges (NO BYPASSRLS)
grant select on public.assessment_bank_versions,
                public.assessment_questions,
                assessment_private.assessment_question_scoring
  to assessment_owner;

grant update (status, is_active, published_at)
  on public.assessment_bank_versions to assessment_owner;

grant select, insert, update (status, completed_at, abandoned_at, last_question_key)
  on public.assessment_attempts to assessment_owner;

grant select, insert
  on public.assessment_responses to assessment_owner;

-- Enable RLS on all public assessment tables
alter table public.assessment_bank_versions enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_attempts enable row level security;
alter table public.assessment_responses enable row level security;

-- Catalog policies (authenticated sees published/retired only)
create policy "Authenticated can view published banks"
  on public.assessment_bank_versions for select to authenticated
  using (status in ('published', 'retired'));

create policy "Authenticated can view published questions"
  on public.assessment_questions for select to authenticated
  using (
    exists (
      select 1
      from public.assessment_bank_versions b
      where b.id = bank_version_id
        and b.status in ('published', 'retired')
    )
  );

-- Catalog policies for assessment_owner (used by SECURITY DEFINER RPCs)
create policy "Owner role can view banks"
  on public.assessment_bank_versions for select to assessment_owner
  using (true);

create policy "Owner role can update bank lifecycle"
  on public.assessment_bank_versions for update to assessment_owner
  using (true)
  with check (true);

create policy "Owner role can view questions"
  on public.assessment_questions for select to assessment_owner
  using (true);

-- Attempt policies (authenticated)
create policy "Users can view own assessment attempts"
  on public.assessment_attempts for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can update last question on active attempt"
  on public.assessment_attempts for update to authenticated
  using ((select auth.uid()) = user_id and status = 'in_progress')
  with check ((select auth.uid()) = user_id and status = 'in_progress');

-- Attempt policies (assessment_owner — caller-scoped via postgres-owned wrapper)
create policy "Owner role can view caller attempts"
  on public.assessment_attempts for select to assessment_owner
  using ((select assessment_private.current_user_id()) = user_id);

create policy "Owner role can insert caller attempts"
  on public.assessment_attempts for insert to assessment_owner
  with check ((select assessment_private.current_user_id()) = user_id and status = 'in_progress');

create policy "Owner role can transition caller active attempts"
  on public.assessment_attempts for update to assessment_owner
  using ((select assessment_private.current_user_id()) = user_id and status = 'in_progress')
  with check (
    (select assessment_private.current_user_id()) = user_id
    and status in ('in_progress', 'completed', 'abandoned')
  );

-- Response policies (authenticated)
create policy "Users can view own assessment responses"
  on public.assessment_responses for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert responses on active attempt"
  on public.assessment_responses for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
    )
  );

create policy "Users can update responses on active attempt"
  on public.assessment_responses for update to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
    )
  );

-- Response policies (assessment_owner — read + carry-over insert scoped via wrapper)
create policy "Owner role can view caller responses"
  on public.assessment_responses for select to assessment_owner
  using ((select assessment_private.current_user_id()) = user_id);

create policy "Owner role can insert carried responses"
  on public.assessment_responses for insert to assessment_owner
  with check (
    (select assessment_private.current_user_id()) = user_id
    and exists (
      select 1
      from public.assessment_attempts a
      where a.id = attempt_id
        and a.user_id = (select assessment_private.current_user_id())
        and a.status = 'in_progress'
    )
  );

-- ============================================================================
-- 5. LIFECYCLE & PUBLICATION RPCs (SECURITY DEFINER, EMPTY search_path)
-- ============================================================================

-- 5.1 Start an INITIAL Standard or Extended attempt only
-- Users who already completed Standard must use start_extended_upgrade().
-- Users who already completed Extended must use start_extended_retake().
-- Standard retakes are unsupported.
create or replace function public.start_assessment_attempt(
  p_version text,
  p_replace_attempt_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := assessment_private.current_user_id();
  v_bank_id uuid;
  v_active record;
  v_new_attempt public.assessment_attempts;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_version is null or p_version not in ('standard', 'extended') then
    raise exception 'Assessment version must be standard or extended' using errcode = '23514';
  end if;

  -- Serialize all attempt-creation RPCs per user for the transaction
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('breviwork:assessment_user:' || v_user_id::text)
  );

  -- Block generic start if user already has any completed assessment
  if exists (
    select 1
    from public.assessment_attempts a
    where a.user_id = v_user_id
      and a.version = 'extended'
      and a.status = 'completed'
  ) then
    raise exception 'Completed Extended assessment exists; use start_extended_retake instead'
      using errcode = 'P0012';
  end if;

  if exists (
    select 1
    from public.assessment_attempts a
    where a.user_id = v_user_id
      and a.version = 'standard'
      and a.status = 'completed'
  ) then
    raise exception 'Completed Standard assessment exists; use start_extended_upgrade instead'
      using errcode = 'P0012';
  end if;

  -- Lock order: bank -> attempt
  select b.id into v_bank_id
  from public.assessment_bank_versions b
  where b.is_active = true
    and b.status = 'published'
  for share;

  if not found then
    raise exception 'No active published assessment bank available' using errcode = 'P0001';
  end if;

  select * into v_active
  from public.assessment_attempts a
  where a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;

  if found then
    if p_replace_attempt_id is null then
      raise exception 'An in-progress assessment attempt already exists'
        using errcode = 'P0010';
    end if;

    if p_replace_attempt_id is distinct from v_active.id then
      raise exception 'Provided replace_attempt_id does not match current active attempt'
        using errcode = 'P0011';
    end if;

    update public.assessment_attempts
    set status = 'abandoned',
        abandoned_at = pg_catalog.now()
    where id = v_active.id;
  elsif p_replace_attempt_id is not null then
    raise exception 'No active attempt exists to replace'
      using errcode = 'P0011';
  end if;

  insert into public.assessment_attempts (user_id, bank_version_id, version, status)
  values (v_user_id, v_bank_id, p_version, 'in_progress')
  returning * into v_new_attempt;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_new_attempt.id,
    'bank_version_id', v_new_attempt.bank_version_id,
    'version', v_new_attempt.version,
    'status', v_new_attempt.status,
    'started_at', v_new_attempt.started_at,
    'replaced_attempt_id', case when v_active.id is not null then v_active.id else null end
  );
end;
$$;

-- 5.2 Explicitly abandon an active attempt
create or replace function public.abandon_assessment_attempt(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := assessment_private.current_user_id();
  v_attempt public.assessment_attempts;
  v_existing_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Lock only caller-owned in-progress attempts (matches UPDATE RLS policy).
  select * into v_attempt
  from public.assessment_attempts a
  where a.id = p_attempt_id
    and a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;

  if not found then
    -- Separate ordinary SELECT distinguishes terminal-state (P0009) from missing/other-user (P0002).
    select a.status into v_existing_status
    from public.assessment_attempts a
    where a.id = p_attempt_id
      and a.user_id = v_user_id;

    if not found then
      raise exception 'Assessment attempt not found' using errcode = 'P0002';
    end if;

    raise exception 'Only in-progress attempts can be abandoned' using errcode = 'P0009';
  end if;

  update public.assessment_attempts
  set status = 'abandoned',
      abandoned_at = pg_catalog.now()
  where id = v_attempt.id
  returning * into v_attempt;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'status', v_attempt.status,
    'abandoned_at', v_attempt.abandoned_at
  );
end;
$$;

-- 5.3 Complete an attempt (consistent JSONB envelope; incomplete NEVER marked complete)
create or replace function public.complete_assessment_attempt(
  p_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := assessment_private.current_user_id();
  v_attempt public.assessment_attempts;
  v_existing_status text;
  v_bank public.assessment_bank_versions;
  v_expected_count integer;
  v_eligible_count integer;
  v_answered_count integer;
  v_missing_keys text[];
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Lock only caller-owned in-progress attempts (matches UPDATE RLS policy;
  -- serializes against response FOR SHARE & concurrent lifecycle transitions).
  select * into v_attempt
  from public.assessment_attempts a
  where a.id = p_attempt_id
    and a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;

  if not found then
    -- Separate ordinary SELECT distinguishes terminal-state (P0009) from missing/other-user (P0002).
    select a.status into v_existing_status
    from public.assessment_attempts a
    where a.id = p_attempt_id
      and a.user_id = v_user_id;

    if not found then
      raise exception 'Assessment attempt not found' using errcode = 'P0002';
    end if;

    raise exception 'Assessment attempt is not in progress' using errcode = 'P0009';
  end if;

  -- Pinned bank must be published or retired (never draft)
  select b.* into v_bank
  from public.assessment_bank_versions b
  where b.id = v_attempt.bank_version_id
    and b.status in ('published', 'retired')
  for share;

  if not found then
    raise exception 'Assessment bank version is not published' using errcode = 'P0001';
  end if;

  v_expected_count := case
    when v_attempt.version = 'standard' then v_bank.standard_count
    when v_attempt.version = 'extended' then v_bank.extended_count
  end;

  with eligible as (
    select q.id, q.question_key, q.display_order
    from public.assessment_questions q
    where q.bank_version_id = v_attempt.bank_version_id
      and (
        (v_attempt.version = 'standard' and q.in_standard = true)
        or (v_attempt.version = 'extended' and q.in_extended = true)
      )
  )
  select
    pg_catalog.count(*)::integer,
    pg_catalog.count(*) filter (where r.id is not null and r.value between 1 and 5)::integer,
    coalesce(
      pg_catalog.array_agg(e.question_key order by e.display_order)
        filter (where r.id is null or r.value is null or r.value not between 1 and 5),
      '{}'::text[]
    )
  into v_eligible_count, v_answered_count, v_missing_keys
  from eligible e
  left join public.assessment_responses r
    on r.attempt_id = v_attempt.id
   and r.question_id = e.id
   and r.user_id = v_user_id;

  if v_eligible_count <> v_expected_count then
    raise exception 'Question bank count mismatch' using errcode = 'P0001';
  end if;

  if pg_catalog.array_length(v_missing_keys, 1) > 0 then
    return pg_catalog.jsonb_build_object(
      'completed', false,
      'attempt_id', v_attempt.id,
      'version', v_attempt.version,
      'status', v_attempt.status,
      'completed_at', null,
      'answered_count', v_answered_count,
      'total_questions', v_expected_count,
      'missing_question_keys', v_missing_keys
    );
  end if;

  update public.assessment_attempts
  set status = 'completed',
      completed_at = pg_catalog.now()
  where id = v_attempt.id
  returning * into v_attempt;

  return pg_catalog.jsonb_build_object(
    'completed', true,
    'attempt_id', v_attempt.id,
    'version', v_attempt.version,
    'status', v_attempt.status,
    'completed_at', v_attempt.completed_at,
    'answered_count', v_answered_count,
    'total_questions', v_expected_count,
    'missing_question_keys', '[]'::jsonb
  );
end;
$$;

-- 5.4 Standard-to-Extended upgrade with compatible answer carry-over
create or replace function public.start_extended_upgrade(
  p_replace_attempt_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := assessment_private.current_user_id();
  v_active_bank public.assessment_bank_versions;
  v_latest_standard public.assessment_attempts;
  v_active record;
  v_new_attempt public.assessment_attempts;
  v_carried_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Serialize all attempt-creation RPCs per user for the transaction
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('breviwork:assessment_user:' || v_user_id::text)
  );

  -- Lock order: bank -> attempt -> response
  select b.* into v_active_bank
  from public.assessment_bank_versions b
  where b.is_active = true
    and b.status = 'published'
  for share;

  if not found then
    raise exception 'No active published assessment bank available' using errcode = 'P0001';
  end if;

  -- Must not already have a completed Extended attempt (use retake instead)
  if exists (
    select 1
    from public.assessment_attempts a
    where a.user_id = v_user_id
      and a.version = 'extended'
      and a.status = 'completed'
  ) then
    raise exception 'Extended assessment already completed; use retake instead'
      using errcode = 'P0012';
  end if;

  select * into v_latest_standard
  from public.assessment_attempts a
  where a.user_id = v_user_id
    and a.version = 'standard'
    and a.status = 'completed'
  order by a.completed_at desc
  limit 1;

  if not found then
    raise exception 'Completed Standard assessment required to upgrade'
      using errcode = 'P0012';
  end if;

  select * into v_active
  from public.assessment_attempts a
  where a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;

  if found then
    if p_replace_attempt_id is null then
      raise exception 'An in-progress assessment attempt already exists'
        using errcode = 'P0010';
    end if;

    if p_replace_attempt_id is distinct from v_active.id then
      raise exception 'Provided replace_attempt_id does not match current active attempt'
        using errcode = 'P0011';
    end if;

    update public.assessment_attempts
    set status = 'abandoned',
        abandoned_at = pg_catalog.now()
    where id = v_active.id;
  elsif p_replace_attempt_id is not null then
    raise exception 'No active attempt exists to replace'
      using errcode = 'P0011';
  end if;

  insert into public.assessment_attempts (
    user_id, bank_version_id, version, status, source_attempt_id
  )
  values (
    v_user_id, v_active_bank.id, 'extended', 'in_progress', v_latest_standard.id
  )
  returning * into v_new_attempt;

  -- Copy only compatible Standard responses into questions that belong to BOTH Standard AND Extended
  -- (matching question_key, wording_version, scoring_version; never Extended-only questions)
  insert into public.assessment_responses (
    attempt_id, user_id, bank_version_id, question_id, question_key, value, carried_from_attempt_id
  )
  select
    v_new_attempt.id,
    v_user_id,
    v_active_bank.id,
    new_q.id,
    new_q.question_key,
    old_r.value,
    v_latest_standard.id
  from public.assessment_responses old_r
  join public.assessment_questions old_q
    on old_q.id = old_r.question_id
   and old_q.bank_version_id = old_r.bank_version_id
   and old_q.in_standard = true
  join public.assessment_questions new_q
    on new_q.bank_version_id = v_active_bank.id
   and new_q.question_key = old_q.question_key
   and new_q.wording_version = old_q.wording_version
   and new_q.scoring_version = old_q.scoring_version
   and new_q.in_standard = true
   and new_q.in_extended = true
  where old_r.attempt_id = v_latest_standard.id
    and old_r.user_id = v_user_id
    and old_r.bank_version_id = v_latest_standard.bank_version_id;

  get diagnostics v_carried_count = row_count;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_new_attempt.id,
    'bank_version_id', v_new_attempt.bank_version_id,
    'version', v_new_attempt.version,
    'status', v_new_attempt.status,
    'source_attempt_id', v_new_attempt.source_attempt_id,
    'carried_over_count', v_carried_count,
    'total_questions', v_active_bank.extended_count,
    'remaining_count', v_active_bank.extended_count - v_carried_count,
    'started_at', v_new_attempt.started_at
  );
end;
$$;

-- 5.5 Extended retake (Standard retakes intentionally excluded)
create or replace function public.start_extended_retake(
  p_replace_attempt_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := assessment_private.current_user_id();
  v_active_bank public.assessment_bank_versions;
  v_latest_extended public.assessment_attempts;
  v_active record;
  v_new_attempt public.assessment_attempts;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  -- Serialize all attempt-creation RPCs per user for the transaction
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('breviwork:assessment_user:' || v_user_id::text)
  );

  select b.* into v_active_bank
  from public.assessment_bank_versions b
  where b.is_active = true
    and b.status = 'published'
  for share;

  if not found then
    raise exception 'No active published assessment bank available' using errcode = 'P0001';
  end if;

  select * into v_latest_extended
  from public.assessment_attempts a
  where a.user_id = v_user_id
    and a.version = 'extended'
    and a.status = 'completed'
  order by a.completed_at desc
  limit 1;

  if not found then
    raise exception 'Completed Extended assessment required to retake'
      using errcode = 'P0012';
  end if;

  select * into v_active
  from public.assessment_attempts a
  where a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;

  if found then
    if p_replace_attempt_id is null then
      raise exception 'An in-progress assessment attempt already exists'
        using errcode = 'P0010';
    end if;

    if p_replace_attempt_id is distinct from v_active.id then
      raise exception 'Provided replace_attempt_id does not match current active attempt'
        using errcode = 'P0011';
    end if;

    update public.assessment_attempts
    set status = 'abandoned',
        abandoned_at = pg_catalog.now()
    where id = v_active.id;
  elsif p_replace_attempt_id is not null then
    raise exception 'No active attempt exists to replace'
      using errcode = 'P0011';
  end if;

  insert into public.assessment_attempts (
    user_id, bank_version_id, version, status, source_attempt_id
  )
  values (
    v_user_id, v_active_bank.id, 'extended', 'in_progress', v_latest_extended.id
  )
  returning * into v_new_attempt;

  return pg_catalog.jsonb_build_object(
    'attempt_id', v_new_attempt.id,
    'bank_version_id', v_new_attempt.bank_version_id,
    'version', v_new_attempt.version,
    'status', v_new_attempt.status,
    'source_attempt_id', v_new_attempt.source_attempt_id,
    'total_questions', v_active_bank.extended_count,
    'started_at', v_new_attempt.started_at
  );
end;
$$;

-- 5.6 Administrative bank publication RPC (NOT executable by authenticated/anon)
create or replace function public.publish_assessment_bank(
  p_bank_version_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bank public.assessment_bank_versions;
  v_std_total integer;
  v_ext_total integer;
  v_std_wp integer;
  v_ext_wp integer;
  v_bad_domains integer;
  v_scoring_mismatch integer;
begin
  -- Serialize concurrent publish_assessment_bank() calls globally for the transaction
  -- (automatically released on COMMIT/ROLLBACK; prevents two banks activating concurrently)
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('breviwork:publish_assessment_bank')
  );

  -- Lock target draft bank FOR UPDATE (blocks concurrent FOR SHARE question/scoring edits)
  select * into v_bank
  from public.assessment_bank_versions b
  where b.id = p_bank_version_id
  for update;

  if not found then
    raise exception 'Assessment bank version not found' using errcode = 'P0002';
  end if;

  if v_bank.status <> 'draft' then
    raise exception 'Only draft assessment bank versions can be published'
      using errcode = 'P0009';
  end if;

  -- Reject any question belonging to neither version (or outside Extended)
  if exists (
    select 1
    from public.assessment_questions q
    where q.bank_version_id = v_bank.id
      and q.in_extended = false
  ) then
    raise exception 'Every question in a published bank must belong to Extended'
      using errcode = 'P0001';
  end if;

  -- Validate Standard = 40 (8 per EI/SN/TF/JP + 8 WORK_PREF)
  -- Validate Extended = 80 (18 per EI/SN/TF/JP + same 8 WORK_PREF)
  select
    pg_catalog.count(*) filter (where q.in_standard = true)::integer,
    pg_catalog.count(*) filter (where q.in_extended = true)::integer,
    pg_catalog.count(*) filter (where q.in_standard = true and q.domain = 'WORK_PREF')::integer,
    pg_catalog.count(*) filter (where q.in_extended = true and q.domain = 'WORK_PREF')::integer
  into v_std_total, v_ext_total, v_std_wp, v_ext_wp
  from public.assessment_questions q
  where q.bank_version_id = v_bank.id;

  if v_std_total <> 40 or v_bank.standard_count <> 40 then
    raise exception 'Standard assessment must contain exactly 40 questions (found %)', v_std_total
      using errcode = 'P0001';
  end if;

  if v_ext_total <> 80 or v_bank.extended_count <> 80 then
    raise exception 'Extended assessment must contain exactly 80 questions (found %)', v_ext_total
      using errcode = 'P0001';
  end if;

  if v_std_wp <> 8 or v_ext_wp <> 8 then
    raise exception 'Both versions must share the exact 8 WORK_PREF questions'
      using errcode = 'P0001';
  end if;

  -- Ensure each personality dichotomy has 8 Standard and 18 Extended questions
  select pg_catalog.count(*)::integer into v_bad_domains
  from (
    select d.domain
    from (values ('EI'), ('SN'), ('TF'), ('JP')) as d(domain)
    left join public.assessment_questions q
      on q.bank_version_id = v_bank.id
     and q.domain = d.domain
    group by d.domain
    having pg_catalog.count(*) filter (where q.in_standard = true) <> 8
        or pg_catalog.count(*) filter (where q.in_extended = true) <> 18
  ) bad;

  if v_bad_domains > 0 then
    raise exception 'Personality dimensions must have 8 Standard and 18 Extended items each'
      using errcode = 'P0001';
  end if;

  -- Validate 1:1 parity and valid domain-specific target_pole in assessment_private.assessment_question_scoring
  select pg_catalog.count(*)::integer into v_scoring_mismatch
  from public.assessment_questions q
  left join assessment_private.assessment_question_scoring s
    on s.question_id = q.id
  where q.bank_version_id = v_bank.id
    and (
      s.question_id is null
      or s.scoring_version is distinct from q.scoring_version
      or s.domain is distinct from q.domain
      or not (
        (q.domain = 'EI' and s.target_pole in ('E', 'I'))
        or (q.domain = 'SN' and s.target_pole in ('S', 'N'))
        or (q.domain = 'TF' and s.target_pole in ('T', 'F'))
        or (q.domain = 'JP' and s.target_pole in ('J', 'P'))
        or (q.domain = 'WORK_PREF' and s.target_pole = 'PREF')
      )
    );

  if v_scoring_mismatch > 0 then
    raise exception 'Every question must have valid matching private scoring metadata (% mismatched)', v_scoring_mismatch
      using errcode = 'P0001';
  end if;

  -- Deactivate previous active bank (if any) before activating the new one
  update public.assessment_bank_versions
  set is_active = false
  where is_active = true
    and id <> v_bank.id;

  update public.assessment_bank_versions
  set status = 'published',
      is_active = true,
      published_at = pg_catalog.now()
  where id = v_bank.id
  returning * into v_bank;

  return pg_catalog.jsonb_build_object(
    'bank_version_id', v_bank.id,
    'version_key', v_bank.version_key,
    'status', v_bank.status,
    'is_active', v_bank.is_active,
    'published_at', v_bank.published_at
  );
end;
$$;

-- ============================================================================
-- 6. FUNCTION OWNERSHIP TRANSFER (PG 16/17 SAFE) & EXECUTE LOCKDOWN
-- ============================================================================
-- PostgreSQL 16/17 (Supabase runs PG 17.12.x) grants a CREATEROLE creator:
--   ADMIN TRUE, SET FALSE, INHERIT FALSE on the new role.
-- Because SET FALSE blocks ALTER FUNCTION ... OWNER TO assessment_owner, we:
--   1. Explicitly verify or temporarily grant SET TRUE, INHERIT FALSE to current_user only.
--   2. Temporarily grant CREATE on schema public to assessment_owner.
--   3. Transfer ownership of all 6 SECURITY DEFINER functions and verify via pg_proc.
--   4. Revoke CREATE on schema public from assessment_owner.
--   5. Revoke SET OPTION on assessment_owner from current_user (leaving SET FALSE, INHERIT FALSE).
--   6. Verify final role flags and ALL pg_auth_members rows including membership options.
-- No application role (anon, authenticated, service_role, etc.) is ever granted membership.

-- Lock down EXECUTE BEFORE ownership transfer (while current_user still owns all 6 functions)
revoke all on function public.start_assessment_attempt(text, uuid) from public, anon;
revoke all on function public.abandon_assessment_attempt(uuid) from public, anon;
revoke all on function public.complete_assessment_attempt(uuid) from public, anon;
revoke all on function public.start_extended_upgrade(uuid) from public, anon;
revoke all on function public.start_extended_retake(uuid) from public, anon;

grant execute on function public.start_assessment_attempt(text, uuid) to authenticated;
grant execute on function public.abandon_assessment_attempt(uuid) to authenticated;
grant execute on function public.complete_assessment_attempt(uuid) to authenticated;
grant execute on function public.start_extended_upgrade(uuid) to authenticated;
grant execute on function public.start_extended_retake(uuid) to authenticated;

-- Lock down publication RPC strictly to migration/admin role (postgres)
revoke all on function public.publish_assessment_bank(uuid) from public, anon, authenticated;
grant execute on function public.publish_assessment_bank(uuid) to postgres;

do $$
declare
  v_can_set boolean := false;
begin
  select coalesce(pg_catalog.bool_or(m.set_option), false) into v_can_set
  from pg_catalog.pg_auth_members m
  join pg_catalog.pg_roles r_role on r_role.oid = m.roleid
  join pg_catalog.pg_roles r_member on r_member.oid = m.member
  where r_role.rolname = 'assessment_owner'
    and r_member.rolname = current_user;

  if not v_can_set then
    execute pg_catalog.format(
      'grant assessment_owner to %I with set true, inherit false',
      current_user
    );
    perform pg_catalog.set_config('local.temp_set_option_granted', 'true', true);
  end if;
end;
$$;

grant create on schema public to assessment_owner;

alter function public.start_assessment_attempt(text, uuid) owner to assessment_owner;
alter function public.abandon_assessment_attempt(uuid) owner to assessment_owner;
alter function public.complete_assessment_attempt(uuid) owner to assessment_owner;
alter function public.start_extended_upgrade(uuid) owner to assessment_owner;
alter function public.start_extended_retake(uuid) owner to assessment_owner;
alter function public.publish_assessment_bank(uuid) owner to assessment_owner;

revoke create on schema public from assessment_owner;

-- Remove temporary SET OPTION from current_user if we granted it above
do $$
begin
  if current_setting('local.temp_set_option_granted', true) = 'true' then
    execute pg_catalog.format(
      'revoke set option for assessment_owner from %I',
      current_user
    );
  end if;
end;
$$;

-- Verify ALL 6 exact SECURITY DEFINER function signatures exist and are owned by assessment_owner
select assessment_private.assert_assessment_function_ownership();

-- Final post-transfer verification of role flags, strict allowlist, and ALL membership options
select assessment_private.assert_assessment_owner_state(current_user);

-- Final effective EXECUTE privilege verification (fail loudly if any RPC leaks to PUBLIC/anon/authenticated)
do $$
declare
  v_sig text;
  v_user_sigs text[] := array[
    'public.start_assessment_attempt(text, uuid)',
    'public.abandon_assessment_attempt(uuid)',
    'public.complete_assessment_attempt(uuid)',
    'public.start_extended_upgrade(uuid)',
    'public.start_extended_retake(uuid)'
  ];
  v_pub_sig text := 'public.publish_assessment_bank(uuid)';
begin
  foreach v_sig in array v_user_sigs loop
    if pg_catalog.has_function_privilege('anon', v_sig, 'EXECUTE') then
      raise exception 'Privilege verification failed: anon must not have EXECUTE on %', v_sig
        using errcode = '42501';
    end if;
    if not pg_catalog.has_function_privilege('authenticated', v_sig, 'EXECUTE') then
      raise exception 'Privilege verification failed: authenticated missing EXECUTE on %', v_sig
        using errcode = '42501';
    end if;
  end loop;

  if pg_catalog.has_function_privilege('anon', v_pub_sig, 'EXECUTE') then
    raise exception 'Privilege verification failed: anon must not have EXECUTE on %', v_pub_sig
      using errcode = '42501';
  end if;
  if pg_catalog.has_function_privilege('authenticated', v_pub_sig, 'EXECUTE') then
    raise exception 'Privilege verification failed: authenticated must not have EXECUTE on %', v_pub_sig
      using errcode = '42501';
  end if;
  if not pg_catalog.has_function_privilege('postgres', v_pub_sig, 'EXECUTE') then
    raise exception 'Privilege verification failed: postgres missing EXECUTE on %', v_pub_sig
      using errcode = '42501';
  end if;

  -- Verify assessment_private.current_user_id() wrapper owner & minimal effective privileges
  if (
    select r.rolname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_roles r on r.oid = p.proowner
    where p.oid = pg_catalog.to_regprocedure('assessment_private.current_user_id()')
  ) is distinct from 'postgres' then
    raise exception 'Privilege verification failed: assessment_private.current_user_id() must remain owned by postgres'
      using errcode = '42501';
  end if;

  if pg_catalog.has_function_privilege('anon', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'Privilege verification failed: anon must not have EXECUTE on assessment_private.current_user_id()'
      using errcode = '42501';
  end if;
  if pg_catalog.has_function_privilege('authenticated', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'Privilege verification failed: authenticated must not have EXECUTE on assessment_private.current_user_id()'
      using errcode = '42501';
  end if;
  if not pg_catalog.has_function_privilege('assessment_owner', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'Privilege verification failed: assessment_owner missing EXECUTE on assessment_private.current_user_id()'
      using errcode = '42501';
  end if;

  if pg_catalog.has_schema_privilege('assessment_owner', 'auth', 'USAGE') then
    raise exception 'Privilege verification failed: assessment_owner must not hold USAGE on schema auth'
      using errcode = '42501';
  end if;
  if pg_catalog.has_table_privilege('assessment_owner', 'auth.users', 'SELECT') then
    raise exception 'Privilege verification failed: assessment_owner must not hold SELECT on auth.users'
      using errcode = '42501';
  end if;
end;
$$;
