-- BreviWork — Disposable Database Negative Tests: Migration Validators
-- RUN ONLY ON A DISPOSABLE LOCAL SUPABASE INSTANCE (plain PostgreSQL 17 is
-- insufficient unless auth schema, auth.users, auth.uid(), anon/authenticated
-- roles, and JWT claim handling are bootstrapped).
-- Run AFTER applying 20261226182120_create_assessment_foundation.sql.
-- DO NOT RUN ON SUPABASE CLOUD OR PRODUCTION.
--
-- Exercises the REAL migration validation functions:
--   - assessment_private.assert_assessment_owner_state(text)
--   - assessment_private.assert_assessment_function_ownership()
--
-- All mutations are wrapped in BEGIN ... ROLLBACK with SAVEPOINTs so each
-- negative assertion runs cleanly against the real validator logic, and
-- baseline validators are re-run after every savepoint rollback.

begin;

-- ----------------------------------------------------------------------------
-- 1. Baseline: freshly migrated state MUST pass both real validators
-- ----------------------------------------------------------------------------
select assessment_private.assert_assessment_owner_state(current_user);
select assessment_private.assert_assessment_function_ownership();

-- ----------------------------------------------------------------------------
-- 2. Existing assessment_owner / assessment_private fail-closed test
-- ----------------------------------------------------------------------------
-- NOTE: Fail-closed creation checks live in the top-level migration file
-- (20261226182120_create_assessment_foundation.sql) and cannot be genuinely
-- tested by simulating an IF EXISTS check inside this post-migration script.
-- To verify them against the REAL migration SQL, use a separate fresh
-- disposable local Supabase database (see assessment_postgrest_checks.md):
--   Case A (existing role):
--     1. Pre-create: CREATE ROLE assessment_owner NOLOGIN;
--     2. Execute 20261226182120_create_assessment_foundation.sql
--     3. Expect SQLSTATE 42501 ('Role assessment_owner already exists...')
--        and verify the pre-existing role was NOT modified or dropped.
--   Case B (existing schema):
--     1. On a second fresh DB, pre-create: CREATE SCHEMA assessment_private;
--     2. Execute 20261226182120_create_assessment_foundation.sql
--     3. Expect SQLSTATE 42501 ('Schema assessment_private already exists...')
--        and verify the pre-existing schema was NOT altered or dropped.

-- ----------------------------------------------------------------------------
-- 3. Unexpected direct membership rejected by assert_assessment_owner_state()
-- ----------------------------------------------------------------------------
savepoint sp_direct_member;
create role dummy_direct_member nologin noinherit nocreatedb nocreaterole nosuperuser nobypassrls;
grant assessment_owner to dummy_direct_member;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted unexpected direct member' using errcode = 'P9999';
  end if;
  if not pg_catalog.pg_has_role('dummy_direct_member', 'assessment_owner', 'member') then
    raise exception 'FAIL: dummy_direct_member was silently revoked' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_direct_member;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 4. Unexpected SET OPTION on current_user rejected by assert_assessment_owner_state()
-- ----------------------------------------------------------------------------
savepoint sp_set_option;
do $$
declare
  v_raised boolean := false;
begin
  execute pg_catalog.format('grant assessment_owner to %I with set true, inherit false', current_user);
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted SET TRUE on current_user' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_set_option;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 5. Unexpected INHERIT OPTION on current_user rejected by assert_assessment_owner_state()
-- ----------------------------------------------------------------------------
savepoint sp_inherit_option;
do $$
declare
  v_raised boolean := false;
begin
  execute pg_catalog.format('grant assessment_owner to %I with inherit true, set false', current_user);
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted INHERIT TRUE on current_user' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_inherit_option;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 6. Unexpected ADMIN OPTION granted to another role rejected by validator
-- ----------------------------------------------------------------------------
savepoint sp_admin_member;
create role dummy_admin_member nologin noinherit nocreatedb nocreaterole nosuperuser nobypassrls;
grant assessment_owner to dummy_admin_member with admin true;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted unexpected ADMIN member' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_admin_member;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 7. Incorrect final expected member rejected (e.g. missing ADMIN OPTION / wrong role)
-- ----------------------------------------------------------------------------
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state('nonexistent_expected_admin');
  exception when sqlstate '42501' then
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted wrong expected member' using errcode = 'P9999';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. Role attribute checks (LOGIN, INHERIT, CREATEDB, CREATEROLE, SUPERUSER, BYPASSRLS)
-- ----------------------------------------------------------------------------
savepoint sp_attr_login;
alter role assessment_owner login;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for LOGIN: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted LOGIN' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_login;
select assessment_private.assert_assessment_owner_state(current_user);

savepoint sp_attr_inherit;
alter role assessment_owner inherit;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for INHERIT: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted INHERIT' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_inherit;
select assessment_private.assert_assessment_owner_state(current_user);

