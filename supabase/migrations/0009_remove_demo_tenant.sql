-- DineLoop: remove the prototype demo tenant before production cut-over.
--
-- 0001_initial.sql seeded `rest_olive_kitchen` so the local demo could render a
-- snapshot. Production must never ship that demo tenant, its snapshot, or any
-- demo staff/guest rows, so this migration deletes it. Dependent rows are
-- removed by the existing `on delete cascade` foreign keys.
--
-- It also reasserts the snapshot-table lockdown from 0002: a dashboard toggle or
-- a recreated project can re-add `app_states` to the Realtime publication or
-- restore client grants, and no migration should depend on that staying put.

begin;

delete from public.restaurants
where id = 'rest_olive_kitchen'
   or slug = 'olive-kitchen';

do $$
begin
  alter publication supabase_realtime drop table public.app_states;
exception
  when undefined_object then null;
  when others then null;
end $$;

alter table public.app_states enable row level security;
alter table public.app_states force row level security;

revoke all on public.app_states from anon, authenticated;
grant select, insert, update, delete on public.app_states to service_role;

commit;

-- Verification (read-only, run manually):
--   select count(*) from public.restaurants where id = 'rest_olive_kitchen';
--   -- expect 0
--   select tablename from pg_publication_tables
--    where pubname = 'supabase_realtime' and tablename = 'app_states';
--   -- expect no rows
