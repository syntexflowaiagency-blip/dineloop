# TableFlow — Integrated Lifecycle Implementation Report

Date: 2026-12-08
Environment: Windows, Node.js, Next.js 15.5.29, local `LocalDemoAdapter` against `data/demo-store.json`.
Scope: connect the MVP lifecycle (QR → order → kitchen → served/received → bill → payment → loyalty), add the cash-at-reception path, harden loyalty rewards, add multi-business configuration, tighten guest/tenant security, and record verified evidence.

> **Launch classification: supervised demo / pilot on the local adapter only.**
> The local lifecycle, cash, loyalty, payment-simulator and authorization paths are verified by the automated suite. The app is **not production-ready**: no live Supabase project, no Razorpay test credentials and no physical device/printer/browser E2E run were available. SQL migrations `0003` and `0004` are written but **not applied**. `npm run lint` is not configured. See §9 for the blocker table.

---

## 1. Executive summary

| Area | Result |
|---|---|
| Guest lifecycle end to end | Implemented and verified by API tests |
| Kitchen / served / received handoff | Implemented and verified; the guest can confirm service at Ready; only the guest confirms receipt; staff can still serve/close an unanswered order |
| “Not yet” assistance path | Implemented and verified at both Ready and Served; one deduped Admin alert per order |
| Session bill | Server-calculated, read-only preview; verified to never settle payment |
| Online payment | Server-priced intents, signed webhook/simulator path, idempotent events; verified locally. Live Razorpay unverified |
| Cash at reception | Implemented and verified: guest request → `cash_pending` → staff-only confirmation |
| Loyalty | Optional enrollment/consent, stamp per paid+closed visit, unique reward code, configurable expiry, single-use server-side redemption; verified |
| Multi-business foundation | Business type + fulfilment mode config implemented and verified; café/bakery operational workflows are not built |
| Security | Server-derived auth/RBAC, guest-token mutation binding, scoped guest snapshots, verified no public settlement; RLS unverified |
| Database target schema | New additive migration `0004`; runtime remains JSONB snapshots |
| Static checks | Typecheck and production build pass; lint unavailable (no ESLint config) |
| Automated tests | **46/46 pass** (`npm test`, ~35 s) |

---

## 2. Architecture preserved

- The existing **Customer / Kitchen / Admin** structure is preserved. There is no Waiter UI; `/service` remains removed and ready-order handoff / assistance live in Admin.
- Domain logic remains in `lib/domain/*` (types, rules, reducer, operations, settings, seed). The reducer is the single mutation authority.
- Server routes own authentication, authorization and data scoping (`lib/auth/*`, `lib/server/scope.ts`, `app/api/*`).
- Runtime persistence is still the JSONB snapshot through `LocalDemoAdapter` or `SupabaseAdapter`. The relational schema is a target, not yet the runtime path.
- Money is stored as integer paise. Server timestamps are ISO strings in the snapshot.

---

## 3. Feature matrix

Status vocabulary: **Verified** = exercised by the automated API suite; **Implemented** = code/UI exist and typecheck/build pass but no dedicated external verification; **Partial** = foundation only; **Not implemented**.

