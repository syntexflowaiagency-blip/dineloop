-- TableFlow: integrated lifecycle extensions.
--
-- NOT APPLIED in this environment (no Supabase project is configured).
-- The prototype runtime still persists one JSONB snapshot in `app_states`; this
-- migration keeps the relational target schema in step with the domain model so
-- it can be applied when a project exists.
--
-- Covers: multi-business config, guest tokens/consent, cash payments, payment
-- intents/receipts, loyalty stamps + reward codes, and notification records.

begin;

-- ---------------------------------------------------------------------------
-- Business type and fulfilment modes
-- ---------------------------------------------------------------------------

alter table public.restaurants
  add column if not exists business_type text not null default 'restaurant'
    check (business_type in ('restaurant', 'cafe', 'bakery')),
  add column if not exists fulfilment_modes text[] not null default '{table}'::text[];

alter table public.restaurants
  drop constraint if exists restaurants_fulfilment_modes_check;

alter table public.restaurants
  add constraint restaurants_fulfilment_modes_check
  check (
    cardinality(fulfilment_modes) > 0
    and fulfilment_modes <@ array['table', 'counter', 'pickup']::text[]
  );

-- ---------------------------------------------------------------------------
-- Guest identity and explicit loyalty/marketing consent
-- ---------------------------------------------------------------------------

alter table public.customers
  add column if not exists guest_token text,
  add column if not exists loyalty_consent boolean not null default false,
  add column if not exists loyalty_consent_at timestamptz;

create index if not exists customers_guest_token_lookup
  on public.customers (restaurant_id, guest_token)
  where guest_token is not null;

comment on column public.customers.guest_token is
  'Anonymous browser token. Not an account; never exposed to staff other than the owner/manager customer view.';
comment on column public.customers.loyalty_consent is
  'Explicit opt-in captured at enrollment. Absence means no marketing contact permission.';

-- ---------------------------------------------------------------------------
-- Orders: guest token, cash-pending payment status
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists guest_token text;

-- `received_at`, `served_response` and `served_response_at` are added by
-- 0003_order_received_lifecycle.sql.

alter table public.orders
  drop constraint if exists orders_payment_status_check;

alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in ('unpaid', 'cash_pending', 'pending', 'paid', 'failed', 'refunded'));

create index if not exists orders_guest_token_lookup
  on public.orders (restaurant_id, guest_token)
  where guest_token is not null;

-- ---------------------------------------------------------------------------
-- Payments: cash confirmation, gateway receipts, session linkage
-- ---------------------------------------------------------------------------

alter table public.payments
  add column if not exists session_id text references public.table_sessions(id) on delete set null,
  add column if not exists receipt_number text,
  add column if not exists reconciliation_state text not null default 'not_required'
    check (reconciliation_state in ('not_required', 'pending', 'matched', 'unmatched')),
  add column if not exists cash_confirmed_by text references public.staff(id) on delete set null,
  add column if not exists intent_id text,
  add column if not exists gateway_reference text;

alter table public.payments
  drop constraint if exists payments_method_check;

alter table public.payments
  add constraint payments_method_check
  check (method in ('upi_demo', 'gateway_sandbox', 'cash'));

create unique index if not exists payments_receipt_number_key
  on public.payments (restaurant_id, receipt_number)
  where receipt_number is not null;

comment on column public.payments.cash_confirmed_by is
  'Staff member who physically collected the cash. Null until staff confirmation.';

-- ---------------------------------------------------------------------------
-- Payment intents (online gateway)
-- ---------------------------------------------------------------------------

