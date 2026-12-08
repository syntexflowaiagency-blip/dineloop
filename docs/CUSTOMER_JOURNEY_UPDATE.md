# TableFlow — Customer Journey & Served Lifecycle Update

Date: 2026-12-07  
Scope: customer ordering journey, `SERVED → RECEIVED` lifecycle, served confirmation, bill preview/request  
Preserved: Customer / Kitchen / Admin surfaces, table sessions, guest tokens, LocalDemoAdapter / SupabaseAdapter, payments and loyalty.

---

## 1. What changed

| Area | Before | Now |
|---|---|---|
| Order lifecycle | `new → preparing → ready → served → closed` | `new → preparing → ready → served → received → closed` |
| Who ends service | Manager closes directly from Served | Guest confirms **Received**; manager closes from Received. Served → Closed remains available for no-response. |
| Served notification | None | Tracking page prompts **“Yes, I've received it”** / **“Not yet”** |
| “Not yet” | N/A | Keeps order `SERVED`, records `servedResponse = 'not_yet'`, raises one Admin assistance alert |
| Bill request | Generic “bill” assistance request | Dedicated `REQUEST_BILL`: one open alert per table, does not charge anything |
| Bill preview | Session totals only | Itemized per-order preview: items, options, notes, subtotal, tax, service, discounts, paid/unpaid |
| Tracking page | Status list + order total | 6-step timeline, served card, per-order totals, table bill preview, assistance, multi-order switcher |

---

## 2. Lifecycle rules

```
NEW ──kitchen──▶ PREPARING ──kitchen──▶ READY ──waiter/manager/owner──▶ SERVED
                                                                          │
                                                     guest confirms ──────┼──▶ RECEIVED ──manager/owner──▶ CLOSED
                                                                          │
                                                     guest “not yet” ─────┘   (stays SERVED, raises alert)
                                                                          │
                                                     no response ─────────┴──▶ CLOSED (staff decision)
```

- **`SERVED` is staff-only.** Only waiter/manager/owner can mark a ready order served.
- **`RECEIVED` is guest-only.** `CONFIRM_ORDER_RECEIVED` is public but the API rewrites the actor to `customer`; the domain also rejects any other role.
- **`RECEIVED` requires `SERVED`.** Attempting it on `new/preparing/ready` returns `409 INVALID_TRANSITION`.
- **`CLOSED` requires manager/owner** and may follow either `SERVED` or `RECEIVED`.
- **No timer changes lifecycle state.** Delay detection only sets `order.delayed`; served confirmation never auto-advances or auto-closes.
- **Cancellation is separate** and only allowed from `new` / `preparing`.

### Guest responses

| Action | Mutation | Result |
|---|---|---|
| Yes, received | `CONFIRM_ORDER_RECEIVED` | `status = received`, `receivedAt`, `servedResponse = 'received'`; emits `order_received` once |
| Not yet | `REPORT_ORDER_NOT_RECEIVED` | `status` stays `served`, `servedResponse = 'not_yet'`; creates one pending assistance alert + urgent notification |
| Repeat YES | `CONFIRM_ORDER_RECEIVED` | No-op; original `receivedAt` preserved; no duplicate notification |
| Repeat NOT YET | `REPORT_ORDER_NOT_RECEIVED` | No-op while an alert is open; no duplicate alert |
| YES after NOT YET | `CONFIRM_ORDER_RECEIVED` | Allowed; order reaches `received` |

Dedupe keys: `order-received:<orderId>`, `not-received:<orderId>:<requestId>`.

---

## 3. Data model

### `Order` (new fields)

```ts
receivedAt: string | null;
servedResponse: 'received' | 'not_yet' | null;
servedResponseAt: string | null;
```

- `receivedAt` is set **only** on guest confirmation.
- `servedResponse` stores the latest guest answer so the UI can keep showing “Not yet” while the order stays `SERVED`.
- `normalizeSnapshot` backfills these for existing `data/demo-store.json` snapshots (`received` when a legacy order is already `closed`).

### `NotificationEventType`

Added `order_received`. Total event types: 11.

### `SessionBillPreview`

```ts
{
  sessionId, orderIds, orderNumbers,
  amountPaise,        // outstanding, used by the payment intent flow
  paidPaise, totalPaise,
  subtotalPaise, taxPaise, serviceChargePaise, discountPaise,
  orders: [{
    id, orderNumber, status, paymentStatus,
    subtotalPaise, taxPaise, serviceChargePaise, discountPaise, totalPaise,
    paid, received,
    items: [{ name, quantity, unitPricePaise, lineTotalPaise, options, notes }]
  }]
}
```

`discountPaise` is modelled but currently `0` — no discount feature was added.

