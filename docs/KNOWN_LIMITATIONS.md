# TableFlow — Known Limitations & Unfinished Items

Date: 2026-12-08

This document records what is **not** production-ready, what could not be verified in this environment, and what remains outside the current sprint scope.

## 1. Payment integration

- **No live Razorpay sandbox credentials in this environment:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` were not provided. Server-side `razorpay_sandbox` order creation, browser Razorpay Standard Checkout (`https://checkout.razorpay.com/v1/checkout.js` on `/bill/[orderId]`), checkout dismissal (`/api/payments/cancel`), checkout verification (`/api/payments/verify`), and raw-body webhook signature verification (`/api/payments/webhook`) are implemented and refuse non-`rzp_test_` keys (verified by test), but live HTTP calls to `api.razorpay.com` and the live Razorpay modal flow have not been executed against real test keys.
- **No partial payments or split bills:** Checkout settles all currently payable orders in the open table session together. Partial/split-item payments are not implemented.
- **Reconciliation UI:** `Payment.reconciliationState` (`not_required`, `pending`, `matched`, `unmatched`) is stored on payment records, and `pending` intents plus payment/receipt references are surfaced on `/bill/[orderId]` and `/admin/orders`, but there is no dedicated admin reconciliation queue or manual override screen.
- **Legacy `upi_demo` path:** `RECORD_PAYMENT` is rejected by `/api/mutations` with `403 PAYMENT_VERIFICATION_REQUIRED`. The reducer case is retained only so historical regression data stays readable; there is no reachable public path that marks an order paid without a verified payment event.

## 2. Persistence & concurrency

- **Supabase adapter optimistic locking is unverified at runtime:** `LocalDemoAdapter` serializes writes through an in-process promise queue, so concurrent requests against `data/demo-store.json` are ordered safely. `SupabaseAdapter` includes optimistic version locking against `app_states.version` (up to 3 retries, returning `409` on contention), but this path has **not** been executed against a live Supabase project because no credentials are configured in this environment.
- **Supabase runtime unverified:** No `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` was configured in this environment; all tests ran against `LocalDemoAdapter`.
- **Single-process automation trigger:** `applyAutomations` runs inside snapshot reads/mutations rather than a background cron worker. If no client polls `/api/state` and no mutation occurs, delay/escalation flags wait until the next request.

## 3. Authentication & security

- **File-backed identity and sessions:** staff credentials (`data/staff-accounts.json`) and server-side sessions (`data/auth-sessions.json`) are JSON files on the server process. This is safe for a single Node instance and the local demo, but it is **not** a multi-instance or serverless deployment story. Supabase Auth (or a shared session table) is required before scaling horizontally.
- **No Supabase Auth integration yet:** `lib/auth/accounts.ts` is the single provider seam (`authenticate`, `findAccountById`). A real identity provider has not been wired or tested.
- **Seeded demo accounts:** `owner / demo-owner-pass`, `manager / demo-manager-pass`, `kitchen / demo-kitchen-pass` are created on first start unless `TF_SEED_*_PASSWORD` is set. They must be replaced before any shared deployment.
- **Demo login shortcut:** `/api/auth/demo-login` exists for the LocalDemoAdapter in development only. It is disabled in production builds, when Supabase is the active adapter, or when `TF_DEMO_AUTH=off`.
- **Route protection is client gate + API enforcement:** Admin, Kitchen and Setup pages render only behind a `StaffGate`, and every API they use independently verifies the session. There is no Next.js middleware check yet, so an unauthenticated visitor can still download the admin page bundle (without data or mutation access).
- **`SESSION_SECRET` is required in production:** without it, session creation/validation fails with `503 AUTH_CONFIG` rather than using a known fallback.
- **Login rate limiting is in-process:** 10 attempts per IP+username per 10 minutes, reset on restart and not shared between instances.
- **Guest table scope:** guests who present `?table=N` can read that table's open-session orders (the QR-menu model). Guest tokens scope a diner's own loyalty record and orders; they are not accounts.
- **Guest token is browser-local:** clearing browser storage or switching phones starts a new token until staff link it.
- **`app_states` is still a single JSONB snapshot** per restaurant; relational tables are not queried by the adapter yet.

## 4. QR toolkit & real-device testing

- **Physical device testing not run:** No physical phones, printers, or restaurant Wi-Fi network were available in this environment. QR scanning on multiple phones, printed label legibility, and cellular/Wi-Fi connectivity drops remain **pending** real-world verification (see the checklist in `docs/TEST_RESULTS.md`).
- **No ZIP archive download:** The QR toolkit provides a printable sheet (`window.print()`), individual table PNG downloads (`/api/tables/[id]/qr?download=1`), and a CSV export of table URLs rather than a bundled `.zip` (avoiding new dependencies).
- **Browser click-through not performed this sprint:** the new sign-in, table picker, admin notification sync and Wi-Fi panel were verified by typecheck, API tests and the production build, not by interactive browser testing.

