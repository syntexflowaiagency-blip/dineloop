-- TableFlow — lock down the prototype snapshot table.
--
-- IMPORTANT: This migration has NOT been applied to a live Supabase project in
-- this repository's development environment. Review it, then run it in the SQL
-- editor (or with `supabase db push`) against a project you control.
--
-- Access model after this migration
-- --------------------------------
-- * `public.app_states` holds the server-managed restaurant snapshot JSONB.
-- * Anonymous (`anon`) and end-user (`authenticated`) roles can no longer read or
--   write it. Browser code must go through the Next.js API routes, which apply
--   staff session checks and the guest data boundary before returning anything.
-- * Only the server-side service role (`SUPABASE_SERVICE_ROLE_KEY`, used by
--   `lib/data/supabase-adapter.ts`) can select/insert/update the snapshot.
-- * The service-role key must never appear in browser code or `NEXT_PUBLIC_*`.
-- * Realtime: the browser client no longer needs direct access. If you keep the
--   Supabase Realtime subscription, serve it from an authenticated server route
--   instead of exposing the table to anon.
--
-- Relational tables created by 0001_initial.sql already use tenant policies
-- based on `auth.jwt() ->> 'restaurant_id'` for the `authenticated` role.

begin;

-- Remove the prototype's anonymous read/write policies.
drop policy if exists "demo anon read snapshot" on public.app_states;
drop policy if exists "demo anon write snapshot" on public.app_states;

-- Make sure row level security is actually enforced for this table.
alter table public.app_states enable row level security;
alter table public.app_states force row level security;

-- Defence in depth: drop table-level privileges for client-facing roles.
revoke all on public.app_states from anon;
revoke all on public.app_states from authenticated;

-- Preserve server-side access for the service role.
grant select, insert, update, delete on public.app_states to service_role;

-- The snapshot table is intentionally not readable through the Data API by anon
-- or authenticated users. Keep it out of the Realtime publication for clients.
do $$
begin
  alter publication supabase_realtime drop table public.app_states;
exception
  when undefined_object then null;
  when others then
    -- Publication membership differs by project; not fatal.
    null;
end $$;

commit;

-- Verification (run manually):
--   select * from pg_policies where tablename = 'app_states';
--   -- expect no policies for anon/authenticated, or only a service-role policy.
--
--   -- As anon, this must fail:
--   set role anon;
--   select * from public.app_states;
--   reset role;