| Feature | Status | Evidence / notes |
|---|---|---|
| Guest ordering without an account | Verified | Server-priced customized order; quantity/customization validation |
| Table session reuse | Verified | Parallel guests share one session; one payment intent wins |
| Lifecycle `NEW → PREPARING → READY → SERVED → RECEIVED → CLOSED` | Verified | Role-gated transitions; invalid skips rejected |
| Guest-ready service prompt | Verified | At `READY`, guest sees “has it been served?”; “Yes” → `SERVED`; “Not yet” keeps `READY` and raises one alert |
| Guest-only “received” confirmation | Verified | `CONFIRM_ORDER_RECEIVED`; idempotent; guest cannot start/serve/close through staff actions |
| Received prompt + “Not yet” | Verified | Stays `SERVED`; one deduped Admin assistance alert; later “Yes” still works |
| No-response fallback | Verified | Unanswered `READY` stays `READY`; unanswered `SERVED` stays `SERVED`; staff can still serve/close |
| Multi-order session independence | Verified | Confirming one order does not touch its sibling |
| Read-only session bill | Verified | `/api/sessions/[id]/bill`; itemized totals; never writes a payment |
| Manual bill request | Verified | One open bill alert per table while pending |
| Verified online payment (sandbox/simulator) | Verified locally | Intent → signed event → settlement; amount mismatch/duplicate event handled |
| Live Razorpay checkout / webhook | Implemented, unverified externally | No `rzp_test_` credentials; network path not executed |
| Cash at reception | Verified | Guest request creates one pending cash row and `cash_pending`; staff confirmation settles idempotently |
| Payment/fulfilment independence | Verified | Cash request leaves order `new`; payment status is separate |
| Loyalty enrollment + optional consent | Implemented | Optional name/phone/consent; no marketing delivery exists |
| Stamp per paid + closed visit | Verified | Unpaid close earns no stamp; later payment records one; duplicate event adds none |
| Reward code issuance + expiry | Verified | Unique `LF-XXXXXX`, configurable days, lazy expiry sweep |
| Single-use reward redemption | Verified | Staff-only by code/reward id/legacy activity id; expired/redeemed rejected |
| Business type (restaurant/café/bakery) | Verified | Admin-only; café/bakery saved; unknown type rejected |
| Fulfilment modes | Verified | Canonical lists; unsupported modes dropped or rejected |
| Café/bakery operational workflows | Partial | Configuration only; no pickup queue, preorder scheduling, or counter-order screen |
| Tenant-derived identity | Verified | `restaurantId`/role from server session; payload values discarded |
| Guest token mutation binding (IDOR guard) | Verified | Confirm-served/not-served/confirm-received/not-received/feedback/bill/cash reject a different token with `404` |
| Guest snapshot minimization | Verified | No staff/customers/notifications/Wi-Fi password; phone/consent redacted |
| Public settlement blocked | Verified | `RECORD_PAYMENT` → `403 PAYMENT_VERIFICATION_REQUIRED`; payment mutations server-only |
| Relational schema for new features | Implemented, not applied | `0004_integrated_lifecycle.sql`; runtime still JSONB |
| Push notifications | Not implemented | Explicitly deferred |

---

## 4. Lifecycle results (scenario A–H)

Each row maps to a test in `tests/api.test.mjs`. “Pass” means the assertion ran against a live Next.js server on port 3100 with `TF_DEMO_AUTH=off`.

| ID | Scenario | Result | Test evidence |
|---|---|---|---|
| A | Full visit: order → kitchen → ready prompt → served → received → bill → verified payment → loyalty | **Pass** | `order status follows New → Preparing → Ready → Served → Received → Closed`; `a ready order asks the guest and only the owning guest can confirm service`; payment and loyalty tests |
| B | Cash at reception: guest requests, staff confirms | **Pass** | `cash payments stay pending until staff confirm receipt` |
| C | Guest says “Not yet” (ready or served) | **Pass** | `a ready order asks the guest and only the owning guest can confirm service`; `“Not yet” keeps the order served, alerts staff once, and never blocks a later confirmation` |
| D | Multiple orders in one session | **Pass** | `confirming one order does not touch sibling orders and the bill preview never settles payment`; `parallel guests share one session and only one payment intent can reserve the bill` |
| E | Loyalty return / expiry / duplicate redemption | **Pass** | `loyalty counts one visit per session, progresses, identifies and redeems once`; `a closed visit earns no stamp until payment succeeds, then exactly once`; `an expired loyalty reward code is rejected server-side` |
| F | Payment failure / retry / duplicate webhook | **Pass** | `a failed sandbox payment never becomes Paid`; `failed sandbox payment allows a retry and never marks the order paid`; duplicate simulate/webhook assertions |
| G | Tenant isolation / guest IDOR | **Pass** | `restaurant identity always comes from the server session, never the payload`; `guest snapshots never expose staff, customers, notifications or Wi-Fi passwords`; `a customer only receives their own table and guest-token data`; `guest mutations are bound to the browser token that placed the order` |
| H | Café / bakery configuration | **Partial pass** | `café setup rejects customer edits and saves manager profile details`; `business type and fulfilment modes are administrator-controlled and normalised`. Bakery business-type validation passes; no bakery preorder/pickup flow exists to test |

### Lifecycle invariants verified

- Staff (kitchen/manager/owner) control preparation and ready; the guest can confirm a ready order as served.
- Only a guest can confirm receipt, and only after `SERVED`.
- No timer or background job changes order status; delay/escalation are flags/notifications only.
- A guest who never responds leaves the order `READY` (before service) or `SERVED` (after service); staff can still serve/close.
- Confirmation is idempotent: repeated taps do not rewrite `servedAt`/`receivedAt` or duplicate notifications.
- “Not yet” creates one pending assistance alert per order and resolves it when service/receipt is confirmed.
- Bill preview and request never mark anything paid.
- Cash request does not change fulfilment status; confirmation marks payment paid once.
- Loyalty stamps require both `closed` and `paid`; duplicate payment events cannot double-stamp.

