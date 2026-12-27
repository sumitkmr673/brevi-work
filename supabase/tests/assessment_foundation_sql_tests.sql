-- BreviWork — Phase A SQL Transaction Security & Integrity Tests
-- Run ONLY ON A DISPOSABLE LOCAL SUPABASE INSTANCE (plain PostgreSQL 17 is
-- insufficient unless auth schema, auth.users, auth.uid(), anon/authenticated
-- roles, and JWT claim handling are bootstrapped).
-- Run ONLY AFTER applying 20261226182120_create_assessment_foundation.sql.
-- Wrapped in BEGIN ... ROLLBACK so zero fixture users, banks, or rows persist.
-- NOTE: Uses boolean flag v_raised on EVERY negative test so a test's own FAIL
--       exception can NEVER be swallowed by the expected SQLSTATE handler.
--       Uses top-level SET LOCAL ROLE / JWT claim transitions between phases.
--       Uses pg_has_role() rather than dynamic SET ROLE inside a DO block.
--       Uses synthetic placeholder strings only (NOT real assessment questions).
--       Simultaneous cross-session concurrency tests MUST be run using separate
--       database/HTTP sessions (see assessment_postgrest_checks.md).

begin;

-- ----------------------------------------------------------------------------
-- PHASE 0: Role privileges, exact function ownership & bank fixture setup
-- ----------------------------------------------------------------------------
do $$
begin
  -- Run the exact reusable validators used by the migration itself
  perform assessment_private.assert_assessment_owner_state(current_user);
  perform assessment_private.assert_assessment_function_ownership();

  -- Verify assessment_private.current_user_id() wrapper contract & minimal auth isolation
  declare
    v_fn record;
  begin
    select
      p.prosecdef,
      p.provolatile,
      pg_catalog.pg_get_function_result(p.oid) as ret_type,
      pg_catalog.pg_get_userbyid(p.proowner) as fn_owner,
      p.proconfig,
      p.proacl
    into v_fn
    from pg_catalog.pg_proc p
    where p.oid = pg_catalog.to_regprocedure('assessment_private.current_user_id()');

    if not found then
      raise exception 'FAIL: assessment_private.current_user_id() does not exist' using errcode = 'P9999';
    end if;
    if v_fn.ret_type is distinct from 'uuid' then
      raise exception 'FAIL: current_user_id() return type is %, expected uuid', v_fn.ret_type using errcode = 'P9999';
    end if;
    if not v_fn.prosecdef then
      raise exception 'FAIL: current_user_id() must be SECURITY DEFINER' using errcode = 'P9999';
    end if;
    if v_fn.provolatile is distinct from 's' then
      raise exception 'FAIL: current_user_id() must be STABLE (got %)', v_fn.provolatile using errcode = 'P9999';
    end if;
    if v_fn.fn_owner is distinct from 'postgres' then
      raise exception 'FAIL: current_user_id() owner is %, expected postgres', v_fn.fn_owner using errcode = 'P9999';
    end if;
    if v_fn.proconfig is null or not (v_fn.proconfig @> array['search_path=""']) then
      raise exception 'FAIL: current_user_id() must set search_path = '''' (got %)', v_fn.proconfig using errcode = 'P9999';
    end if;
  end;

  if not pg_catalog.has_function_privilege('assessment_owner', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'FAIL: assessment_owner missing EXECUTE on assessment_private.current_user_id()' using errcode = 'P9999';
  end if;
  if pg_catalog.has_function_privilege('public', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'FAIL: PUBLIC must not have EXECUTE on assessment_private.current_user_id()' using errcode = 'P9999';
  end if;
  if pg_catalog.has_function_privilege('anon', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'FAIL: anon must not have EXECUTE on assessment_private.current_user_id()' using errcode = 'P9999';
  end if;
  if pg_catalog.has_function_privilege('authenticated', 'assessment_private.current_user_id()', 'EXECUTE') then
    raise exception 'FAIL: authenticated must not have EXECUTE on assessment_private.current_user_id()' using errcode = 'P9999';
  end if;
  if pg_catalog.has_schema_privilege('assessment_owner', 'auth', 'USAGE') then
    raise exception 'FAIL: assessment_owner must not have USAGE on schema auth' using errcode = 'P9999';
  end if;
  if pg_catalog.has_table_privilege('assessment_owner', 'auth.users', 'SELECT') then
    raise exception 'FAIL: assessment_owner must not have SELECT on auth.users' using errcode = 'P9999';
  end if;
end;
$$;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
values
  ('11111111-1111-4111-8111-1111111111aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-assess-a@example.invalid', now(), now()),
  ('22222222-2222-4222-8222-2222222222bb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'test-assess-b@example.invalid', now(), now());

do $$
declare
  v_bank_v1 uuid;
  v_bank_v2 uuid;
  v_bad_bank uuid;
  v_dom text;
  v_qid uuid;
  v_pole text;
  i integer;
  v_res jsonb;
  v_raised boolean;
begin
  -- Orphan question bank (in_standard=false, in_extended=false) must FAIL publish (P0001)
  insert into public.assessment_bank_versions (version_key)
  values ('test-bad-orphan-bank')
  returning id into v_bad_bank;

  insert into public.assessment_questions (
    bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text
  )
  values (v_bad_bank, 'orphan_01', 'EI', false, false, 1, 'SYNTHETIC ORPHAN ITEM')
  returning id into v_qid;

  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
  values (v_qid, 1, 'EI', 'E');

  v_raised := false;
  begin
    perform public.publish_assessment_bank(v_bad_bank);
  exception when sqlstate 'P0001' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Bank with orphan question published (expected P0001)' using errcode = 'P9999';
  end if;

  -- Seed v1 draft bank (40 Standard / 80 Extended synthetic placeholders)
  insert into public.assessment_bank_versions (version_key)
  values ('test-v1.0.0-rollback')
  returning id into v_bank_v1;

  foreach v_dom in array array['EI', 'SN', 'TF', 'JP'] loop
    v_pole := left(v_dom, 1);
    for i in 1..18 loop
      insert into public.assessment_questions (
        bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text
      )
      values (
        v_bank_v1,
        lower(v_dom) || '_' || lpad(i::text, 2, '0'),
        v_dom,
        (i <= 8),
        true,
        (array_position(array['EI', 'SN', 'TF', 'JP'], v_dom) - 1) * 18 + i,
        'SYNTHETIC V1 ITEM ' || v_dom || ' ' || i
      )
      returning id into v_qid;

      -- Domain-specific invalid target_pole must be rejected by CHECK constraint (23514)
      if i = 1 and v_dom = 'EI' then
        v_raised := false;
        begin
          insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
          values (v_qid, 1, 'EI', 'S');
        exception when sqlstate '23514' then
          v_raised := true;
        end;
        if not v_raised then
          raise exception 'FAIL: Invalid target_pole accepted for EI (expected 23514)' using errcode = 'P9999';
        end if;
      end if;

      insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
      values (v_qid, 1, v_dom, v_pole);
    end loop;
  end loop;

  for i in 1..8 loop
    insert into public.assessment_questions (
      bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text
    )
    values (
      v_bank_v1, 'wp_' || lpad(i::text, 2, '0'), 'WORK_PREF', true, true, 72 + i, 'SYNTHETIC V1 WP ' || i
    )
    returning id into v_qid;

    insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
    values (v_qid, 1, 'WORK_PREF', 'PREF');
  end loop;

  -- Publish v1
  v_res := public.publish_assessment_bank(v_bank_v1);
  if (v_res->>'status') <> 'published' then
    raise exception 'FAIL: publish_assessment_bank v1 did not publish' using errcode = 'P9999';
  end if;

  -- Published-bank immutability checks
  v_raised := false;
  begin
    update public.assessment_questions set prompt_text = 'mutated' where bank_version_id = v_bank_v1;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Mutated published question' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    update assessment_private.assessment_question_scoring set reverse_scored = true
    where question_id in (select id from public.assessment_questions where bank_version_id = v_bank_v1 limit 1);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Mutated published scoring metadata' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    update public.assessment_bank_versions set status = 'draft' where id = v_bank_v1;
  exception when sqlstate 'P0009' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Reverted published bank to draft' using errcode = 'P9999';
  end if;

  -- Seed v2 draft bank (ei_01 wording_version=2, sn_01 scoring_version=2)
  insert into public.assessment_bank_versions (version_key)
  values ('test-v2.0.0-rollback')
  returning id into v_bank_v2;

  foreach v_dom in array array['EI', 'SN', 'TF', 'JP'] loop
    v_pole := left(v_dom, 1);
    for i in 1..18 loop
      insert into public.assessment_questions (
        bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text,
        wording_version, scoring_version
      )
      values (
        v_bank_v2,
        lower(v_dom) || '_' || lpad(i::text, 2, '0'),
        v_dom,
        (i <= 8),
        true,
        (array_position(array['EI', 'SN', 'TF', 'JP'], v_dom) - 1) * 18 + i,
        'SYNTHETIC V2 ITEM ' || v_dom || ' ' || i,
        case when v_dom = 'EI' and i = 1 then 2 else 1 end,
        case when v_dom = 'SN' and i = 1 then 2 else 1 end
      )
      returning id into v_qid;

      insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
      values (
        v_qid,
        case when v_dom = 'SN' and i = 1 then 2 else 1 end,
        v_dom,
        v_pole
      );
    end loop;
  end loop;

  for i in 1..8 loop
    insert into public.assessment_questions (
      bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text
    )
    values (
      v_bank_v2, 'wp_' || lpad(i::text, 2, '0'), 'WORK_PREF', true, true, 72 + i, 'SYNTHETIC V2 WP ' || i
    )
    returning id into v_qid;

    insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole)
    values (v_qid, 1, 'WORK_PREF', 'PREF');
  end loop;

  perform set_config('test.bank_v1', v_bank_v1::text, true);
  perform set_config('test.bank_v2', v_bank_v2::text, true);
end;
$$;

-- ----------------------------------------------------------------------------
-- PHASE 1: anon role denial (top-level role switch)
-- ----------------------------------------------------------------------------
set local role anon;

do $$
declare
  v_raised boolean;
begin
  v_raised := false;
  begin
    perform count(*) from public.assessment_attempts;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: anon read attempts' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard');
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: anon called start_assessment_attempt' using errcode = 'P9999';
  end if;
end;
$$;

reset role;

-- ----------------------------------------------------------------------------
-- PHASE 2: Authenticated User A (initial -> replacement -> complete) on v1
-- ----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-1111111111aa","role":"authenticated","aud":"authenticated"}', true);

do $$
declare
  v_user_a uuid := '11111111-1111-4111-8111-1111111111aa';
  v_bank_v1 uuid := current_setting('test.bank_v1')::uuid;
  v_first_attempt uuid;
  v_std_attempt uuid;
  v_std_q record;
  v_ext_only_q record;
  v_res jsonb;
  v_rows integer;
  v_raised boolean;
  v_old_status text;
begin
  if pg_catalog.pg_has_role('authenticated', 'assessment_owner', 'member') then
    raise exception 'FAIL: authenticated must not be a member of assessment_owner' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.publish_assessment_bank(v_bank_v1);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated called publish_assessment_bank' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform count(*) from assessment_private.assessment_question_scoring;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated read private scoring metadata' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    insert into public.assessment_attempts (user_id, bank_version_id, version)
    values (v_user_a, v_bank_v1, 'standard');
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: direct INSERT into attempts succeeded' using errcode = 'P9999';
  end if;

  -- NULL p_version explicitly rejected (23514)
  v_raised := false;
  begin
    perform public.start_assessment_attempt(null);
  exception when sqlstate '23514' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: NULL p_version allowed' using errcode = 'P9999';
  end if;

  -- Non-NULL replace_attempt_id with NO active attempt -> P0011
  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard', '99999999-9999-4999-8999-999999999999');
  exception when sqlstate 'P0011' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: replace_attempt_id accepted with no active attempt' using errcode = 'P9999';
  end if;

  select * into v_std_q from public.assessment_questions where bank_version_id = v_bank_v1 and in_standard = true limit 1;
  select * into v_ext_only_q from public.assessment_questions where bank_version_id = v_bank_v1 and in_standard = false limit 1;

  -- Start initial attempt, then replace it atomically using its EXACT active ID
  v_res := public.start_assessment_attempt('extended');
  v_first_attempt := (v_res->>'attempt_id')::uuid;

  -- Active exists + NULL replace_attempt_id -> P0010
  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard');
  exception when sqlstate 'P0010' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: duplicate active attempt allowed' using errcode = 'P9999';
  end if;

  -- Active exists + stale/different replace_attempt_id -> P0011
  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard', '99999999-9999-4999-8999-999999999999');
  exception when sqlstate 'P0011' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: stale replace_attempt_id accepted' using errcode = 'P9999';
  end if;

  -- Successful replacement with EXACT active attempt ID
  v_res := public.start_assessment_attempt('standard', v_first_attempt);
  v_std_attempt := (v_res->>'attempt_id')::uuid;
  select status into v_old_status from public.assessment_attempts where id = v_first_attempt;
  if v_old_status <> 'abandoned' or (v_res->>'replaced_attempt_id')::uuid <> v_first_attempt then
    raise exception 'FAIL: exact replacement did not abandon previous attempt' using errcode = 'P9999';
  end if;

  -- Direct lifecycle column update denied
  v_raised := false;
  begin
    update public.assessment_attempts set status = 'completed' where id = v_std_attempt;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: direct status update succeeded' using errcode = 'P9999';
  end if;

  -- Invalid last_question_key rejected (23514)
  v_raised := false;
  begin
    update public.assessment_attempts set last_question_key = 'does_not_exist' where id = v_std_attempt;
  exception when sqlstate '23514' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: non-existent last_question_key accepted' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    update public.assessment_attempts set last_question_key = v_ext_only_q.question_key where id = v_std_attempt;
  exception when sqlstate '23514' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Extended-only last_question_key accepted on Standard attempt' using errcode = 'P9999';
  end if;

  -- Valid last_question_key succeeds
  update public.assessment_attempts set last_question_key = v_std_q.question_key where id = v_std_attempt;

  -- Protected response metadata INSERT denied by column-level INSERT grant (42501)
  v_raised := false;
  begin
    insert into public.assessment_responses (attempt_id, user_id, bank_version_id, question_id, question_key, value)
    values (v_std_attempt, v_user_a, v_bank_v1, v_std_q.id, v_std_q.question_key, 4);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated inserted protected column user_id' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    insert into public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value, carried_from_attempt_id)
    values (v_std_attempt, v_bank_v1, v_std_q.id, v_std_q.question_key, 4, v_first_attempt);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated inserted protected column carried_from_attempt_id' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    insert into public.assessment_responses (id, attempt_id, bank_version_id, question_id, question_key, value)
    values (gen_random_uuid(), v_std_attempt, v_bank_v1, v_std_q.id, v_std_q.question_key, 4);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated inserted protected column id' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    insert into public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value, answered_at)
    values (v_std_attempt, v_bank_v1, v_std_q.id, v_std_q.question_key, 4, '2000-01-01T00:00:00Z');
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated inserted protected column answered_at' using errcode = 'P9999';
  end if;

  -- Extended-only question rejected on Standard attempt (omitting user_id -> DEFAULT auth.uid())
  v_raised := false;
  begin
    insert into public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value)
    values (v_std_attempt, v_bank_v1, v_ext_only_q.id, v_ext_only_q.question_key, 4);
  exception when sqlstate '23514' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Extended-only question accepted on Standard attempt' using errcode = 'P9999';
  end if;

  -- Incomplete submit -> completed: false
  v_res := public.complete_assessment_attempt(v_std_attempt);
  if (v_res->>'completed')::boolean <> false or (v_res->>'status') <> 'in_progress' then
    raise exception 'FAIL: incomplete attempt marked completed' using errcode = 'P9999';
  end if;

  -- Answer all 40 Standard questions (client-permitted columns only; user_id via DEFAULT auth.uid())
  insert into public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value)
  select v_std_attempt, v_bank_v1, q.id, q.question_key, 4
  from public.assessment_questions q
  where q.bank_version_id = v_bank_v1 and q.in_standard = true;

  -- Protected response metadata UPDATE denied by column-level UPDATE grant (42501)
  v_raised := false;
  begin
    update public.assessment_responses set carried_from_attempt_id = v_first_attempt
    where attempt_id = v_std_attempt and question_id = v_std_q.id;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated updated protected column carried_from_attempt_id' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    update public.assessment_responses set answered_at = '2000-01-01T00:00:00Z'
    where attempt_id = v_std_attempt and question_id = v_std_q.id;
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: authenticated updated protected column answered_at' using errcode = 'P9999';
  end if;

  v_res := public.complete_assessment_attempt(v_std_attempt);
  if (v_res->>'completed')::boolean <> true or (v_res->>'status') <> 'completed' then
    raise exception 'FAIL: Standard completion failed' using errcode = 'P9999';
  end if;

  -- Double complete -> P0009 (NOT 23505 or P0002) and status stays 'completed'
  v_raised := false;
  begin
    perform public.complete_assessment_attempt(v_std_attempt);
  exception when sqlstate 'P0009' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: double complete succeeded' using errcode = 'P9999';
  end if;
  select status into v_old_status from public.assessment_attempts where id = v_std_attempt;
  if v_old_status is distinct from 'completed' then
    raise exception 'FAIL: completed status changed to %', v_old_status using errcode = 'P9999';
  end if;

  -- Abandoning a completed attempt -> P0009 and status stays 'completed'
  v_raised := false;
  begin
    perform public.abandon_assessment_attempt(v_std_attempt);
  exception when sqlstate 'P0009' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: abandoning completed attempt succeeded' using errcode = 'P9999';
  end if;
  select status into v_old_status from public.assessment_attempts where id = v_std_attempt;
  if v_old_status is distinct from 'completed' then
    raise exception 'FAIL: completed status changed after abandon attempt to %', v_old_status using errcode = 'P9999';
  end if;

  -- Abandoning an already-abandoned attempt -> P0009 and status stays 'abandoned'
  v_raised := false;
  begin
    perform public.abandon_assessment_attempt(v_first_attempt);
  exception when sqlstate 'P0009' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: double abandon succeeded' using errcode = 'P9999';
  end if;

  -- Completing an abandoned attempt -> P0009 and status stays 'abandoned'
  v_raised := false;
  begin
    perform public.complete_assessment_attempt(v_first_attempt);
  exception when sqlstate 'P0009' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: completing abandoned attempt succeeded' using errcode = 'P9999';
  end if;
  select status into v_old_status from public.assessment_attempts where id = v_first_attempt;
  if v_old_status is distinct from 'abandoned' then
    raise exception 'FAIL: abandoned status changed to %', v_old_status using errcode = 'P9999';
  end if;

  -- Nonexistent attempt -> P0002 for both complete and abandon
  v_raised := false;
  begin
    perform public.complete_assessment_attempt('88888888-8888-4888-8888-888888888888');
  exception when sqlstate 'P0002' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: complete accepted nonexistent attempt' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.abandon_assessment_attempt('88888888-8888-4888-8888-888888888888');
  exception when sqlstate 'P0002' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: abandon accepted nonexistent attempt' using errcode = 'P9999';
  end if;

  -- Completed response mutation denied; explicitly distinguish RLS vs trigger vs privilege
  -- Expected: 0 affected rows via RLS (response_update_own USING clause checks in_progress),
  -- or P0009 (lifecycle trigger), or 42501 (insufficient privilege).
  begin
    update public.assessment_responses set value = 2
    where attempt_id = v_std_attempt and question_id = v_std_q.id;
    get diagnostics v_rows = row_count;
    if v_rows <> 0 then
      raise exception 'FAIL: mutated % response rows on completed attempt', v_rows using errcode = 'P9999';
    end if;
    raise notice 'Completed response mutation blocked by RLS (0 rows affected)';
  exception when sqlstate 'P0009' then
    raise notice 'Completed response mutation blocked by trigger (P0009)';
  when sqlstate '42501' then
    raise notice 'Completed response mutation blocked by privilege (42501)';
  end;

  -- Verify the stored response value remained unchanged (4)
  select value into v_rows
  from public.assessment_responses
  where attempt_id = v_std_attempt and question_id = v_std_q.id;
  if v_rows is distinct from 4 then
    raise exception 'FAIL: completed response value changed (expected 4, got %)', v_rows using errcode = 'P9999';
  end if;

  -- Generic start_assessment_attempt MUST reject after completed Standard
  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard');
  exception when sqlstate 'P0012' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: Standard retake allowed via start_assessment_attempt' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.start_assessment_attempt('extended');
  exception when sqlstate 'P0012' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: start_assessment_attempt bypassed start_extended_upgrade' using errcode = 'P9999';
  end if;

  perform set_config('test.std_attempt', v_std_attempt::text, true);
end;
$$;

reset role;

-- ----------------------------------------------------------------------------
-- PHASE 3: Publish v2 (ei_01 wording_version=2, sn_01 scoring_version=2)
-- ----------------------------------------------------------------------------
do $$
declare
  v_bank_v2 uuid := current_setting('test.bank_v2')::uuid;
  v_res jsonb;
begin
  v_res := public.publish_assessment_bank(v_bank_v2);
  if (v_res->>'is_active')::boolean <> true then
    raise exception 'FAIL: v2 did not become active' using errcode = 'P9999';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- PHASE 4: User A upgrade (38/40 carried) -> complete -> Extended retake replace
-- ----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-1111111111aa","role":"authenticated","aud":"authenticated"}', true);

do $$
declare
  v_user_a uuid := '11111111-1111-4111-8111-1111111111aa';
  v_bank_v2 uuid := current_setting('test.bank_v2')::uuid;
  v_ext_attempt uuid;
  v_ext_retake_1 uuid;
  v_ext_retake_2 uuid;
  v_res jsonb;
  v_rows integer;
  v_old_status text;
  v_raised boolean;
begin
  v_res := public.start_extended_upgrade();
  v_ext_attempt := (v_res->>'attempt_id')::uuid;

  if (v_res->>'carried_over_count')::integer <> 38 then
    raise exception 'FAIL: expected 38 carried responses, got %', v_res->>'carried_over_count' using errcode = 'P9999';
  end if;

  select count(*) into v_rows
  from public.assessment_responses r
  where r.attempt_id = v_ext_attempt and r.question_key in ('ei_01', 'sn_01');
  if v_rows <> 0 then
    raise exception 'FAIL: incompatible ei_01 or sn_01 carried over' using errcode = 'P9999';
  end if;

  select count(*) into v_rows
  from public.assessment_responses r
  join public.assessment_questions q on q.id = r.question_id
  where r.attempt_id = v_ext_attempt and q.in_standard = false;
  if v_rows <> 0 then
    raise exception 'FAIL: Extended-only question received carried response' using errcode = 'P9999';
  end if;

  -- Answer remaining 42 questions (client-permitted columns only; user_id via DEFAULT auth.uid())
  insert into public.assessment_responses (attempt_id, bank_version_id, question_id, question_key, value)
  select v_ext_attempt, v_bank_v2, q.id, q.question_key, 3
  from public.assessment_questions q
  where q.bank_version_id = v_bank_v2
    and q.in_extended = true
    and not exists (
      select 1 from public.assessment_responses r
      where r.attempt_id = v_ext_attempt and r.question_id = q.id
    );

  v_res := public.complete_assessment_attempt(v_ext_attempt);
  if (v_res->>'completed')::boolean <> true then
    raise exception 'FAIL: Extended completion failed' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.start_assessment_attempt('extended');
  exception when sqlstate 'P0012' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: start_assessment_attempt bypassed start_extended_retake' using errcode = 'P9999';
  end if;

  -- Extended retake + successful replacement with exact active retake ID
  v_res := public.start_extended_retake();
  v_ext_retake_1 := (v_res->>'attempt_id')::uuid;

  v_res := public.start_extended_retake(v_ext_retake_1);
  v_ext_retake_2 := (v_res->>'attempt_id')::uuid;

  select status into v_old_status from public.assessment_attempts where id = v_ext_retake_1;
  if v_old_status <> 'abandoned' or v_ext_retake_2 is null then
    raise exception 'FAIL: Extended retake replacement did not abandon retake 1' using errcode = 'P9999';
  end if;

  perform set_config('test.ext_retake_2', v_ext_retake_2::text, true);
end;
$$;

reset role;

-- ----------------------------------------------------------------------------
-- PHASE 5: User B isolation (incl. cross-user replace_attempt_id rejection)
-- ----------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-2222222222bb","role":"authenticated","aud":"authenticated"}', true);

do $$
declare
  v_std_attempt uuid := current_setting('test.std_attempt')::uuid;
  v_user_a_active uuid := current_setting('test.ext_retake_2')::uuid;
  v_cnt integer;
  v_raised boolean;
begin
  select count(*) into v_cnt from public.assessment_attempts where id = v_std_attempt;
  if v_cnt <> 0 then
    raise exception 'FAIL: User B read User A attempt' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.complete_assessment_attempt(v_std_attempt);
  exception when sqlstate 'P0002' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: User B completed User A attempt' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.abandon_assessment_attempt(v_user_a_active);
  exception when sqlstate 'P0002' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: User B abandoned User A active attempt' using errcode = 'P9999';
  end if;

  v_raised := false;
  begin
    perform public.start_extended_upgrade();
  exception when sqlstate 'P0012' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: User B upgraded without completed Standard' using errcode = 'P9999';
  end if;

  -- User B cannot use User A's active attempt ID as p_replace_attempt_id
  v_raised := false;
  begin
    perform public.start_assessment_attempt('standard', v_user_a_active);
  exception when sqlstate 'P0011' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: User B accepted User A attempt ID as replacement' using errcode = 'P9999';
  end if;
end;
$$;

reset role;

-- ----------------------------------------------------------------------------
-- PHASE 6: Pre-rollback final state verification (as migration role)
-- ----------------------------------------------------------------------------
do $$
declare
  v_user_a uuid := '11111111-1111-4111-8111-1111111111aa';
  v_user_b uuid := '22222222-2222-4222-8222-2222222222bb';
  v_bank_v1 uuid := current_setting('test.bank_v1')::uuid;
  v_bank_v2 uuid := current_setting('test.bank_v2')::uuid;
  v_cnt integer;
  v_v1_active boolean;
  v_v2_active boolean;
begin
  -- Attempt counts and statuses for User A:
  -- 1 abandoned initial + 1 completed standard + 1 completed extended
  -- + 1 abandoned retake + 1 in_progress retake = 5 total
  select count(*) into v_cnt from public.assessment_attempts where user_id = v_user_a;
  if v_cnt <> 5 then
    raise exception 'FAIL: expected 5 total attempts for User A, got %', v_cnt using errcode = 'P9999';
  end if;

  select count(*) into v_cnt from public.assessment_attempts where user_id = v_user_a and status = 'abandoned';
  if v_cnt <> 2 then
    raise exception 'FAIL: expected 2 abandoned attempts for User A, got %', v_cnt using errcode = 'P9999';
  end if;

  select count(*) into v_cnt from public.assessment_attempts where user_id = v_user_a and status = 'completed';
  if v_cnt <> 2 then
    raise exception 'FAIL: expected 2 completed attempts for User A, got %', v_cnt using errcode = 'P9999';
  end if;

  select count(*) into v_cnt from public.assessment_attempts where user_id = v_user_a and status = 'in_progress';
  if v_cnt <> 1 then
    raise exception 'FAIL: expected 1 in_progress attempt for User A, got %', v_cnt using errcode = 'P9999';
  end if;

  -- User B should have zero attempts
  select count(*) into v_cnt from public.assessment_attempts where user_id = v_user_b;
  if v_cnt <> 0 then
    raise exception 'FAIL: expected 0 attempts for User B, got %', v_cnt using errcode = 'P9999';
  end if;

  -- Total responses for User A: 40 (Standard) + 80 (Extended) = 120
  select count(*) into v_cnt from public.assessment_responses where user_id = v_user_a;
  if v_cnt <> 120 then
    raise exception 'FAIL: expected 120 total responses for User A, got %', v_cnt using errcode = 'P9999';
  end if;

  -- Bank activation state: v2 active, v1 inactive
  select is_active into v_v1_active from public.assessment_bank_versions where id = v_bank_v1;
  select is_active into v_v2_active from public.assessment_bank_versions where id = v_bank_v2;
  if v_v1_active is distinct from false or v_v2_active is distinct from true then
    raise exception 'FAIL: unexpected bank activation state (v1=%, v2=%)', v_v1_active, v_v2_active using errcode = 'P9999';
  end if;

  raise notice 'ALL_PHASE_A_SQL_TESTS_PASSED';
end;
$$;

rollback;
