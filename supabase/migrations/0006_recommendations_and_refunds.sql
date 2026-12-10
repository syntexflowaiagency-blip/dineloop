-- DineLoop: recommendation pairings/telemetry and the refund ledger.
--
-- NOT APPLIED in this local environment (no Supabase project configured).
-- The runtime Supabase adapter stores each restaurant snapshot as JSONB in
-- public.app_states, so these tables are the normalized target schema rather
-- than a dependency of the current build. They keep a staged Postgres database
-- aligned with lib/domain/types.ts and give a future adapter a constrained,
-- auditable home for pairings, recommendation events and refunds.

begin;

-- ---------------------------------------------------------------------------
-- Phase 5: "goes well with" pairings (manual/category/co-occurrence edges).
-- ---------------------------------------------------------------------------

create table if not exists public.menu_item_pairings (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  menu_item_id text not null references public.menu_items(id) on delete cascade,
  recommended_menu_item_id text not null references public.menu_items(id) on delete cascade,
  weight integer not null check (weight between 1 and 100),
  source text not null check (source in ('manual', 'category', 'cooccurrence')),
  created_at timestamptz not null default now(),
  unique (restaurant_id, menu_item_id, recommended_menu_item_id),
  check (menu_item_id <> recommended_menu_item_id)
);

create index if not exists menu_item_pairings_source_lookup
  on public.menu_item_pairings (restaurant_id, menu_item_id);

-- ---------------------------------------------------------------------------
-- Phase 5: recommendation telemetry (impressions and accepts from the strip).
-- Unknown menu items are dropped before persistence, so the foreign key only
-- ever sees live rows.
-- ---------------------------------------------------------------------------

create table if not exists public.recommendation_events (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  menu_item_id text not null references public.menu_items(id) on delete cascade,
  event text not null check (event in ('impression', 'accept')),
  context_menu_item_ids text[] not null default '{}'::text[],
  created_at timestamptz not null default now()
);

create index if not exists recommendation_events_recent_lookup
  on public.recommendation_events (restaurant_id, created_at desc);

create index if not exists recommendation_events_item_lookup
  on public.recommendation_events (restaurant_id, menu_item_id, event);

-- ---------------------------------------------------------------------------
-- Phase 7: ledger-authoritative refunds. DineLoop records the refund locally
-- and never calls the Razorpay refunds API until live credentials exist; a
-- gateway_refund_id is stored when an operator reconciles it manually.
-- ---------------------------------------------------------------------------

alter table public.payment_intents
  add column if not exists refunded_paise integer not null default 0
    check (refunded_paise >= 0),
  add column if not exists refunds jsonb not null default '[]'::jsonb;

alter table public.payment_intents
  drop constraint if exists payment_intents_refund_within_amount_check;

alter table public.payment_intents
  add constraint payment_intents_refund_within_amount_check
  check (refunded_paise <= amount_paise);

alter table public.payments
  add column if not exists refunded_paise integer not null default 0
    check (refunded_paise >= 0);

alter table public.payments
  drop constraint if exists payments_refund_within_amount_check;

alter table public.payments
  add constraint payments_refund_within_amount_check
  check (refunded_paise <= amount_paise);

create table if not exists public.payment_refunds (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  intent_id text not null references public.payment_intents(id) on delete cascade,
  amount_paise integer not null check (amount_paise > 0),
  reason text not null default '',
  gateway_refund_id text not null default '',
  created_by text references public.staff(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists payment_refunds_intent_lookup
  on public.payment_refunds (restaurant_id, intent_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS baseline for the new tables, matching 0004: the API uses the service
-- role, so client roles get no direct access until tenant policies are
-- designed and tested against a staging project.
-- ---------------------------------------------------------------------------

alter table public.menu_item_pairings enable row level security;
alter table public.recommendation_events enable row level security;
alter table public.payment_refunds enable row level security;

revoke all on public.menu_item_pairings from anon, authenticated;
revoke all on public.recommendation_events from anon, authenticated;
revoke all on public.payment_refunds from anon, authenticated;

grant select, insert, update, delete on public.menu_item_pairings to service_role;
grant select, insert, update, delete on public.recommendation_events to service_role;
grant select, insert, update, delete on public.payment_refunds to service_role;

commit;

-- Verification (run manually after applying):
--   select column_name from information_schema.columns
--    where table_name = 'payment_intents' and column_name in ('refunded_paise', 'refunds');
--   select column_name from information_schema.columns
--    where table_name = 'payments' and column_name = 'refunded_paise';
--   select tablename from pg_tables
--    where schemaname = 'public' and tablename in
--      ('menu_item_pairings', 'recommendation_events', 'payment_refunds');
--   -- As anon, all of these must fail:
--   set role anon;
--   select * from public.recommendation_events;
--   select * from public.payment_refunds;
--   reset role;