---

## 5. Security audit

| Control | Status | Evidence / residual risk |
|---|---|---|
| Server-derived role and tenant | **Pass** | `authorizeMutation` discards payload `role`/`restaurantId`; staff role comes from the verified session |
| Staff authentication | **Pass** | scrypt password hashes; HMAC-signed HttpOnly cookie; server-side session registry |
| Session forgery / expiry / logout revocation | **Pass** | Forged, expired, unknown and post-logout cookies rejected |
| RBAC | **Pass** | Central permission table; guest `401`, under-privileged staff `403`; kitchen cannot manage admin resources |
| Guest mutation scoping | **Pass** | `assertGuestMutationScope` binds order/session-bound actions to the presenting guest token; mismatch returns `404` |
| Guest read scope | **Pass (table-scoped model)** | `?table=` exposes that table's orders; guest-token reads expose only that token's customer/orders; phone/consent/staff/notifications hidden |
| Public payment settlement | **Pass** | `RECORD_PAYMENT` forbidden; intent/apply/cancel are server-only and reachable only through payment routes |
| Payment amount trust | **Pass** | Amount always recomputed server-side; gateway amount mismatch rejected |
| Webhook authenticity | **Pass (simulator)** | HMAC-SHA256 timing-safe compare; invalid signature `401`; live Razorpay signature unverified externally |
| Idempotency | **Pass** | Intent status + processed event ids; duplicate delivery creates no second payment/stamp |
| Input validation | **Pass (domain)** | Quantities, required options, prices, settings/link sanitization, business-type/mode validation; API suite asserts representative cases |
| Secrets handling | **Pass (reviewed)** | Service keys/session secrets are server env only; no `NEXT_PUBLIC_*` secret; no secret printed in docs/tests |
| Rate limiting | **Partial** | Login rate limit is in-process (10 attempts/IP+username/10 min). No distributed limit for public mutations/payment routes |
| Supabase RLS | **Unverified** | `0002/0003/0004` describe lockdown intent but have not been applied or tested against a live project |
| Penetration / load testing | **Not done** | No external security scan or load test |
| Tenant separation in multi-tenant runtime | **Partial** | Domain/session model is tenant-aware, but the demo runs one seeded restaurant and the relational multi-tenant path is unexercised |

### Deliberate model notes

- Guest reads remain table-scoped (QR-menu model); guest writes are token-bound where an order/session carries a token. Tokenless legacy demo rows stay accessible.
- Guests never receive staff/customer/notification/payment-ledger data; guest snapshots set `notifications: []`.
- The shared table bill is visible to guests at that table by design; no phone/consent data is included.

---

## 6. Data model and migrations

New/updated domain fields:

- `Restaurant.businessType` (`restaurant | cafe | bakery`) and `Restaurant.fulfilmentModes` (`table | counter | pickup`).
- `PaymentStatus` adds `cash_pending`; payment method adds `cash`; payments gain session id, receipt number, staff confirmer, gateway/intent references and reconciliation state.
- `CustomerRecord` guest token, loyalty consent fields; guest snapshots redact phone/consent.
- `LoyaltyReward` entity with unique code, status (`active | redeemed | expired`), issue/expiry/redemption timestamps and staff redeemer.
- Loyalty activity type adds `reward_earned`; redemption ledger links reward/visit.
- Business profile mutation, cash request/confirm mutations, reward redemption by code/id.
- Snapshot normalization/backfill keeps older JSONB data readable (`normalizeSnapshot`).

Migration:

- `supabase/migrations/0004_integrated_lifecycle.sql` (new, additive, **not applied**) covers business type/fulfilment, guest token/consent, cash payment columns and method constraint, payment intents, loyalty stamps/reward codes, notification records, indexes and an RLS/revoke baseline.
- Existing `0001_initial.sql`, `0002_lock_down_app_states.sql`, `0003_order_received_lifecycle.sql` were **not edited**. `0003` also remains unapplied.
- No duplicate source of truth is introduced in the runtime: the snapshot remains the single runtime store; relational tables are the target schema.

---

## 7. Integration status