savepoint sp_attr_createdb;
alter role assessment_owner createdb;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for CREATEDB: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted CREATEDB' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_createdb;
select assessment_private.assert_assessment_owner_state(current_user);

savepoint sp_attr_createrole;
alter role assessment_owner createrole;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for CREATEROLE: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted CREATEROLE' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_createrole;
select assessment_private.assert_assessment_owner_state(current_user);

savepoint sp_attr_superuser;
do $$
declare
  v_raised boolean := false;
begin
  if not (select rolsuper from pg_catalog.pg_roles where rolname = current_user) then
    raise notice 'SKIP_SUPERUSER_ATTR_TEST: current_user (%) is not a superuser; re-run this test under a superuser role (e.g. supabase_admin) to verify assert_assessment_owner_state() rejects SUPERUSER', current_user;
    return;
  end if;
  alter role assessment_owner superuser;
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for SUPERUSER: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted SUPERUSER' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_superuser;
select assessment_private.assert_assessment_owner_state(current_user);

savepoint sp_attr_bypassrls;
alter role assessment_owner bypassrls;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner has unsafe privileges%' then
      raise exception 'FAIL: unexpected 42501 message for BYPASSRLS: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted BYPASSRLS' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_attr_bypassrls;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 9. Unexpected parent-role membership held BY assessment_owner
-- ----------------------------------------------------------------------------
savepoint sp_parent_role;
create role dummy_parent_role nologin noinherit nocreatedb nocreaterole nosuperuser nobypassrls;
grant dummy_parent_role to assessment_owner;
do $$
declare
  v_raised boolean := false;
begin
  begin
    perform assessment_private.assert_assessment_owner_state(current_user);
  exception when sqlstate '42501' then
    if sqlerrm not like '%assessment_owner inherits role dummy_parent_role%' then
      raise exception 'FAIL: unexpected 42501 message for parent role: %', sqlerrm using errcode = 'P9999';
    end if;
    v_raised := true;
  end;
  if not v_raised then
    raise exception 'FAIL: assert_assessment_owner_state accepted parent role membership' using errcode = 'P9999';
  end if;
end;
$$;
rollback to savepoint sp_parent_role;
select assessment_private.assert_assessment_owner_state(current_user);

-- ----------------------------------------------------------------------------
-- 10. Incorrect function owner rejected for EACH of the 6 privileged functions
-- ----------------------------------------------------------------------------
savepoint sp_fn_owner;
do $$
declare
  v_sig text;
  v_raised boolean;
  v_orig_user text := current_user;
  v_sigs text[] := array[
    'public.start_assessment_attempt(text, uuid)',
    'public.abandon_assessment_attempt(uuid)',
    'public.complete_assessment_attempt(uuid)',
    'public.start_extended_upgrade(uuid)',
    'public.start_extended_retake(uuid)',
    'public.publish_assessment_bank(uuid)'
  ];
begin
  if not (select rolsuper from pg_catalog.pg_roles where rolname = v_orig_user) then
    raise notice 'SKIP_FN_OWNER_TEST: current_user (%) is not a superuser; re-run Test #10 under a superuser role (e.g. supabase_admin) to verify all 6 function ownership checks', v_orig_user;
    return;
  end if;

  foreach v_sig in array v_sigs loop
    begin
      execute pg_catalog.format('alter function %s owner to postgres', v_sig);
      v_raised := false;
      begin
        perform assessment_private.assert_assessment_function_ownership();
      exception when sqlstate '42501' then
        if sqlerrm not like '%' || v_sig || '%expected assessment_owner%' then
          raise exception 'FAIL: unexpected 42501 message for %: %', v_sig, sqlerrm using errcode = 'P9999';
        end if;
        raise notice 'FN_OWNER_REJECTED: % -> sqlstate=42501 msg=%', v_sig, sqlerrm;
        v_raised := true;
      end;
      if not v_raised then
        raise exception 'FAIL: assert_assessment_function_ownership accepted wrong owner for %', v_sig using errcode = 'P9999';
      end if;
      -- Raise sentinel inside inner block to roll back this iteration's owner change cleanly
      raise exception 'ITER_ROLLBACK' using errcode = 'P8888';
    exception when sqlstate 'P8888' then
      perform assessment_private.assert_assessment_owner_state('postgres');
      perform assessment_private.assert_assessment_function_ownership();
    end;
  end loop;
end;
$$;
rollback to savepoint sp_fn_owner;

-- Verify both role membership state and function ownership are fully restored
select assessment_private.assert_assessment_owner_state(current_user);
select assessment_private.assert_assessment_function_ownership();

do $$
begin
  raise notice 'ALL_NEGATIVE_VALIDATOR_TESTS_PASSED';
end;
$$;

rollback;
