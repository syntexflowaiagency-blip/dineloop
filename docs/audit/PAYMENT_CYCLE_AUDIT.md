# DineLoop customer-to-payment cycle audit

**Audit date:** 2026-12-14

**Scope:** Customer order, kitchen/admin visibility, billing, payment, invoice, feedback, loyalty, table close and pickup flow. Application source and migrations were read-only.
**Decision:** **RISKY — not ready for a real-money pilot without the P0/P1 controls below.** Besides the production-reachable simulator, a staff member can close a served-but-unpaid table session and thereby block payment. No live Supabase, deployed URL or Razorpay transaction was used.

## Executive summary

1. The server-authoritative ordering, cash confirmation, local simulator, status workflow, and read-only bill preview work in isolated local tests.
2. 103 unit/contract tests passed; the cash browser journey and a non-table pickup/simulator browser journey passed.
3. The local simulator is not a payment provider; if a production tenant selects it, its public endpoint can settle an order without a real charge.
4. Invoices are generated on demand, including before payment; they are not immutable stored tax invoices. Refunds are ledger-only.
5. Cash tips are not recorded, payment does not close a table session (and an unpaid session can be closed), and exact cross-screen timing was not measured.

## Safety and verification record

- The local adapter stores data at `process.cwd()/data/demo-store.json` (`lib/data/local-adapter.ts:9`). The app and tests ran from an isolated temporary copy with `DATA_ADAPTER=local`; only that copy’s data was mutated. The repository’s `data/demo-store.json` retained its pre-run timestamp and size.
- The simulator was used only against `127.0.0.1` in the isolated local copy. No deployed URL, real Supabase project, real Razorpay endpoint, or live payment was written to or queried.
- No application source or migration was edited. Deliverables are confined to `docs/audit/`.
- `npm test` in the isolated copy: **103 passed, 0 failed**.
- Playwright (`375x812` guest viewport, separate staff contexts) completed:
  - Cash: guest order → kitchen → not-served report → staff served → guest received → cash request → staff confirmation → review.
  - Online simulator: pickup/preorder → kitchen ready → pickup confirmation → local simulated payment.
