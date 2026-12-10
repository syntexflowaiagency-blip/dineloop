-- DineLoop: shared fulfilment modes (table/counter/pickup/preorder) & loyalty kitchen tickets.
--
-- NOT APPLIED in this local environment (no Supabase project configured).
-- Keeps the relational target schema aligned with the domain types so a staged
-- Postgres database can migrate cleanly without losing constraints.

begin;

-- ---------------------------------------------------------------------------
-- Orders: nullable table/session for counter & pickup, pickup scheduling,
-- and complimentary loyalty ticket metadata.
-- ---------------------------------------------------------------------------

alter table public.orders
  alter column table_id drop not null,
  alter column session_id drop not null,
  add column if not exists fulfilment_mode text not null default 'table'
    check (fulfilment_mode in ('table', 'counter', 'pickup')),
  add column if not exists customer_name text not null default '',
  add column if not exists customer_phone text not null default '',
  add column if not exists pickup_at timestamptz,
  add column if not exists is_preorder boolean not null default false,
  add column if not exists pickup_code text not null default '',
  add column if not exists is_complimentary boolean not null default false,
  add column if not exists loyalty_reward_id text,
  add column if not exists loyalty_reward_code text;

create index if not exists orders_fulfilment_lookup
  on public.orders (restaurant_id, fulfilment_mode, status);

-- ---------------------------------------------------------------------------
-- Payment intents: allow independent non-table order settlement via order_id
-- ---------------------------------------------------------------------------

alter table public.payment_intents
  alter column session_id drop not null,
  add column if not exists order_id text references public.orders(id) on delete set null;

create index if not exists payment_intents_order_lookup
  on public.payment_intents (restaurant_id, order_id, status)
  where order_id is not null;

-- ---------------------------------------------------------------------------
-- Loyalty: link redeemed rewards & activities to the complimentary ticket
-- ---------------------------------------------------------------------------

alter table public.loyalty_rewards
  add column if not exists redeemed_order_id text references public.orders(id) on delete set null;

alter table public.loyalty_activity
  add column if not exists redeemed_order_id text references public.orders(id) on delete set null;

commit;
