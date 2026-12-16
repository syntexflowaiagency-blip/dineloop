# TableFlow — Workflows (Phase 1)

## 1. Order lifecycle

Controlled states and transitions only:

| From | Action | To | Actor | Timestamps written |
|---|---|---|---|---|
| `new` | `start_preparation` | `preparing` | Kitchen | `started_preparing_at` |
| `preparing` | `mark_ready` | `ready` | Kitchen | `ready_at` |
| `ready` | `mark_served` | `served` | Waiter | `served_at` |
| `served` | `close` | `closed` | Admin/Manager (or bill close rule) | `closed_at` |
| `new` | `cancel` | `cancelled` | Owner/Manager | `cancelled_at` |
| `preparing` | `cancel` | `cancelled` | Owner/Manager | `cancelled_at` |

Invalid transitions return `409 InvalidTransition`. `Delayed` is a boolean flag toggled by Manager/Kitchen; it never replaces the main status.

**Not allowed:** skipping states, reverting states, arbitrary status strings, customer-driven status changes, waiter starting preparation.

### Order tracking and ETA

- Every placed order stores an immutable `estimatedMinutes` value at creation.
- Estimate = slowest item prep time + 2 minutes per extra portion of the largest line, capped at 45 minutes and floored at 10 minutes.
- The customer page derives remaining time from `createdAt + estimatedMinutes` and refreshes every 30 seconds; the ETA is a demo estimate, not a kitchen SLA.
- `ready`, `served` and `closed` replace the countdown with a completion message; `cancelled` and `delayed` are handled separately from the main flow.

### Quantity limit

- A customer may order at most **10 portions of one dish** per order.
- `PLACE_ORDER` sums all cart lines sharing the same `menuItemId` before accepting the order, so different customization variants cannot bypass the cap.
- The cart and item modal mirror the limit; exceeding it through the API returns `400 VALIDATION_ERROR`.

## 2. Payment lifecycle

Independent dimension:

| From | Event | To |
|---|---|---|
| `unpaid` | payment started | `pending` |
| `pending` | simulated success | `paid` |
| `pending` | simulated failure | `failed` |
| `paid` | future refund (not in MVP) | `refunded` |

Rules:

- Served + Unpaid is valid. Paid + Preparing is valid.
- Payment amount and tip are recomputed server-side from the order; client totals are display-only.
- Mock UPI is clearly labelled "DEMO — no real payment is processed".
- Failure leaves the order status unchanged and payment status `failed`.
- Payment records are separate rows from orders.

## 3. Table sessions

1. A QR scan identifies a table; it does **not** occupy it.
2. Placing the first order opens/uses an `open` session for that table.
3. Additional orders can be placed against the same open session.
4. Derived status:
   - No open session → `Available`.
   - Open session with active orders → `Occupied`.
   - Open session with served but unpaid order(s) → `Payment pending`.
5. Closing a session:
   - Requires no active (`new`/`preparing`/`ready`) orders.
   - Settled/closed orders remain for history.
   - Table becomes `Available`.

## 4. Assistance requests

- Types: waiter, water, cutlery, bill, other; optional short note.
- Lifecycle: `pending → acknowledged → resolved`.
- Customer sees a request confirmation but does not resolve it.
- Waiter acknowledges then resolves. Requesting "bill" opens a link to `/bill/[orderId]` after the waiter acknowledges.
- Requests are tied to a table and optionally an order.

## 5. Feedback

- Available after served/closed flow; skippable.
- One feedback per order; rating 1–5 plus optional message.
- No customer identity required.
- Admin feedback view reads it immediately via shared adapter.

## 6. Menu availability

- Admin toggles `menu_items.available`.
- Customer menu filters unavailable items immediately.
- Deleting a menu item is blocked if it is referenced by historical order items (snapshots preserve names/prices, but FK integrity is kept).

## 7. Demo role permissions

| Action | Customer | Waiter | Kitchen | Manager | Owner |
|---|---|---|---|---|---|
| Browse menu / place order | Yes | — | — | — | — |
| View admin overview | — | Limited | — | Yes | Yes |
| Change order status | — | served only | new→preparing→ready | served/close/cancel | All |
| Cancel order | — | — | — | Yes | Yes |
| Manage menu/tables/staff/settings | — | — | — | Yes | Yes |
| Confirm mock payment | Yes (own order) | View status | — | Yes | Yes |
| Submit feedback | Yes | — | — | View only | View only |
| Resolve assistance | — | Yes | — | Yes | Yes |

This matrix is enforced in the domain layer for demo consistency. It is **not production authorization**.

## 8. Money calculation

All values are integer paise:

```text
line_total   = (unit_price_paise + sum(option_modifiers)) * quantity
subtotal     = sum(line_total)
tax          = round(subtotal * tax_bps / 10000)       // per-item override wins
service      = round(subtotal * service_charge_bps / 10000)
order_total  = subtotal + tax + service
bill_total   = order_total + tip
```

Server-side calculation is mandatory. Example: Margherita Pizza ₹249 + Extra cheese ₹30, quantity 2 → line total ₹558; tax/service added by restaurant settings.

## 9. Error handling

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Missing/invalid cart, options, rating, fields |
| `INVALID_TRANSITION` | 409 | Disallowed status action |
| `FORBIDDEN_DEMO_ACTION` | 403 | Demo role cannot perform action |
| `NOT_FOUND` | 404 | Entity missing or wrong tenant |
| `CONFLICT` | 409 | Duplicate table number/order number, session not closable |
| `ADAPTER_UNAVAILABLE` | 503 | Backend/fallback store unavailable |

UIs show readable messages and preserve user input.

## 10. End-to-end demo script

1. Scan the current table QR code. It opens `/menu/olive-kitchen?table=7&k=<table-token>`; the token is required to verify the table.
2. Add Creamy Penne with Medium spice + Extra cheese; verify live price.
3. Cart → place order; order number shown.
4. Kitchen tab sees New → Start preparation → customer shows Preparing.
5. Kitchen marks Ready → waiter sees highlighted T7; waiter marks Served → customer shows Served.
6. Customer requests water → waiter acknowledges/resolves.
7. Bill → add tip → simulate success; payment status Paid and payment row visible.
8. Feedback → submit; admin feedback shows it.
9. Admin toggles an item unavailable → customer menu hides it.
10. Admin adds a table and menu item → customer menu/table management reflect them.
11. Demo reset restores seed state.