- Eight locally posted order examples and a 5% simulator settlement matched expected integer-paise amounts; see [Worked money examples](#worked-money-examples).
- Screenshots are in `docs/audit/screens/`; they include mobile menu, item options, cart, cash-flow snapshots, kitchen/ready snapshots, and pickup simulator snapshots.
- **Not measured:** elapsed seconds for each individual screen update. The documented `1.8 s` interval is a code setting, not a measured SLA. See [Timing](#timing).
- Guest-entered text in the copied data was treated only as data and was not used as instructions or copied into this report.

## 1. Cycle map: implemented state and actors

### State diagram

```mermaid
stateDiagram-v2
  direction LR
  state "Order lifecycle" as Order {
    [*] --> new: PLACE_ORDER / guest
    new --> preparing: start_preparation / kitchen, manager, owner
    preparing --> ready: mark_ready / kitchen, manager, owner
    ready --> served: mark_served / waiter, manager, owner
    ready --> served: CONFIRM_ORDER_SERVED / owning guest
    served --> received: CONFIRM_ORDER_RECEIVED / owning guest
    served --> closed: close / manager, owner
    received --> closed: close / manager, owner
    new --> cancelled: cancel / manager, owner
    preparing --> cancelled: cancel / manager, owner
    ready --> ready: REPORT_ORDER_NOT_SERVED / guest; alert only
    served --> served: REPORT_ORDER_NOT_RECEIVED / guest; alert only
  }

  state "Order paymentStatus" as OrderPayment {
    [*] --> unpaid
    unpaid --> cash_pending: REQUEST_CASH_PAYMENT / guest
    failed --> cash_pending: REQUEST_CASH_PAYMENT / guest
    cash_pending --> paid: CONFIRM_CASH_PAYMENT / manager, owner
    unpaid --> pending: CREATE_PAYMENT_INTENT / guest; intent created
    failed --> pending: retry creates a new intent / guest
    pending --> unpaid: CANCEL_PAYMENT_INTENT / guest; created intent only
    pending --> paid: verified captured event / webhook or verify endpoint
    failed --> paid: late verified captured event / webhook or verify endpoint
    pending --> failed: verified failed event / webhook or verify endpoint
    paid --> paid: partial ledger refund / manager, owner; refundedPaise increases
    paid --> refunded: full ledger refund / manager, owner
  }

  state "Payment intent" as Intent {
    [*] --> created: CREATE_PAYMENT_INTENT / guest
    created --> pending: verified pending event / gateway webhook or verify endpoint
    created --> succeeded: verified captured event / webhook or verify endpoint
    created --> failed: verified failed event / webhook or verify endpoint
    pending --> succeeded: verified captured event / webhook or verify endpoint
    pending --> failed: verified failed event / webhook or verify endpoint
    pending --> pending: verified pending event / gateway webhook or verify endpoint
    failed --> succeeded: late verified captured event / webhook or verify endpoint
    failed --> failed: new verified failed event / webhook or verify endpoint
    created --> cancelled: CANCEL_PAYMENT_INTENT / guest; created only
    failed --> created: retry creates a new intent / guest
    succeeded --> succeeded: partial ledger refund / manager, owner
    succeeded --> refunded: full ledger refund / manager, owner
  }

  state "Payment record" as PaymentRecord {
    [*] --> cash_pending_record: cash request / guest
    cash_pending_record --> succeeded_record: confirm cash / manager, owner
    [*] --> succeeded_record: verified gateway capture / webhook or verify endpoint
    [*] --> failed_record: verified gateway failure / webhook or verify endpoint
    succeeded_record --> succeeded_record: partial ledger refund / manager, owner
    succeeded_record --> refunded_record: full ledger refund / manager, owner
  }

  note right of Intent
    Duplicate/stale events are ignored without settlement.
    A failed intent can still transition to success
    if a later verified captured event arrives.
  end note

  note right of PaymentRecord
    Cash records remain pending until confirmed.
    Refunds operate on gateway intents, not cash records.
    Bill is a derived preview, not a stored entity.
  end note

  state "Table session (separate from order/payment)" as Session {
    [*] --> open: first table order / guest
    open --> open: more orders and payment / guest or staff
    open --> closed: CLOSE_SESSION / manager, owner; no active orders
  }

  note right of Session
    Payment does not close the table session.
    Closed sessions cannot start new table payments.
  end note
```

**Evidence / diagram notes**

- Order transitions, role gates, cancellation availability: `lib/domain/rules.ts:161-215`; reducer effects: `lib/domain/reducer.ts:778-985`.
- `REPORT_ORDER_NOT_SERVED` and `REPORT_ORDER_NOT_RECEIVED` create assistance records but do not advance the order: `lib/domain/reducer.ts:849-985`.
- Initial table session creation and server-side repricing occur inside `PLACE_ORDER`: `lib/domain/reducer.ts:600-776`.
- Cash, intent, verified event, cancellation, and refund transitions: `lib/domain/reducer.ts:1706-2110`.
- Payment statuses are `unpaid | cash_pending | pending | paid | failed | refunded`; intent statuses are separate: `lib/domain/types.ts:3,283-330`.
- Bill totals are calculated from orders and succeeded payments; paid/refunded/cancelled status does not represent a separately persisted bill object: `lib/domain/rules.ts:329-478`.
- `CLOSE_SESSION` is a separate manager/owner mutation and rejects sessions with active orders: `lib/domain/reducer.ts:1285-1297`.
- The old `RECORD_PAYMENT` reducer branch can create a demo `upi_demo` payment, but public `/api/mutations` cannot use it; test `RECORD_PAYMENT cannot settle an order through the public mutation endpoint` passed (`tests/api.test.mjs:1889-1907`).

### 22-step journey

Audit status labels are `WORKS`, `BROKEN`, `RISKY`, `MISSING`, and `NOT VERIFIED`. Target-model statuses in Part 5 use the requested `IMPLEMENTED`, `PARTIAL`, and `MISSING` vocabulary. “Code-read only” means no corresponding browser/API action was executed. Cross-screen seconds are not inferred from code.

| # | Step and evidence | Guest sees | Kitchen sees | Admin sees | Status / reflection time |
|---:|---|---|---|---|---|
| 1 | Scan QR/table token → menu (`app/api/tables/qr/route.ts:18-34`; `lib/server/scope.ts`; `tests/api.test.mjs:1315-1373`) | Menu is scoped to the matching table token. Local QR link was opened in Playwright. Physical camera scan not performed. | No order yet. | No order yet. | **WORKS** for URL/token path; physical scan **NOT VERIFIED**. N/A until order. |
| 2 | Browse, item modal, options (`app/menu/[restaurantSlug]/page.tsx:180-227`; `components/customer/item-modal.tsx:90-230`) | Menu cards, choices, quantity, notes and item total. Screenshot saved. | No change. | No change. | **WORKS** in browser path; per-screen timing N/T. |
| 3 | Add to cart (`components/customer/item-modal.tsx:210-230`; `components/providers/cart-provider.tsx:47-83`) | Cart state and toast; no server order yet. | No change. | No change. | **WORKS**; client-only and immediate; not timed. |
| 4 | Cart edit/remove/quantity/notes (`app/cart/page.tsx:254-282,376-383`; `components/providers/cart-provider.tsx:15-116`) | Updated line, quantity, options and notes; browser e2e edited an item/note. | No change. | No change. | **WORKS** for tested edit; cart survives refresh via local storage (code-read only). |
| 5 | Place order (`app/cart/page.tsx:102-149`; `app/api/mutations/route.ts:20-67`; `lib/domain/reducer.ts:600-776`) | Order number and tracking page. | Ticket with items/options/notes. | Order row/card. | **WORKS** in cash e2e. Exact reflection seconds N/T; server stores atomically in local adapter. |
| 6 | Tracking, ETA, delayed/ready (`app/orders/[orderId]/page.tsx:20-36,60-121`; `lib/domain/operations.ts:170-230`) | Status, ETA, delayed notice, progress. E2e observed ready state. | Kitchen transitions New → Preparing → Ready. | Order state/delay flag. | **WORKS** for transitions; delay flag never changes status. Seconds N/T; polling code-read only. |
| 7 | Served/received confirmation (`components/customer/ready-notification.tsx:47-80`; `components/customer/served-notification.tsx:47-79`) | “Not yet”, then “Yes, I've received it” and confirmation. Cash e2e completed both. | Staff action changes Ready → Served; received is guest response. | Alert/status visible. | **WORKS**; duplicate received tap is idempotent by API test `guest can confirm a served order once...` (`tests/api.test.mjs:473-497`). Seconds N/T. |
| 8 | Second order in same table session (`app/orders/[orderId]/page.tsx:443-445`; `lib/domain/reducer.ts:632-662`) | Order-more returns to menu; session preview includes sibling orders. | Separate ticket. | Separate order, same table/session. | **WORKS**; `multi-order table session aggregates bill cleanly...` passed (`tests/api.test.mjs:1984-2023`). Seconds N/T. |
| 9 | Staff assistance (`components/customer/assistance-panel.tsx:10-68`; `lib/domain/reducer.ts:1101-1152`) | Call staff, water, cutlery, bill, or other request. | No direct kitchen notification for generic requests. | Request enters manager/owner pending queue; staff can acknowledge/resolve. | **RISKY**: API contract test passes (`tests/api.test.mjs:669-693`), but the panel can display “Sent” on a failed request (F-10); menu assistance was not timed. |
| 10 | View bill (`app/api/sessions/[id]/bill/route.ts`; `lib/domain/rules.ts:398-478`) | Read-only itemised preview, outstanding and paid totals. Cash e2e opened bill. | No status change. | Shared order/payment data. | **WORKS**; preview does not settle payment (`tests/api.test.mjs:562-618`). Seconds N/T. |
| 11 | Print/download/PDF (`app/bill/[orderId]/page.tsx:506-512,754`; `app/api/orders/[id]/invoice/route.ts:14-57`) | Browser print or PDF endpoint. PDF generation tests passed, but actual printing/PDF viewer was not exercised. | No change. | No change. | **RISKY**: PDF generation tested; UI print/download **NOT VERIFIED**; pre-payment PDF is also generated. |
| 12 | Tip (`app/bill/[orderId]/page.tsx:575-588`; `app/api/payments/intent/route.ts:71-82`) | No tip, 5/10/15%, or custom amount. 5% local API example settled correctly. | No change. | Intent/payment amount includes online tip. | **RISKY**: online percent tip works; cash request always records zero tip (`lib/domain/reducer.ts:1745-1763`). Custom tip UI not browser-tested. |
| 13 | Request bill (`app/orders/[orderId]/page.tsx:167-185,420-431`; `lib/domain/reducer.ts:986-1037`) | Confirmation that request was sent; preview stays read-only. | No order transition. | Bill-request notification/assistance item. | **WORKS** by reducer dedupe and API suite; not part of browser run. N/T. |
| 14 | Pay at counter/cash request (`app/bill/[orderId]/page.tsx:437-455`; `lib/domain/reducer.ts:1706-1791`) | “Cash payment requested”; bill remains pending. | No order transition. | Cash-awaiting-confirmation queue. | **WORKS** in browser e2e and test `cash payments stay pending until staff confirm receipt` (`tests/api.test.mjs:1111-1176`). N/T. |
| 15 | Staff confirms cash (`lib/domain/reducer.ts:1793-1827`; e2e `tests/e2e/dineloop.spec.mjs:73-195`) | Payment-confirmed view. | Payment state changes; order status does not. | Cash marked succeeded with confirming role. | **WORKS**; repeat confirmation is idempotent by test. No session auto-close. N/T. |
| 16 | Online payment: simulator/Razorpay sandbox (`app/api/payments/intent/route.ts`; `app/api/payments/simulate/route.ts`; `app/api/payments/verify/route.ts`) | Simulator success/failure in local config, or Razorpay test checkout if configured. | Payment state independent of fulfilment. | Shared payment record. | **NOT VERIFIED** for the full table journey: local pickup simulator browser run and local API settlement passed, but the table online cycle did not complete and Razorpay sandbox was not configured or contacted. |
| 17 | Webhook settlement (`app/api/payments/webhook/route.ts`; `lib/payments/process.ts:43-116`) | Payment status updates from verified event. | Fulfilment status is unchanged; kitchen payment display not observed. | Ledger/status update. | **WORKS** in contract tests: bad signature 401, mismatched amount 400, duplicate delivery does not duplicate payment (`tests/api.test.mjs:1393-1459,1490-1538`). Live gateway webhook **NOT VERIFIED**. |
| 18 | Receipt/invoice after payment (`app/bill/[orderId]/page.tsx:480-513,740-757`; `lib/invoices/invoice.ts:79-150`) | Payment confirmation and generated receipt/PDF link. | No change. | Payment reference/receipt visible in shared state. | **RISKY**: invoice is generated on demand, not stored/immutable, and can be requested before payment. |
| 19 | Review/feedback (`app/feedback/[orderId]/page.tsx:57-73,99-143`; `lib/domain/reducer.ts:1153-1181`) | Stars, optional message, submit/skip. Cash e2e submitted review. | No change. | Feedback dashboard entry/notification. | **WORKS**; one feedback per order enforced by API and tested (`tests/api.test.mjs:695-706`). |
| 20 | Loyalty stamp/rewards (`components/customer/loyalty-card.tsx:97-110,260-300`; `lib/domain/operations.ts:50-190`) | Stamp card and earned code, if enabled/eligible. | No change. | Activity/reward visible. | **WORKS** by unit/API tests; one visit per session and payment/close qualification tested (`tests/api.test.mjs:963-1076,1984-2023`). Refund reversal is missing. |
| 21 | Table session close (`lib/domain/reducer.ts:1285-1297`; `lib/domain/operations.ts:50-111`) | No automatic close confirmation is shown. | No active orders required. | Manager/owner explicitly closes the open session. | **RISKY**: payment does not close session; staff can close after fulfilment without checking unpaid balance, which then blocks table payment. |
| 22 | Pickup/bakery without a table (`app/cart/page.tsx:299-374`; `tests/e2e/dineloop.spec.mjs:198-281`) | Pickup/preorder form, pickup code, ready and payment. | Pickup ticket without table number. | Bakery mode/admin setup and pickup order. | **WORKS** in Playwright with the local simulator; no table-order requirement. |

## 2. Button and control inventory

“Idempotent” below describes the server behavior where applicable, not just the button’s disabled state. For controls without a server mutation, the field is N/A. “Offline” means no network is required for the local UI action; it does not imply the order/payment can be completed offline.

| Page | Control label | Handler / API or mutation | State change | Loading | Disabled | Error shown | Double-tap safe? | Offline / slow network | Status |
|---|---|---|---|---|---|---|---|---|---|
| Menu | Search menu | React input filter | Search text only | No | No | None | Yes | Works offline | WORKS |
| Menu | Clear search | Clear search handler | Search text cleared | No | No | None | Yes | Works offline | WORKS |
| Menu | Category chips | `setCategory` | Visible menu filter | No | No | None | Yes | Works offline | WORKS |
| Menu | Menu item card / “Add [item]” | Opens `ItemModal` | Selected item only | No | No | None | Yes | Works offline | WORKS |
| Menu | Table selector / table row / Done | `setTablePickerOpen`, `setTableNumber`, URL replace | Selected table/cookie/query | No | No | “Please select your table…” path | Yes | Client-side | WORKS |
| Menu | Wi-Fi link | `#wifi`; panel actions in `components/customer/wifi-panel.tsx` | Copy/open network details | No | Copy button may depend on clipboard | Copy failure is silent; copied-state resets | Yes | Clipboard/browser dependent | RISKY |
| Menu | Rewards link | `#rewards` | Scroll only | No | No | None | Yes | Works offline | WORKS |
| Menu | Track order | Link to latest order | Navigation | No | No | Not found empty state | Yes | Navigation only | WORKS |
| Menu | Request assistance | Opens `AssistancePanel` | Dialog state | No | No | Table-selection prompt if no table | Yes | Dialog works; send requires network | WORKS |
| Menu | Call staff / water / cutlery / bill / other | `CREATE_ASSISTANCE` through `mutate` | Pending assistance + manager/owner notification | Shared `busy` state | Disabled while request busy | Failure toast; panel still briefly labels choice “Sent” after `onSubmit` resolves | Duplicate request not deduped for generic assistance | Requires network | RISKY |
| Menu | Today’s special / Specials strip item | Opens `ItemModal` | Selected item | No | No | Item-modal validation | Yes | Works offline | WORKS |
| Menu | View cart / sticky cart CTA | Next navigation | Cart page | No | No | Empty cart state | Yes | Client navigation | WORKS |
| Item modal | Option buttons | `toggle` | Selected options | No | Max selections ignored by toggle | Inline “Please choose…”/selection error after Add | Yes | Works offline | WORKS |
| Item modal | Decrease / increase quantity | Local state, capped at 10 | Draft quantity | No | Increase disabled at max | None | Yes | Works offline | WORKS |
| Item modal | Special instructions | Local input | Draft note | No | No | None | Yes | Works offline | WORKS |
| Item modal | Add to cart / Save changes | `priceCartLine`; `onAdd` → cart provider | Local cart line | No | Not disabled when required choice missing | Inline domain validation | Yes locally; no server write | Works offline | WORKS |
| Item modal | Close / Escape | Dialog close/reset | Draft discarded | No | No | None | Yes | Works offline | WORKS |
| Cart | Back / Browse menu | Link | Navigation | No | No | Empty state if no lines | Yes | Client navigation | WORKS |
| Cart | Fulfilment-mode buttons | Router replace | Mode/query only | No | No | Server rejects disabled mode at submit | Yes | Client-side | WORKS |
| Cart | Choose table | Router replace + cookie | Active table selection | No | No | Inactive/unknown table prompt | Yes | Client-side | WORKS |
| Cart | Decrease / increase quantity | Cart provider update | Local line quantity | No | Increase disabled at 10 | None | Yes locally | Works offline | WORKS |
| Cart | Edit | Opens `ItemModal` with existing line | Draft only until Save | No | No | Inline modal validation | Yes | Works offline | WORKS |
| Cart | Remove | Cart provider remove | Local line removed | No | No | None | Yes | Works offline | WORKS |
| Cart | Specials item | Opens modal / `replaceLine` or `addLine` | Local cart | No | No | Modal validation | Yes locally | Works offline | WORKS |
| Cart | Name / phone / pickup date & time / order notes | React form state | Local order details | No | Pickup name required in submit path | Inline `role=alert` form error | N/A | Works offline until submit | WORKS |
| Cart | ASAP / Schedule pickup | React state | Pickup timing | No | No | Pickup-time validation | Yes | Works offline | WORKS |
| Cart | Place order / Place preorder | `PLACE_ORDER` → `/api/mutations` | Creates order/session, clears cart on success | “Placing…” | Disabled while `placing`, paused, or missing table | Inline error + error toast | **No server idempotency key**; see F-05 | Requires network; no offline queue | RISKY |
| Tracking | Session order chips | Link to sibling tracking page | Navigation only | No | N/A | Not found state | Yes | Navigation only | WORKS |
| Tracking | Not yet / confirm served | `REPORT_ORDER_NOT_SERVED` / `CONFIRM_ORDER_SERVED` | Assistance alert or status served | Busy state | Disabled while busy | Toast error | Reducer no-ops duplicate alerts/stale taps | Requires network | WORKS |
| Tracking | Confirm received / Not received | `CONFIRM_ORDER_RECEIVED` / `REPORT_ORDER_NOT_RECEIVED` | Received status or assistance alert | Busy state | Disabled while busy | Toast error | Confirm received idempotent; not-received alert deduped | Requires network | WORKS |
| Tracking | Request button / assistance choices | `CREATE_ASSISTANCE` | Pending assistance | Shared busy state | Disabled while busy | Failure toast; panel can briefly label a failed request “Sent” | Generic assistance can duplicate | Requires network | RISKY |
| Tracking | Request bill | `REQUEST_BILL` | Pending bill request | “Requesting…” | Busy, already requested, or amount due zero | Inline notice/toast | One unresolved bill request per table | Requires network | WORKS |
| Tracking | Review & pay / View bill / Receipt | Link to bill | Navigation | Bill preview may load | N/A | Bill fetch error shown; no retry button on this panel | Yes | Requires network for current bill | WORKS |
| Tracking | Feedback | Link to feedback page | Navigation | No | N/A | Not found state | Yes | Navigation only | WORKS |
| Tracking | Order more | Link; clears cart before navigation | Cart cleared, same table query retained | No | N/A | None | Yes | Client-side | WORKS |
| Bill | Tip presets: No tip / 5% / 10% / 15% | React state | Tip amount / intent selection cleared | No | Disabled while another payment action is busy | None | Yes | Local selection; settlement needs network | WORKS |
| Bill | Custom tip | React input | Tip amount / intent selection cleared | No | Disabled while busy; min 0, step 1 | Validation from intent route | Yes | Local selection; settlement needs network | WORKS |
| Bill | Pay with Razorpay / Resume Razorpay | `/api/payments/intent`, then Razorpay Checkout and `/api/payments/verify` | Intent then verified settlement | Preparing/checkout/verifying | Busy; amount below ₹1 | Inline network/config/signature errors | Intent reservation blocks a second live intent; ambiguous checkout risk F-02 | Needs network and valid sandbox config | NOT VERIFIED |
| Bill | Simulate success / Complete simulation | `/api/payments/intent` then `/api/payments/simulate` | Local simulated settlement | Processing | Busy | Inline API/simulator error | Duplicate successful intent returns already-settled without extra payment | Requires network | RISKY outside isolated local config; see F-01 |
| Bill | Simulate failure | Same simulator API with failure outcome | Failed intent/payment; can retry | Processing | Busy | Inline API error | Event IDs dedupe; repeated failure behavior not UI-tested | Requires network | WORKS locally |
| Bill | Cancel & restart checkout | `/api/payments/cancel` | Created intent cancelled; order reservation released | Clearing… | Busy | Inline API error | Cancel is idempotent when already cancelled | Requires network | WORKS for created intent; pending cannot be cancelled |
| Bill | Refresh status / bill load | Snapshot refresh + `loadBill` | Client snapshot/bill refreshed | Checking… | Busy | Bill and invoice fetch failures are silent; snapshot totals remain as fallback | Yes | Requires network | RISKY |
| Bill | Request bill from staff | `REQUEST_BILL` mutation | Assistance/notification only | Requesting… | Busy | Inline error | Reducer dedupes unresolved bill requests | Requires network | WORKS |
| Bill | Pay cash at reception | `REQUEST_CASH_PAYMENT` mutation | Pending cash payment; order `cash_pending` | Requesting… | Busy or already cash-pending | Inline error + toast | Repeated request returns existing pending record | Requires network | WORKS; cash tip is omitted |
| Bill | Print receipt | `window.print()` | Browser print dialog | Browser-managed | No | Browser-managed | N/A | Browser dependent | NOT VERIFIED |
| Bill | PDF invoice / Download PDF invoice | `/api/orders/[id]/invoice` | Downloads generated PDF | Browser-managed | No | API error response | Repeatable, not immutable | Requires network | RISKY |
| Bill | Leave feedback / Back to tracking / Order more | Links; Order more clears cart | Navigation/cart clear | No | N/A | Not found state | Yes | Navigation only | WORKS |
| Feedback | 1–5 star buttons | `setRating` | Local rating | No | No | Submit disabled at rating 0 | Yes | Works offline until submit | WORKS |
| Feedback | Message textarea | React input | Local text | No | Max length 800 | None | N/A | Works offline until submit | WORKS |
| Feedback | Public review link | External `reviewUrl` | Opens external site | Browser-managed | Only shown for rating ≥4 and configured URL | External site error | N/A | Requires network | NOT VERIFIED |
| Feedback | Submit feedback | `CREATE_FEEDBACK` mutation | Feedback + admin notification | “Submitting…” | Busy or no rating | Inline error + toast | Server rejects duplicate per order | Requires network | WORKS |
| Feedback | Skip / Back to order | Link | Navigation only | No | N/A | Not found state | Yes | Navigation only | WORKS |
| Loyalty | Dismiss reward celebration | Local state | Celebration hidden | No | No | None | Yes | Works offline | WORKS |
| Loyalty | Name / phone / consent | Local form | Pending identity details | No | No | Inline message after save | N/A | Works offline until submit | WORKS |
| Loyalty | Save / identify | `IDENTIFY_LOYALTY` mutation | Links guest token to customer record | “Saving…” | Disabled while busy or blank name | Inline message | Duplicate identification behavior not UI-tested | Requires network | WORKS |
| Loyalty | Edit / Cancel | Local form state | Edit mode | No | No | None | Yes | Works offline | WORKS |
| Loyalty | Reward code display | Read-only | None | N/A | N/A | None | N/A | Offline once loaded | WORKS |

Inventory evidence: menu/cart handlers `app/menu/[restaurantSlug]/page.tsx:144-522`, `app/cart/page.tsx:102-435`; item modal `components/customer/item-modal.tsx:90-230`; cart persistence/capping `components/providers/cart-provider.tsx:15-116`; tracking `app/orders/[orderId]/page.tsx:156-502`; bill `app/bill/[orderId]/page.tsx:201-757`; feedback `app/feedback/[orderId]/page.tsx:57-143`; loyalty `components/customer/loyalty-card.tsx:97-300`.

## Edge-case results

| Scenario | Result | Evidence |
|---|---|---|
| Add without required option | **WORKS**: `priceCartLine` rejects and renders an inline choice error; server also rejects missing required selections. The API contract test passed; UI missing-option click not separately exercised. | `components/customer/item-modal.tsx:80-107`; `lib/domain/rules.ts:226-268`; `tests/api.test.mjs:388-397` |
| Quantity limit | **WORKS**: UI and cart cap at 10 per dish across variants; server rejects 11 and accepts 10. | `lib/domain/rules.ts:32,226-268`; `components/providers/cart-provider.tsx:15-83`; `tests/api.test.mjs:355-386` |
| Item becomes unavailable after add | **WORKS server-side / risky UX**: re-pricing rejects unavailable items; cart summary suppresses invalid line and can look empty/partial while line remains in local storage. No race was executed in browser. | `lib/domain/rules.ts:226-268`; `app/cart/page.tsx:53-70`; code-read only |
| Price changes after add | **WORKS**: displayed cart price is recomputed from snapshot; server re-prices on `PLACE_ORDER`, so stale client amount is not trusted. Exact concurrent price-change race not run. | `app/cart/page.tsx:53-70,121-149`; `lib/domain/reducer.ts:657-670`; code-read only |
| Ordering paused after cart is full | **WORKS**: cart remains; button is disabled from snapshot and server independently rejects `PLACE_ORDER`. | `app/cart/page.tsx:93-100,217-224`; `tests/api.test.mjs:1628-1703` |
| Cart on refresh/back/close-reopen | **RISKY / code-read only**: localStorage key persists and loaded lines are capped. Read/parse failures return an empty cart; writes are unguarded and can fail without a user-visible persistence warning. Same-origin browser profile required. Browser refresh/back/close-reopen was not tested. | `components/providers/cart-provider.tsx:8-45` |
| Place same order twice / double tap | **RISKY**: button disables while request is pending, but `PLACE_ORDER` has no request idempotency key. A retried/parallel request can create a second ticket. No double-tap UI test. | `app/cart/page.tsx:44,102-149,416`; `lib/domain/reducer.ts:600-776`; code-read only |
| Stale cart submitted | **WORKS server validation**: current availability, options, quantity and price are checked by reducer before creating order; failure is surfaced inline. | `lib/domain/reducer.ts:657-670`; `lib/domain/rules.ts:226-268`; code-read only |
| Missing/invalid table token | **WORKS**: order and table snapshot are scoped to matching QR token; missing/wrong token returns no table or 404 for order/bill; regenerated token revokes old one. | `tests/api.test.mjs:1315-1373`; `lib/domain/qr-token.ts` |
| Guest closes browser after paying | **NOT VERIFIED** for Razorpay. Local cash/simulator browser tests completed, but browser-close after captured gateway payment was not simulated. Checkout dismissal cancels an unsubmitted intent; a later webhook for a cancelled intent is rejected. | `app/bill/[orderId]/page.tsx:232-333`; `lib/payments/process.ts:74-82`; code-read only |
| Webhook arrives twice | **WORKS** for same event ID: only one successful payment record. | `lib/domain/reducer.ts:1928-1947`; `tests/api.test.mjs:1490-1538` |
| Webhook wrong amount / bad signature | **WORKS**: amount mismatch rejected (400), bad signature rejected (401); no settlement. | `lib/payments/process.ts:78-99`; `tests/api.test.mjs:1393-1431` |
| Payment attempted on already-paid bill | **WORKS**: new intent is rejected when there are no payable orders; replaying the same simulator intent returns `alreadySettled` without another record. | `lib/domain/rules.ts:329-368`; `app/api/payments/simulate/route.ts:42-51`; `tests/api.test.mjs:1448-1459` |
| Pay after table session is closed | **WORKS server-side**: intent and cash request require an open session. Closed-session payment was not separately exercised in the browser. | `app/api/payments/intent/route.ts:45-62`; `lib/domain/reducer.ts:1718-1725`; code-read only |
| Staff closes a served but unpaid session | **RISKY**: `CLOSE_SESSION` checks only active order statuses, not outstanding payment; after closure table cash/intent requests require an open session and are rejected. | `lib/domain/reducer.ts:1285-1297,1718-1725`; code-read only |
| Staff confirms cash twice | **WORKS**: second confirmation returns without creating another payment. | `lib/domain/reducer.ts:1793-1811`; `tests/api.test.mjs:1157-1175` |
| Refund after payment: ledger/loyalty/invoice | **RISKY**: partial/full refund ledger bounds and reconciliation tested; gateway refund is not attempted. Refund route takes an intent ID, so no equivalent cash-refund path was found. Loyalty is not reversed. Post-refund invoice was not asserted and can derive `paid` from zero amount due despite refund. | `app/api/payments/refund/route.ts:15-55`; `lib/domain/reducer.ts:2052-2110`; `lib/invoices/invoice.ts:100-106`; `tests/api.test.mjs:2474-2532` |
| Two phones ordering at same table | **WORKS at API level**: concurrent orders reuse one session; test covered concurrent multi-table ordering and shared session payment reservation, not two physical phones. | `tests/api.test.mjs:1490-1538,1916-1982`; no device test |
| Bill requested before kitchen finishes | **RISKY**: request is allowed for any open session; bill is read-only, but payable-order selection does not require served/received status. Thus payment may be started while kitchen is still preparing. | `lib/domain/reducer.ts:986-1037`; `lib/domain/rules.ts:329-368`; code-read only |
| Order cancelled after partial payment | **NOT VERIFIED**: no partial order settlement is exposed; intents reserve all currently payable orders. Partial refunds exist, but there is no dedicated partial-payment/cancel reconciliation path. | `lib/domain/rules.ts:329-368`; `lib/domain/reducer.ts:2052-2110`; code-read only |
| Network drop mid-checkout | **NOT VERIFIED**: UI surfaces a network error and offers refresh; an ambiguous success/timeout requires reconciliation. No network-throttling/drop test was run. | `app/bill/[orderId]/page.tsx:201-229,267-296,381-418`; code-read only |

## Timing

The snapshot provider uses polling every **1,800 ms**, pauses while a tab is hidden, and refreshes when visible again (`lib/client/refresh-strategy.ts:37-72`; `components/providers/snapshot-provider.tsx:173-180`). This is an upper bound on the next poll start only; server time, browser scheduling and render add latency. Originating customer mutations update the customer snapshot from the mutation response. Playwright assertions verified eventual UI updates but did not collect event-to-screen timestamps.

| Event | Guest reflection | Kitchen reflection | Admin reflection | Evidence / status |
|---|---|---|---|---|
| Menu/option/cart changes | Local UI immediate; exact time N/T | N/A | N/A | Browser screenshot observation; no network mutation |
| Order created | Tracking after mutation; exact seconds N/T | Ticket eventually visible; exact seconds N/T | Order eventually visible; exact seconds N/T | Cash Playwright flow passed; actual per-screen timestamps not collected |
| Preparing/ready | Ready prompt eventually appears; seconds N/T | Immediate mutation response; seconds N/T | Polling snapshot; seconds N/T | E2E passed; `1.8 s` is code-read interval, not measured |
| Served/received | Confirmation prompt/state eventually appears; seconds N/T | Polling snapshot; seconds N/T | Status/alert eventually appears; seconds N/T | Cash Playwright flow passed; seconds N/T |
| Assistance/bill request | Confirmation on mutation response; seconds N/T | Shared snapshot if shown; N/T | Request notification/queue eventually; N/T | API test only; seconds N/T |
| Cash request/confirmation | Pending then paid state; seconds N/T | Payment field shared, no fulfilment change; N/T | Cash queue and confirmation; N/T | Cash Playwright flow passed; per-screen timestamps not collected |
| Simulator settlement/webhook | Payment confirmation after response; seconds N/T | Shared payment status; N/T | Shared payment status; N/T | Local simulator e2e/API tests; no exact screen times |
| Review/loyalty/session close | Local response/snapshot; N/T | N/A | Feedback/reward/session updates; N/T | API/e2e evidence; no time instrument |

**Conclusion:** The intended “within a couple of seconds” behavior is plausible for visible clients on a healthy local connection, but not verified as an SLA. Polling pauses in hidden tabs; there is no demonstrated cross-instance or live Supabase propagation measurement.

## Worked money examples

Amounts below are integer paise. The eight order cases and the 5% tip were posted to the isolated local API; expected and actual server response fields matched exactly. Seed default tax is 5% exclusive, service charge 0%, discount 0%. `calculateTotals` rounds tax per line (`lib/domain/rules.ts:285-305`).

| # | Example | Expected | Actual | Result |
|---:|---|---|---|---|
| 1 | Margherita x1: 24,900 subtotal + 1,245 tax | 26,145 total | 26,145 | Match |
| 2 | Margherita x2 + cheese: (24,900 + 3,000) x2 = 55,800; tax 2,790 | 58,590 total | 58,590 | Match |
| 3 | Margherita x1 + mushrooms: 27,400 subtotal; tax 1,370 | 28,770 total | 28,770 | Match |
| 4 | Penne x2 + medium + cheese: 42,000 subtotal; tax 2,100 | 44,100 total | 44,100 | Match; also asserted by `tests/api.test.mjs:325-353` |
| 5 | Penne x10 mild: 180,000 subtotal; tax 9,000 | 189,000 total | 189,000 | Match; quantity 10 accepted by test |
| 6 | Lemonade large: 17,000 subtotal (11,000 + 6,000); tax 850 | 17,850 total | 17,850 | Match |
| 7 | Penne x1 + cheese/mushrooms/olives: 25,500 subtotal; tax 1,275 | 26,775 total | 26,775 | Match |
| 8 | Cold coffee large x3: (16,000 + 6,000) x3 = 66,000; tax 3,300 | 69,300 total | 69,300 | Match |
| 9 | 5% tip on 26,145 paise: `Math.round(26,145 × 5 / 100)` = 1,307; payable 27,452 | Tip 1,307; settlement 27,452 | Tip 1,307; simulator event 27,452 | Match |

Additional tested financial behavior:

- Tax is **exclusive** in the current calculation: subtotal is the menu/modifier amount and tax is added to total. There is no inclusive-tax configuration or extraction path (`lib/domain/types.ts:85-103`; `lib/domain/rules.ts:285-305`). This is code plus real local order totals; tax treatment for a real restaurant’s legal configuration was not assessed.
- CGST/SGST breakup uses the authoritative tax total; an odd 1,501-paise tax splits 750 + 751 paise. IGST uses the full amount. Test passed (`tests/invoices.test.mjs:105-117`).
- Invoice fixture totals are 30,000 subtotal + 1,500 tax + 2,300 service charge = 33,800 paise; line totals 16,850 + 16,950 = 33,800. Invoice test passed (`tests/invoices.test.mjs:19-79,119-132`).
- PDF fixture formatting converts 33,800 paise to “Rs 338.00”; PDF build test passed (`tests/invoices.test.mjs:140-153`).
- Discounts are currently hard-coded as zero in the bill preview; no discount calculation is present (`lib/domain/rules.ts:390-463`).
- Multi-order session totals sum per-order totals; API test checks the session total and payment amount against both orders (`tests/api.test.mjs:1984-2023`). A bill totals order taxes per order; no session-level tax recomputation is done.
- **Outstanding vs paid after refunds:** full refunds mark orders refunded and exclude them from amount due, while successful-payment aggregation counts only payments whose status remains succeeded (`lib/domain/reducer.ts:2091-2108`; `lib/domain/rules.ts:418-455`). The invoice builder then treats zero amount due as paid (`lib/invoices/invoice.ts:100-106`). The post-refund invoice total/paid/ledger alignment was not tested; this is a finding, not a verified correct result.
- Cash payments set `tipPaise: 0`; the selected tip is not included in cash settlement (`lib/domain/reducer.ts:1745-1763`). No cash custom-tip example can be considered correct today.

## Payment recording model gap analysis

| Target rule | Status | What is present | What is missing |
|---|---|---|---|
| One settlement record per payment, including method, amount, tip, confirmer, reference and timestamp | **PARTIAL** | `Payment` includes method, amount in paise, tip, timestamps, transaction/gateway references, and a cash-confirming role (`lib/domain/types.ts:283-306`). Cash and gateway settlement each produce a ledger record. | Methods are `cash`, `gateway_sandbox`, `upi_demo`, not `cash | counter_upi | counter_card | online`; cash confirmer is a role, not staff ID; no separate immutable settlement append-only journal; cash tip is always zero; cash refunds lack a supported refund path. |
| Bill states unpaid → pay_requested → paid, with refunded/partial as needed | **PARTIAL** | Computed order payment statuses include unpaid/cash_pending/pending/paid/failed/refunded; payment intent has created/pending/succeeded/failed/cancelled/refunded. Partial refund amount is tracked. | No persisted Bill entity or exact `pay_requested` state. Partial refund does not create a partial-paid bill state; `paidPaise` and refund reporting can disagree after full refund. |
| Guest choice visible to admin and kitchen within a couple seconds | **PARTIAL** | All screens read shared snapshot; polling is 1.8 s and local e2e showed eventual cash confirmation. | No measured timing SLA; hidden tabs pause polling; live Supabase/multi-instance convergence not tested. Kitchen payment display is not verified. |
| Session closes after settlement | **MISSING** | Manager/owner can close session after no active orders (`lib/domain/reducer.ts:1285-1297`). | Payment does not close session; explicit staff action required. Worse, close does not require the bill to be settled, while table payment endpoints require an open session. |
| Stored immutable invoice issued exactly once | **MISSING** | Deterministic PDF generator; invoice number based on order sequence; current totals come from shared bill calculation. | Invoice is dynamically rebuilt on each request; no persisted immutable invoice snapshot/version, issuance event or immutable storage; new orders/refunds can affect a session invoice. |
| Loyalty stamp awarded once | **IMPLEMENTED, with refund gap** | One visit per session; visit is recorded on qualifying close only after payment; event key dedupes (`lib/domain/operations.ts:50-190`). | Refund does not reverse/reconcile the stamp/reward, and refund-after-reward edge not covered by tests. |
| Guest bill before payment labelled provisional; tax invoice only at payment | **MISSING** | Unpaid PDF reports unpaid/amount due; bill preview remains read-only. | Endpoint serves a numbered invoice PDF before payment; no “provisional” label or distinct preview document; no payment-time stored tax invoice. |
| Cash-first safe pilot | **PARTIAL** | Guest request is pending until manager/owner confirms; duplicate cash request/confirmation is idempotent; admin sees cash queue. | Cash tip omitted; no immutable receipt/invoice; no automatic session close; manual reconciliation/refund model is incomplete. |

### Simulator success without real payment

1. **`POST /api/payments/simulate` is the active success-shaped path.** The endpoint creates a synthetic gateway-shaped event and signs it on the server (`app/api/payments/simulate/route.ts:15-74`), then calls the same webhook processor. It is not a real gateway charge.
2. **Exact production reachability condition:** a deployed tenant has `payments.provider = local_simulator` and `payments.mode = sandbox`; a matching `local_simulator` intent exists and is not already settled. The API has no `NODE_ENV`/production prohibition. A request from a guest must pass guest payment-target scope; any request with a staff session bypasses that guest-scope check (`app/api/payments/simulate/route.ts:27-43`). Under those conditions, selecting the simulator success action records a succeeded payment with no external charge.
3. `simulatorGateway.createOrder` returns a synthetic order ID; it does not call an external processor (`lib/payments/gateway.ts:88-119`). The browser’s “Simulate success” affordance is visible for this provider (`app/bill/[orderId]/page.tsx:660-706`).
4. The legacy `RECORD_PAYMENT` reducer branch can create a synthetic `upi_demo` success, but the public mutation route rejects it; the test `RECORD_PAYMENT cannot settle an order through the public mutation endpoint` passed (`tests/api.test.mjs:1889-1907`). No other public success path without a gateway confirmation was found by code-read.
5. Production condition is **not verified** because no deployed configuration was queried. Until verified, set/keep the production provider away from `local_simulator`; do not treat simulator records as money received.

## Findings

| ID | Severity | Title | Evidence | How to reproduce / condition | Suggested fix | Effort |
|---|---|---|---|---|---|---|
| F-01 | P0 | Local simulator can settle production bills without a charge | `app/api/payments/simulate/route.ts:15-74`; `lib/payments/gateway.ts:88-119`; payment settings guard only in route/reducer | In an isolated local run, configure local simulator, create an intent, choose success: ledger becomes paid without an external payment. In production this is reachable if provider is `local_simulator` and mode `sandbox`; production setting is unknown. | Reject simulator whenever `NODE_ENV=production` (server-side, not UI-only); default deployed provider to none/Razorpay sandbox and add startup/configuration go/no-go validation. | S |
| F-02 | P1 | Checkout dismissal can race a real capture | `app/bill/[orderId]/page.tsx:298-315`; `app/api/payments/cancel/route.ts`; `lib/payments/process.ts:74-82` | Code-read only: checkout dismissal can cancel a created intent before a delayed gateway event; webhook processor rejects cancelled intents. If payment was captured but callback/network was lost, guest may be charged while bill stays unpaid. No real Razorpay run. | Reconcile payment entity before cancellation/settlement; never discard a late captured event; provide idempotent status recovery and operational exception queue. | M |
| F-03 | P1 | Invoice is not immutable or payment-gated | `app/api/orders/[id]/invoice/route.ts:14-57`; `lib/invoices/invoice.ts:79-150` | Request PDF/JSON before paying: same API builds a numbered “unpaid” invoice; no stored invoice record exists. | Make prepayment document explicitly provisional; persist a single immutable tax invoice snapshot on successful settlement; keep refunds as linked credit notes. | M |
| F-04 | P1 | Full-refund invoice/loyalty reconciliation is incomplete | `lib/domain/reducer.ts:2052-2110`; `lib/domain/rules.ts:418-455`; `lib/invoices/invoice.ts:100-106` | Refund a paid intent in full: payment/order become refunded and amount due becomes zero; invoice builder maps zero amount due to `paid`. Loyalty activity is not reversed. Post-refund invoice was not executed. | Track gross paid, refunded and net paid separately; issue credit/refund document; define and implement loyalty reversal/revocation policy. | M |
| F-05 | P1 | Place-order mutation lacks idempotency key | `app/cart/page.tsx:102-149`; `lib/domain/reducer.ts:600-776` | Two concurrent/retried identical `PLACE_ORDER` requests each append an order; client button only disables during its own pending request. This exact double-tap was not run. | Add a client-generated idempotency key scoped to guest/table and persist/dedupe it server-side. | M |
| F-06 | P1 | Cash tip selection is silently omitted from settlement | `app/bill/[orderId]/page.tsx:575-588,437-455`; `lib/domain/reducer.ts:1745-1763` | Select any tip and use “Pay cash at reception”: mutation has no tip field; cash payment persists `tipPaise: 0`. | Include validated tip in cash request/payment amount, show cash amount due including tip, and test reconciliation. | S |
| F-07 | P1 | Session may be closed while unpaid, blocking table payment | `lib/domain/reducer.ts:1285-1297,1718-1725,1793-1827,1928-2024` | Serve an order but leave its bill unpaid; manager/owner can close the session because only active order statuses are checked. Cash and online table payment then reject the closed session. Not executed in browser. | Prevent closing with outstanding balance; alternatively support a safe closed-session settlement path. Close only after settlement and record an explicit close event. | M |
| F-08 | P2 | Bill can be requested/paid while kitchen order is active | `lib/domain/reducer.ts:986-1037`; `lib/domain/rules.ts:329-368` | Place an order and request/attempt payment before it is served; bill and payable selection do not require served/received. | Decide whether pre-service payment is permitted; if not, gate request/payment by session order states and report blocking reasons. | S |
| F-09 | P2 | Offline and ambiguous-network recovery is not proven | `components/providers/cart-provider.tsx:25-45`; `components/providers/snapshot-provider.tsx:195-227`; `app/bill/[orderId]/page.tsx:201-229,381-418` | Offline cart can persist locally, but mutations/payment require network; dropped response may leave unknown server status. No network-drop test. | Add explicit retry/status recovery with stable request keys; preserve user-visible pending state and test offline/timeout/reconnect. | M |
| F-10 | P2 | Assistance panel can report “Sent” after a failed request | `components/customer/assistance-panel.tsx:22-29,42-57`; `app/menu/[restaurantSlug]/page.tsx:147-166`; `app/orders/[orderId]/page.tsx:167-178` | Force `CREATE_ASSISTANCE` to fail: parent shows an error toast, but `AssistancePanel.submit` resolves and unconditionally sets “Sent” and closes shortly after. Code-read only. | Make the submit callback return success/failure and only show success/close after a successful mutation. | S |
| F-11 | P2 | Bill fetch failure silently displays snapshot fallback totals | `app/bill/[orderId]/page.tsx:110-135` | Fail the bill/invoice fetch after snapshot loads; the UI retains snapshot totals without marking them stale or showing an error. Code-read only. | Surface fetch failure and stale state; disable payment until authoritative bill data is refreshed and validated. | S |
| F-12 | P2 | Cart persistence write failures are not surfaced | `components/providers/cart-provider.tsx:25-45` | Make `localStorage.setItem` fail (for example, storage quota/security restriction); effect throws and the guest receives no persistence warning. Not exercised. | Catch/report storage write failure and clearly warn when the cart is not persisted. | S |

## Recommended build order

### Safe cash-first pilot

1. **Block simulator in production** and make provider configuration explicit; verify deployed provider before accepting payments (F-01).
2. **Harden cash settlement:** add cash tip support, explicit immutable cash receipt/invoice, reliable duplicate submission handling, and visible authoritative-bill fetch errors (F-05/F-06/F-11).
3. **Settle session lifecycle:** block closing with outstanding balance; close after settlement and reconcile post-close orders/refunds (F-07).
4. Decide whether payment before service is allowed; implement the policy consistently on bill preview, request and payment endpoints (F-08).
5. Run real device acceptance on isolated pilot data; instrument guest/kitchen/admin timestamps; verify cash ledger and invoice totals with finance.

### Add online payments after cash pilot

6. Implement immutable paid invoice snapshots and refund/credit-note/loyalty reconciliation (F-03/F-04).
7. Resolve checkout-dismissal/late-webhook ambiguity and implement idempotent recovery (F-02/F-09).
8. Use Razorpay test mode with server credentials only; test create/order/payment retrieval, exact amount/currency/signature, duplicate and out-of-order webhooks, dropped browser/network, and reconciliation. Keep live mode disabled until those tests pass.
9. Measure cross-context propagation under realistic load and confirm the operational target is met; polling interval alone is not proof.

## What I could not verify

- Any deployed Cloudflare Worker URL/configuration, production tenant payment provider, production simulator reachability, logs, or bindings.
- Remote Supabase migration state, RLS behavior, concurrent multi-instance write behavior, or live Realtime/polling behavior.
- A real Razorpay sandbox Checkout session or signed live webhook; no credentials or gateway call was used.
- Physical QR scanning, actual printer output/PDF viewer, post-payment browser-close behavior, real network-drop behavior, and real-device two-phone concurrency.
- Exact elapsed seconds for each customer/kitchen/admin screen transition. E2E proved eventual visibility; the 1.8 s polling interval is only code-read.
- A complete **table-service online browser journey**. The browser online run covered pickup/preorder with simulator; an additional table-flow harness attempt did not complete, while local simulator settlement was separately verified through the API. No app defect is inferred from that incomplete harness.
- Post-refund invoice totals and loyalty behavior as an executed end-to-end scenario; the risk is identified from the refund and invoice code paths.
- A custom-tip settlement, and an exact same-order comparison of bill preview, generated PDF, and ledger after payment. Percent tip and order totals were checked against API responses; invoice fixtures were tested separately.
- Whether inclusive tax treatment, cash-drawer reconciliation, or local legal invoice requirements are appropriate for the deployed restaurant.
