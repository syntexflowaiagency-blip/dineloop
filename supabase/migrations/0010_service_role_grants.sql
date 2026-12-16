-- DineLoop: grant the server-side service role the table privileges it needs.
--
-- Supabase projects created by the current CLI do not grant `service_role`
-- access to tables created in a migration. The runtime adapter talks to
-- PostgREST with the service-role key, so without these grants provisioning and
-- staff sign-in fail with `permission denied for table ...`.
--
-- Client-facing roles stay locked out. The relational tables from 0001 keep
-- their tenant RLS policies, but `anon` and `authenticated` lose table
-- privileges entirely: staff/guest traffic must go through the Next.js API,
-- which uses the service role after verifying a staff session or guest token.
--
-- `staff_login_rate_limits` stays inaccessible to every API role; only the
-- security-definer RPC in 0008 may touch it.

begin;

do $$
declare
  t text;
begin
  for t in
    select tablename
    from pg_tables
    where schemaname = 'public'
      and tablename <> 'staff_login_rate_limits'
  loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Keep the shared limiter closed even if the default grant list changes.
revoke all on public.staff_login_rate_limits from anon, authenticated, service_role;

commit;

-- Verification (read-only, run manually):
--   select table_name, grantee, privilege_type
--     from information_schema.role_table_grants
--    where table_schema = 'public' and grantee in ('anon','authenticated')
--    order by table_name, grantee;
--   -- expect no rows