| Integration | Status | Detail |
|---|---|---|
| Local adapter | **Verified** | All 46 tests run against `LocalDemoAdapter`; serialized writes avoid local race conditions |
| Supabase adapter | **Unverified** | No project/credentials; optimistic version locking implemented but not executed |
| Supabase RLS / migrations | **Unverified** | `0002`, `0003`, `0004` not applied; no SQL policy test |
| Razorpay sandbox | **Unverified externally** | Server code refuses non-`rzp_test_` keys; live order/checkout/webhook not executed |
| Local payment simulator | **Verified** | Same signed-webhook pipeline as production shape; failure/pending/retry/duplicate covered |
| Browser UI / Playwright | **Not run** | No Playwright suite; UI verified by typecheck/build and manual checklist only |
| Physical QR / printer | **Not run** | No devices/printer; QR images and URLs are generated and tested via API |
| Push notifications | **Not implemented** | Explicitly out of scope; polling bell only |
| SMS/email/WhatsApp loyalty messages | **Not implemented** | Consent is captured; no outbound delivery |

---

## 8. Files changed

| File | Change |
|---|---|
| `lib/domain/types.ts` | Business/fulfilment, cash status, consent, `LoyaltyReward`, reward activity |
| `lib/domain/reducer.ts` | Business profile, cash request/confirm, reward redemption, paid-only visit recording, lifecycle guards |
| `lib/domain/rules.ts` | Business labels/defaults, allowed fulfilment modes, payment/bill semantics |
| `lib/domain/operations.ts` | Reward code issuance, expiry sweep, visit de-duplication/qualification |
| `lib/domain/settings.ts` | Cash toggle, reward expiry days, sanitization |
| `lib/domain/seed.ts` | Business/payment/loyalty defaults |
| `lib/data/adapter.ts` | Snapshot normalization/backfill for new fields |
| `lib/auth/permissions.ts` | Permissions for business/cash/reward mutations; public guest actions pinned |
| `lib/server/scope.ts` | Guest snapshot minimization + `assertGuestMutationScope` IDOR guard |
| `app/api/mutations/route.ts` | Enforces guest scope before applying public mutations |
| `app/admin/settings/page.tsx` | Business type/fulfilment, cash and reward-expiry controls |
| `app/admin/customers/page.tsx` | Reward-code redemption, consent/activity display |
| `app/admin/orders/page.tsx`, `app/admin/page.tsx` | Cash/bill/lifecycle visibility and confirmation actions |
| `app/bill/[orderId]/page.tsx` | Cash request/confirmation states, receipt/invoice display |
| `components/customer/loyalty-card.tsx` | Consent capture, reward code/expiry display, paid-visit copy |
| `components/customer/ready-notification.tsx` | Ready-stage “has it been served?” prompt with Yes/Not yet | 
| `components/customer/served-notification.tsx` | Received-confirmation prompt and idempotent actions |
| `components/customer/review-prompt.tsx` | Post-payment review prompt |
| `tests/api.test.mjs` | 46-test integrated suite incl. ready-service prompt, IDOR, cash, business, reward and paid-visit cases |
| `supabase/migrations/0004_integrated_lifecycle.sql` | New additive target schema (unapplied) |
| `docs/INTEGRATED_LIFECYCLE_IMPLEMENTATION_REPORT.md` | This report |
| `docs/FEATURE_STATUS.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/TEST_RESULTS.md` | Refreshed status, limitations and test evidence |

---

## 9. Commands and results

Run from the repository root on 2026-12-08:

| Command | Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **Pass**, 0 errors |
| `npm test` (`node --test tests/*.test.mjs`) | **Pass, 46/46**, 0 failures, ~35 s |
| `npm run build` (`next build`) | **Pass**, 34 routes compiled |
| `npm run lint` (`next lint`) | **Could not run**: no ESLint config/dependency; command opens the interactive setup prompt |

The test server runs with `TF_DEMO_AUTH=off`, so the suite exercises the production authorization path (real `/api/auth/login`, session cookies, no demo shortcut). Guest calls carry no staff cookie; guest-token cases send `x-guest-token`.

### External blockers (must not be treated as verified)

| Blocker | Impact |
|---|---|
| No live Supabase project/credentials | Adapter, RLS, migrations `0002/0003/0004` unverified and unapplied |
| No Razorpay `rzp_test_` keys | Live order creation, checkout modal and real webhook delivery unverified |
| No physical devices/printer | QR scanning, label printing, multi-device real-network behaviour unverified |
| No Playwright runner | Interactive browser flows, accessibility and responsive behaviour unverified |
| No ESLint config | `npm run lint` is not a usable gate |

---

## 10. Manual test guide (no secrets)

Use a local/dev instance with the seeded demo data. Do not use real customer data or live payment keys.