create table if not exists public.payment_intents (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  session_id text not null references public.table_sessions(id) on delete cascade,
  order_ids text[] not null default '{}'::text[],
  amount_paise integer not null check (amount_paise >= 0),
  tip_paise integer not null default 0 check (tip_paise >= 0),
  gateway text not null check (gateway in ('razorpay_sandbox', 'local_simulator')),
  gateway_order_id text not null,
  status text not null default 'created'
    check (status in ('created', 'pending', 'succeeded', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  failure_reason text not null default '',
  receipt_number text not null,
  processed_event_ids text[] not null default '{}'::text[],
  checkout_key_id text
);

create index if not exists payment_intents_session_lookup
  on public.payment_intents (restaurant_id, session_id, status);

alter table public.payments
  drop constraint if exists payments_intent_fk;

alter table public.payments
  add constraint payments_intent_fk
  foreign key (intent_id) references public.payment_intents(id) on delete set null
  not valid;

-- ---------------------------------------------------------------------------
-- Loyalty: stamps, issued reward codes, redemption history
-- ---------------------------------------------------------------------------

create table if not exists public.loyalty_activity (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_id text references public.customers(id) on delete set null,
  guest_token text not null default '',
  session_id text references public.table_sessions(id) on delete set null,
  order_id text references public.orders(id) on delete set null,
  type text not null check (type in ('visit', 'reward_earned', 'redemption')),
  event_key text not null,
  visits_after integer not null default 0 check (visits_after >= 0),
  reward_description text not null default '',
  note text not null default '',
  redeemed_activity_id text references public.loyalty_activity(id) on delete set null,
  reward_id text,
  created_at timestamptz not null default now(),
  unique (restaurant_id, event_key)
);

create index if not exists loyalty_activity_guest_lookup
  on public.loyalty_activity (restaurant_id, guest_token, created_at desc);

create table if not exists public.loyalty_rewards (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  customer_id text references public.customers(id) on delete set null,
  guest_token text not null default '',
  source_activity_id text not null references public.loyalty_activity(id) on delete cascade,
  code text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'redeemed', 'expired')),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  redeemed_by text references public.staff(id) on delete set null,
  note text not null default '',
  unique (restaurant_id, code),
  unique (source_activity_id)
);

create index if not exists loyalty_rewards_guest_lookup
  on public.loyalty_rewards (restaurant_id, guest_token, status);

alter table public.loyalty_activity
  drop constraint if exists loyalty_activity_reward_fk;

alter table public.loyalty_activity
  add constraint loyalty_activity_reward_fk
  foreign key (reward_id) references public.loyalty_rewards(id) on delete set null
  not valid;

-- ---------------------------------------------------------------------------
-- Staff notification records
-- ---------------------------------------------------------------------------

create table if not exists public.notifications (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  event text not null,
  priority text not null check (priority in ('low', 'normal', 'high', 'urgent')),
  title text not null,
  body text not null default '',
  roles text[] not null default '{}'::text[],
  table_id text references public.tables(id) on delete set null,
  order_id text references public.orders(id) on delete set null,
  request_id text references public.assistance_requests(id) on delete set null,
  read_by text[] not null default '{}'::text[],
  created_at timestamptz not null default now()
);

create index if not exists notifications_recent_lookup
  on public.notifications (restaurant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS baseline for the new tables. The runtime uses the service role through
-- app_states; client roles get no direct access until tenant policies are
-- explicitly designed and tested.
-- ---------------------------------------------------------------------------

alter table public.payment_intents enable row level security;
alter table public.loyalty_activity enable row level security;
alter table public.loyalty_rewards enable row level security;
alter table public.notifications enable row level security;

revoke all on public.payment_intents from anon, authenticated;
revoke all on public.loyalty_activity from anon, authenticated;
revoke all on public.loyalty_rewards from anon, authenticated;
revoke all on public.notifications from anon, authenticated;

grant select, insert, update, delete on public.payment_intents to service_role;
grant select, insert, update, delete on public.loyalty_activity to service_role;
grant select, insert, update, delete on public.loyalty_rewards to service_role;
grant select, insert, update, delete on public.notifications to service_role;

commit;

-- Verification (run manually after applying):
--   select column_name from information_schema.columns
--    where table_name = 'restaurants' and column_name in ('business_type','fulfilment_modes');
--   select column_name from information_schema.columns
--    where table_name = 'payments' and column_name in ('session_id','cash_confirmed_by','receipt_number');
--   select tablename from pg_tables
--    where schemaname = 'public' and tablename in
--      ('payment_intents','loyalty_activity','loyalty_rewards','notifications');
--   -- As anon, all of these must fail:
--   set role anon;
--   select * from public.loyalty_rewards;
--   reset role;
