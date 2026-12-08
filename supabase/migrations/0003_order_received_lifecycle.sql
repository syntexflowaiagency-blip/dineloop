-- TableFlow: SERVED → RECEIVED customer confirmation.
--
-- The prototype runtime persists the whole snapshot as JSONB in `app_states`,
-- so this migration only brings the relational target schema in line with the
-- domain model. It is additive and does not touch existing rows.
--
-- Lifecycle: NEW → PREPARING → READY → SERVED → RECEIVED → CLOSED
--   * RECEIVED is set by the guest ("Yes, I've received it").
--   * "Not yet" keeps the order SERVED and raises an assistance alert.
--   * CLOSED remains a staff action and may happen from SERVED (no response)
--     or from RECEIVED (guest confirmed).

-- Widen the status check. The original anonymous check is named
-- `orders_status_check` by PostgreSQL's default naming convention.
alter table public.orders
  drop constraint if exists orders_status_check;

alter table public.orders
  add constraint orders_status_check
  check (status in ('new', 'preparing', 'ready', 'served', 'received', 'closed', 'cancelled'));

-- Guest confirmation history. `served_response` keeps the latest answer so the
-- UI can render "Not yet" without losing the SERVED timestamp.
alter table public.orders
  add column if not exists received_at timestamptz,
  add column if not exists served_response text
    check (served_response is null or served_response in ('received', 'not_yet')),
  add column if not exists served_response_at timestamptz;

create index if not exists orders_received_lookup
  on public.orders (restaurant_id, received_at);

comment on column public.orders.received_at is
  'Set only when the guest confirms receipt. Null for a served order the guest has not answered.';
comment on column public.orders.served_response is
  'Latest guest answer to the served notification: received or not_yet.';