1. **Reset and sign in**
   - Sign in as owner, manager and kitchen at `/login`.
   - Confirm each role reaches only its allowed areas; kitchen cannot open Admin management actions.
   - Sign out and confirm Admin/Kitchen APIs return `401`.
2. **Guest order**
   - Open a table QR route (`/menu/<slug>?table=N`) in a private window.
   - Add a customized item, place the order, and confirm the total is server-calculated.
   - Place a second order at the same table; confirm both appear in one session.
3. **Kitchen → ready → guest service prompt**
   - On `/kitchen`, start preparation and mark ready.
   - Confirm the guest menu/tracking page shows “Order #N is ready — has it been served?” with **Yes, it's served** and **Not yet**.
   - Tap **Yes**; confirm the order moves to `SERVED`. (Staff can still mark an order served from Admin if the guest does not respond.)
4. **Received**
   - After service, confirm the guest tracking page asks “have you received it?”.
   - Tap **Yes**; confirm only that order becomes Received, its sibling is unchanged, and a second tap does not duplicate history/notifications.
5. **Not yet**
   - On a different ready order, tap **Not yet**; confirm it stays Ready and one Admin assistance alert appears. Tap again and confirm no duplicate. Then tap **Yes** and confirm it becomes Served.
   - On a served order, tap **Not yet** again; confirm it stays Served with one alert. Later tap **Yes** and confirm it becomes Received.
6. **Bill (read-only) and cash**
   - Open the table bill preview; confirm itemized subtotal/tax/service/outstanding and that nothing is marked paid.
   - Request a bill; confirm one Admin alert.
   - Request cash payment; confirm the guest sees “awaiting staff confirmation” and the order is still unpaid.
   - As owner/manager, confirm cash received; confirm the payment settles once and a receipt/invoice is shown. Repeat confirmation and confirm no duplicate payment.
7. **Online payment (only with your own test credentials)**
   - Create checkout from the bill, complete a test success, then repeat webhook/verify calls; confirm one settlement.
   - Try a failed/pending test payment, then retry; confirm the order never becomes Paid without a verified success.
   - Confirm a dismissed checkout does not settle.
8. **Loyalty**
   - Enroll with an optional name/phone and explicit consent (or skip).
   - Complete the configured number of paid, closed visits.
   - Confirm a unique reward code appears with an expiry date.
   - As staff, redeem the code once; confirm a second redemption and an expired code are rejected.
9. **Business configuration**
   - As owner/manager, switch business type to café and select table/counter/pickup; save and reload.
   - Switch to bakery; confirm table mode is removed/unsupported and counter/pickup remain.
   - Confirm a guest/kitchen user cannot change the business profile.
10. **Tenant / IDOR checks**
    - In a second private window, place an order with a different guest token, then attempt to confirm/request bill for the first window's order/session; expect `404`.
    - As a guest, attempt `RECORD_PAYMENT` or a staff mutation; expect a rejection.
    - Confirm guest state excludes staff, customers, notifications, Wi-Fi password and customer phone/consent.

---

## 11. Known issues and next steps

1. Add and configure ESLint, then wire `npm run lint` into CI.
2. Apply `0002`, `0003` and `0004` to a controlled Supabase project; test RLS as `anon`/`authenticated`; then exercise the Supabase adapter and concurrency retries.
3. Obtain `rzp_test_` credentials and run the real checkout/webhook flow, including signature failure and duplicate delivery.
4. Run real-device QR, printer and multiple-browser checks.
5. Decide whether to build bakery preorder/pickup and café counter workflows; the current delivery is configuration-only.
6. Consider refunds reversing loyalty stamps/rewards, a reward adjustment audit UI, and a background expiry job.
7. Add distributed rate limiting for public mutations/payment endpoints and migrate file-backed staff/session storage to a shared store before horizontal scaling.
8. Add Playwright (or equivalent) for the guest and staff UI flows once a browser runner is available.
9. Record the individual staff account id (not just the confirming role) for cash confirmations before using the cash flow for shift-level reconciliation.

---

## 12. Launch classification

| Context | Classification |
|---|---|
| Local demo / supervised pilot | **Ready**, with the caveats and manual checks above |
| Café pilot with real customers | **Conditional**: requires Supabase, applied RLS, live payment credentials, device/printer checks and browser E2E first |
| Public production launch | **Not ready**: external integrations, lint/CI, distributed identity/rate limiting, refunds and operational workflows are outstanding |

No push notification, live Supabase, live Razorpay or production-readiness claim is made. Those paths remain external blockers until actually executed and recorded.