### Migration

`supabase/migrations/0003_order_received_lifecycle.sql` (new, **not applied**):

- widens `orders.status` check to include `received`;
- adds `received_at`, `served_response`, `served_response_at`;
- adds an index and column comments.

`0001` and `0002` were not edited. Runtime persistence remains the JSONB snapshot in `app_states`; both adapters therefore carry the new fields without a relational change.

---

## 4. Customer experience

Route: `/orders/[orderId]`

1. **Header** — order number, table label, placed time, status and payment badges.
2. **Session switcher** — when the table has multiple orders, pills show every order and its independent status.
3. **Live status card** — ETA/copy per state, progress bar, “updates automatically”.
4. **Served confirmation card** — only while `status === 'served'`:
   - **Yes, I've received it** → `CONFIRM_ORDER_RECEIVED`.
   - **Not yet** → `REPORT_ORDER_NOT_RECEIVED`; copy explicitly says the order stays Served and staff are alerted.
5. **Timeline** — Received orders show their confirmed state; active step is highlighted.
6. **Your items** — per-order itemization with images, options, notes and totals.
7. **Table bill** — read-only preview for the whole session:
   - per-order item list and paid/unpaid badge;
   - subtotal, tax, service charge, discounts, already paid, amount due;
   - **Request bill** (disabled once requested or when nothing is due);
   - **Review & pay** link to `/bill/[orderId]`.
8. **Actions** — view bill/receipt, feedback, order more (same session).
9. **Assistance & loyalty** — existing panels retained.

`/bill/[orderId]` now sends `REQUEST_BILL` and keeps showing the authoritative server-priced bill. The payment flow is unchanged and remains the only way to settle.

Mobile-first: single column on phones, 3-up action row and two-column content only at `sm`/`md`.

---

## 5. API & authorization

| Mutation / endpoint | Permission | Validation |
|---|---|---|
| `CONFIRM_ORDER_RECEIVED` | public → pinned `customer` | order exists; `status === 'served'`; idempotent on `received` |
| `REPORT_ORDER_NOT_RECEIVED` | public → pinned `customer` | order exists; `status === 'served'`; one open alert |
| `REQUEST_BILL` | public → pinned `customer` | open session; optional order belongs to session; one open bill alert per table |
| `TRANSITION_ORDER` | staff | existing role matrix; `close` now accepts `served` or `received` |
| `GET /api/sessions/[id]/bill` | public (session-scoped) | read-only; no writes |

Guest mutation responses resolve the visible table from `tableNumber`, `tableId`, `orderId` or `sessionId`. Guest snapshots still strip staff notifications; the served prompt is derived from order state, not from a guest notification record.

---

## 6. Tests added

Four API tests were added and the existing lifecycle test was extended (suite now **40/40**):

1. `order status follows New → Preparing → Ready → Served → Received → Closed`
2. `served order stays served when the guest does not respond and staff can still close it`
3. `guest can confirm a served order once and repeated taps are idempotent`
4. `“Not yet” keeps the order served, alerts staff once, and never blocks a later confirmation`
5. `confirming one order does not touch sibling orders and the bill preview never settles payment`

`advanceToClosed` now confirms receipt before closing, so loyalty and closure regressions exercise the full lifecycle. Existing lifecycle, authentication, tenancy, payment, loyalty and menu tests were retained unchanged in intent.

Commands run:

```
npm run typecheck   # pass
npm test            # 40/40
npm run build       # pass
```

---

## 7. Integration points for the next sprints

- **Online / cash payment:** the bill preview already returns per-order totals, `amountPaise`, `paid` and `paymentStatus`. Cash settlement should be a staff-only mutation that creates a `Payment` record; online settlement should keep using `/api/payments/*`. Neither should need customer-lifecycle changes.
- **Loyalty:** visits are still recorded on order `close` (one per session); `received` does not create a visit, so confirming receipt cannot double-count.
- **Push notifications:** the `order_received` event is already emitted for staff. A future guest inbox/push layer can subscribe to served/received transitions without changing the lifecycle.
- **Business types:** no generic business-type framework was added; the restaurant flow is unchanged. A café/grocery variant can reuse `ORDER_FLOW` and the bill preview as-is.

---

## 8. Explicitly not done

- No public deployment, no rebranding of the whole app.
- No Admin/Kitchen removal, no Waiter UI.
- No stamp cards or Razorpay behaviour changes.
- No phone requirement, no forced photos, no timer-driven payment or receipt request.
- No claim that push notifications work.
- No live Supabase or live Razorpay verification; `0003` is not applied.
- Served confirmation is table-scoped, not account-scoped (see `docs/KNOWN_LIMITATIONS.md` §6).