## 5. Notifications & search

- **No browser push notifications:** Explicitly out of scope. Staff rely on the shared `NotificationBell` (polling `/api/state` every 1.8s locally) and best-effort audio alerts; guests rely on `/orders/[orderId]`.
- **Served confirmation is derived from order state, not a push message:** guest snapshots intentionally contain `notifications: []`, so the ready prompt (“has it been served?”) and the received prompt are rendered from `order.status === 'ready'` / `'served'` and `servedResponse`. There is no per-guest inbox, unread badge or push delivery; a closed tab sees the prompt when it reopens.
- **No timer-based readiness/service escalation:** an unanswered ready order stays `READY` and an unanswered served order stays `SERVED` indefinitely by design. Staff see them in the Admin serving queue and can serve/close manually; there is no automatic “not served” assumption, reminder schedule or auto-close.
- **Realtime with Supabase:** `0002_lock_down_app_states.sql` removes `app_states` from the Realtime publication. If Supabase is enabled, live updates fall back to polling unless an authenticated server-side stream is added.
- **Order search scope:** `/admin/orders` searches order number, table label, item names, order notes, and payment/receipt references, plus status, delayed, and unpaid filters.

## 6. Served lifecycle & bill preview

- **Guest identity is table-scoped for reads, token-bound for writes:** a guest who presents `?table=N` can read that table's open-session orders (the QR-menu model). Order/session-bound mutations (confirm served, report not served, confirm received, not received, feedback, request bill, request cash) are now rejected (`404`) when the order/session carries a different browser token. Legacy tokenless demo rows and any same-table guest who never placed an order can still read the table's orders. A production deployment should add authenticated diner accounts for stronger per-person isolation.
- **One open bill request per table:** `REQUEST_BILL` is idempotent while a pending/acknowledged bill request exists. Once staff resolve it, the guest can request again. There is no per-order bill split.
- **Bill preview is read-only:** `/api/sessions/[id]/bill` and the tracking-page preview never write payments. Settlement still requires the verified payment flow; the preview cannot be used to mark an order paid.
- **Discounts are modelled but not configured:** `discountPaise` is returned as `0` until a discount feature exists. Totals are computed from seeded tax/service-charge settings, not edited in the preview.
- **Migration `0003` is unapplied:** the relational schema change for `received`/`served_response` is committed but has not run against a live Supabase project. The runtime `LocalDemoAdapter`/`SupabaseAdapter` snapshot JSONB already carries the new fields via normalization.
- **Supabase validation missing:** the domain rejects invalid transitions for both adapters, but the relational `orders` table is not queried at runtime; enforcing the same constraints in SQL triggers is still pending.

## 7. Integrated lifecycle extensions (2026-12-08)

- **Lint is not configured:** `npm run lint` calls the deprecated `next lint` command, which opens an interactive ESLint setup prompt because no config or ESLint dependency exists. CI/type safety therefore relies on `npm run typecheck` and `npm run build`; ESLint should be added and configured before a team workflow depends on `npm run lint`.
- **Migration `0004` is unapplied:** `supabase/migrations/0004_integrated_lifecycle.sql` adds business type/fulfilment, guest token/consent, cash settlement fields, payment intents, loyalty stamps/reward codes and notification records. It has not run against a live Supabase project. The runtime continues to persist the JSONB snapshot through `app_states`; the relational tables are a target schema, not the read/write path.
- **Bakery/café operations are configuration-only:** `businessType` and `fulfilmentModes` are stored and validated, and the seeded menu can be replaced. There is no bakery preorder scheduling, pickup-ready queue, counter-order screen, or café-specific service model. The UI and lifecycle remain table-oriented.
- **Cash confirmation is staff-attested by role:** `CONFIRM_CASH_PAYMENT` is owner/manager-only and records the confirming role and a receipt number after the physical cash is collected. The current snapshot model does not store the individual staff account id for the cash confirmation. There is no cash drawer, shift reconciliation, or gateway reconciliation for cash.
- **Loyalty stamps require a paid, closed order:** closing an unpaid order records no stamp by design. If payment succeeds after close, the payment path records the visit once. Refunding a paid order does not reverse a stamp or reward, and there is no manual stamp adjustment UI.
- **Reward expiry is lazy:** `applyRewardExpiry` runs during snapshot reads/mutations, so an active reward past its date is rejected at redemption immediately, but its stored status changes only on the next request. There is no background scheduler.
- **No push or outbound marketing delivery:** optional loyalty consent is captured, but no SMS/email/WhatsApp message is sent. The phone number is held only on the staff customer record and is never included in guest snapshots.
- **No Playwright/browser E2E:** the lifecycle, cash, loyalty and security paths are covered by API integration tests against a live Next.js server. Interactive UI flows, printing, and real-device QR scanning remain manual checks.
- **No penetration test or load test:** authorization, IDOR and tenant-scope checks are asserted by the API suite, but a professional security review and load testing have not been performed.
