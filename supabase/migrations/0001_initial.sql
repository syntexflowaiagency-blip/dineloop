-- TableFlow initial schema and RLS baseline.
--
-- NOTE: The current prototype adapter persists a restaurant snapshot as JSONB in
-- `app_states` so the demo can run without credentials. The relational tables
-- below describe the target data model from docs/DATA_MODEL.md. IDs are `text`
-- here to match the stable string IDs used by the seeded demo; convert to
-- `uuid` with gen_random_uuid() before production use.
--
-- This migration has NOT been applied in this environment (no Supabase project
-- is configured). Run it only after reviewing tenant and auth policies.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Restaurants and identity
-- ---------------------------------------------------------------------------

create table if not exists public.restaurants (
  id text primary key,
  slug text not null unique,
  name text not null,
  tagline text not null default '',
  logo_text text not null default 'TF',
  logo_url text not null default '',
  theme jsonb not null default '{"primary":"#153C35","primaryDark":"#102F2A","accent":"#D6E8DD","surface":"#F6F3EC","ink":"#252825","source":"default"}'::jsonb,
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  gstin text not null default '',
  setup_completed boolean not null default false,
  currency text not null default 'INR',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.staff (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  role text not null check (role in ('owner', 'manager', 'waiter', 'kitchen')),
  account_status text not null default 'active' check (account_status in ('active', 'disabled')),
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text,
  phone text,
  consent_status text not null default 'none'
    check (consent_status in ('none', 'marketing_opt_in', 'marketing_opt_out')),
  consent_recorded_at timestamptz,
  loyalty_points integer not null default 0 check (loyalty_points >= 0),
  visits integer not null default 0 check (visits >= 0),
  last_visit timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Tables and sessions
-- ---------------------------------------------------------------------------

create table if not exists public.tables (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  table_number integer not null check (table_number > 0),
  label text not null,
  qr_code text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

create table if not exists public.table_sessions (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  table_id text not null references public.tables(id) on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by text references public.staff(id)
);

create index if not exists table_sessions_lookup
  on public.table_sessions (restaurant_id, table_id, status);

-- ---------------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------------

create table if not exists public.menu_categories (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.customization_groups (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  name text not null,
  selection_type text not null check (selection_type in ('single', 'multiple')),
  required boolean not null default false,
  min_selection integer not null default 0 check (min_selection >= 0),
  max_selection integer not null default 1 check (max_selection >= 0),
  sort_order integer not null default 0
);

create table if not exists public.customization_options (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  group_id text not null references public.customization_groups(id) on delete cascade,
  name text not null,
  price_modifier_paise integer not null default 0,
  sort_order integer not null default 0,
  active boolean not null default true
);

create table if not exists public.menu_items (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  category_id text not null references public.menu_categories(id) on delete cascade,
  name text not null,
  description text not null default '',
  price_paise integer not null check (price_paise >= 0),
  image_url text not null default '',
  available boolean not null default true,
  sort_order integer not null default 0,
  preparation_minutes integer check (preparation_minutes is null or preparation_minutes >= 0),
  tax_override_bps integer check (tax_override_bps is null or tax_override_bps >= 0),
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_item_customization_groups (
  menu_item_id text not null references public.menu_items(id) on delete cascade,
  group_id text not null references public.customization_groups(id) on delete cascade,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (menu_item_id, group_id)
);

-- ---------------------------------------------------------------------------
-- Orders, payments, assistance and feedback
-- ---------------------------------------------------------------------------

create table if not exists public.orders (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  table_id text not null references public.tables(id),
  session_id text not null references public.table_sessions(id),
  order_number integer not null,
  status text not null default 'new'
    check (status in ('new', 'preparing', 'ready', 'served', 'closed', 'cancelled')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  delayed boolean not null default false,
  subtotal_paise integer not null default 0 check (subtotal_paise >= 0),
  tax_paise integer not null default 0 check (tax_paise >= 0),
  service_charge_paise integer not null default 0 check (service_charge_paise >= 0),
  total_paise integer not null default 0 check (total_paise >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  started_preparing_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  closed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  unique (restaurant_id, order_number)
);

create index if not exists orders_status_lookup
  on public.orders (restaurant_id, status);
create index if not exists orders_recent_lookup
  on public.orders (restaurant_id, created_at desc);
create index if not exists orders_session_lookup
  on public.orders (session_id);

create table if not exists public.order_items (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  order_id text not null references public.orders(id) on delete cascade,
  menu_item_id text not null references public.menu_items(id),
  name_snapshot text not null,
  description_snapshot text not null default '',
  image_snapshot text not null default '',
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity > 0),
  item_notes text not null default '',
  line_total_paise integer not null check (line_total_paise >= 0)
);

create table if not exists public.order_item_options (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  order_item_id text not null references public.order_items(id) on delete cascade,
  option_id text not null references public.customization_options(id),
  group_name_snapshot text not null,
  option_name_snapshot text not null,
  price_modifier_paise integer not null default 0
);

create table if not exists public.payments (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  order_id text not null references public.orders(id) on delete cascade,
  method text not null default 'upi_demo' check (method = 'upi_demo'),
  amount_paise integer not null check (amount_paise >= 0),
  tip_paise integer not null default 0 check (tip_paise >= 0),
  status text not null check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  transaction_reference text not null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists public.feedback (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  order_id text not null unique references public.orders(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  message text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.assistance_requests (
  id text primary key,
  restaurant_id text not null references public.restaurants(id) on delete cascade,
  table_id text not null references public.tables(id) on delete cascade,
  order_id text references public.orders(id) on delete set null,
  request_type text not null check (request_type in ('waiter', 'water', 'cutlery', 'bill', 'other')),
  status text not null default 'pending' check (status in ('pending', 'acknowledged', 'resolved')),
  note text not null default '',
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  resolved_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Prototype snapshot store used by SupabaseAdapter
-- ---------------------------------------------------------------------------

create table if not exists public.app_states (
  restaurant_id text primary key references public.restaurants(id) on delete cascade,
  data jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.restaurants enable row level security;
alter table public.staff enable row level security;
alter table public.customers enable row level security;
alter table public.tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.menu_categories enable row level security;
alter table public.customization_groups enable row level security;
alter table public.customization_options enable row level security;
alter table public.menu_items enable row level security;
alter table public.menu_item_customization_groups enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_options enable row level security;
alter table public.payments enable row level security;
alter table public.feedback enable row level security;
alter table public.assistance_requests enable row level security;
alter table public.app_states enable row level security;

-- Reads for authenticated staff are scoped to their restaurant claim.
-- Replace `auth.jwt()` claims with a verified staff membership lookup in production.
create policy "staff read restaurants" on public.restaurants
  for select to authenticated using (id = (auth.jwt() ->> 'restaurant_id'));

do $$
declare
  t text;
begin
  for t in
    select unnest(array[
      'staff', 'customers', 'tables', 'table_sessions', 'menu_categories',
      'customization_groups', 'customization_options', 'menu_items',
      'menu_item_customization_groups', 'orders', 'order_items',
      'order_item_options', 'payments', 'feedback', 'assistance_requests'
    ])
  loop
    execute format(
      'create policy "tenant read %1$s" on public.%1$s for select to authenticated using (restaurant_id = (auth.jwt() ->> ''restaurant_id''))',
      t
    );
    execute format(
      'create policy "tenant write %1$s" on public.%1$s for all to authenticated using (restaurant_id = (auth.jwt() ->> ''restaurant_id'')) with check (restaurant_id = (auth.jwt() ->> ''restaurant_id''))',
      t
    );
  end loop;
end $$;

-- Demo-only anon access to the single seeded restaurant snapshot.
-- Remove these policies before exposing real customer or staff data.
create policy "demo anon read snapshot" on public.app_states
  for select to anon using (restaurant_id = 'rest_olive_kitchen');
create policy "demo anon write snapshot" on public.app_states
  for all to anon
  using (restaurant_id = 'rest_olive_kitchen')
  with check (restaurant_id = 'rest_olive_kitchen');

-- Realtime publication for the snapshot channel used by the browser client.
do $$
begin
  alter publication supabase_realtime add table public.app_states;
exception when duplicate_object then null;
end $$;

-- Seed restaurant required by the prototype adapter.
insert into public.restaurants (id, slug, name, tagline, logo_text, logo_url, theme, address, phone, email, gstin, setup_completed, currency, settings)
values (
  'rest_olive_kitchen',
  'olive-kitchen',
  'The Olive Kitchen',
  'Warm food, unhurried moments.',
  'OLIVE',
  '',
  '{"primary":"#153C35","primaryDark":"#102F2A","accent":"#D6E8DD","surface":"#F6F3EC","ink":"#252825","source":"default"}'::jsonb,
  '18 Olive Street, Indiranagar, Bengaluru',
  '+91 80 4111 2244',
  'hello@olivekitchen.example',
  '',
  false,
  'INR',
  '{"taxBps":500,"serviceChargeBps":0,"tippingEnabled":true,"loyaltyEnabled":true,"feedbackEnabled":true,"soundAlertsDefault":false}'::jsonb
)
on conflict (id) do nothing;
