# TableFlow — Test Results & Verification Checklist

## 2026-12-10 Recovery Verification

| Command | Result | Scope |
|---|---|---|
| `npm run typecheck` | **Pass** | 0 TypeScript errors |
| `npm run lint` | **Pass** | 0 errors, 6 warnings (ratified baseline) |
| `npm test` | **82/82 pass** | 82 API/domain tests, 47.474s |
| `npm run build` | **Pass** | 17 static pages and all dynamic routes compiled |
| `npm run test:e2e` | **3/3 pass** | Responsive layout, full restaurant lifecycle, bakery pickup/preorder lifecycle |

The previously failing recommendation authorization test now passes. The complete Playwright suite includes the previously red bakery pickup/preorder workflow and it now places the standalone preorder and completes the pickup lifecycle.

Date: 2026-12-08 (integrated lifecycle extensions; previous run 2026-12-07)
Environment: Local Node/Next.js 15 dev & production build on Windows (`LocalDemoAdapter`, `data/demo-store.json`, file-backed staff accounts and sessions).

## 1. Automated checks run

| Command | Result | Scope |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **Pass** (0 errors) | Full TypeScript codebase |
| `npm run build` (`next build`) | **Pass** (34 routes compiled) | Production bundle; includes served confirmation, bill preview, cash request, loyalty rewards and business settings |
| `npm test` (`node --test tests/*.test.mjs`) | **46/46 pass** | Live Next.js server on port 3100 with `TF_DEMO_AUTH=off`, so the suite exercises the production authorization path |
| `npm run lint` (`next lint`) | **Not runnable** | No ESLint config/dependency is installed; the command opens the interactive setup prompt. See `docs/KNOWN_LIMITATIONS.md` §7. |

The suite signs in through `/api/auth/login` with the seeded staff accounts (owner, manager, kitchen) and sends the session cookie. Guest requests carry no cookie. It does not use the development-only demo-login shortcut.

## 2. Test suite breakdown (`tests/api.test.mjs`)

### Baseline MVP regression (retained, adapted to authenticated staff calls)

Seed snapshot & tenant fields, static food SVG assets, server-side customized order pricing, 10-portion cap across variants, required customization validation, strict `New → Preparing → Ready → Served → Received → Closed` lifecycle, verified sandbox payment settlement, failed payment handling, assistance `Pending → Acknowledged → Resolved`, one-per-order feedback, admin menu/table CRUD + QR PNG + reset, café setup role checks, fixed-palette branding, CSV menu import, table count setup, order on imported menu, full reset.

### Sprint & payment integration coverage

Settings sanitization, loyalty visit/redemption, bulk menu availability + duplicate + QR generation, manual delay flag, server-priced intent and verified settlement, failed-intent retry, parallel guests/intents/webhook idempotency, Razorpay-without-credentials refusal, checkout payload + dismissal + pending verification + `/api/payments/verify` signature checks, `/service` removal + ordering pause + category editing.

### Authentication, authorization & data boundary (new)

1. **`staff sign-in verifies hashed credentials and returns a session cookie`** — invalid password → `401 INVALID_CREDENTIALS`; missing password → `400`; valid login returns role/restaurant; the account store contains only `scrypt$salt$hash` (no plaintext).
2. **`logout revokes the server-side session so the old cookie stops working`** — authenticated QR call → `200`, after logout the same cookie → `401 UNAUTHENTICATED`.
3. **`forged, expired and unsigned session tokens are rejected`** — expired `exp`, tampered signature and unknown `sid` all → `401`.
4. **`guests cannot perform staff mutations and client-supplied roles are ignored`** — guest admin/menu/reset/order-transition attempts → `401`; kitchen session attempting a menu delete → `403`; manager sending `role: owner` for RESET → `403`; no mutation applied.
5. **`restaurant identity always comes from the server session, never the payload`** — a payload naming another `restaurantId` leaves the tenant at `rest_olive_kitchen`.
6. **`guest snapshots never expose staff, customers, notifications or Wi-Fi passwords`** — empty staff/customers/notifications, blank Wi-Fi password, no `olive1234`, no consent value, `guestToken` stripped from orders; `/api/wifi` requires an active table; both QR routes → `401` for guests.
7. **`a customer only receives their own table and guest-token data`** — table 12 state excludes table 13's order; guest-token-only state returns only that guest's order and a phone-less customer record.
8. **`RECORD_PAYMENT cannot settle an order through the public mutation endpoint`** — `403 PAYMENT_VERIFICATION_REQUIRED`, order stays `unpaid`, no payment row created.
9. **`the demo login shortcut refuses to authenticate outside local demo mode`** — `/api/auth/demo-login` redirects to `/login` without setting a cookie.

### Customer journey & served lifecycle (new, 2026-12-07)

10. **`order status follows New → Preparing → Ready → Served → Received → Closed`** (existing test extended) — guest cannot start/serve/close; an early confirmation is rejected (`409 INVALID_TRANSITION`); manager marks served; guest confirms received; manager closes; all lifecycle timestamps are set.
11. **`served order stays served when the guest does not respond and staff can still close it`** — no timer or background job advances a served order; `receivedAt` stays null; manager close still succeeds.
12. **`guest can confirm a served order once and repeated taps are idempotent`** — status becomes `received`; `servedResponse = 'received'`; a second tap keeps the original `receivedAt` and does not create a second notification.
13. **`“Not yet” keeps the order served, alerts staff once, and never blocks a later confirmation`** — status stays `served`, `servedResponse = 'not_yet'`, one pending assistance alert is created, repeat taps do not duplicate it, and a later “Yes” still reaches `received`.
14. **`confirming one order does not touch sibling orders and the bill preview never settles payment`** - two orders share a session; confirming one leaves the other `served`; `/api/sessions/[id]/bill` returns both orders itemized with accurate totals; `REQUEST_BILL` creates one open alert per table and never records a payment or changes the amount.

### Integrated lifecycle extensions (new, 2026-12-08)

15. **`guest mutations are bound to the browser token that placed the order`** - a different token or no token gets `404` for confirm-received and request-bill; the owning token still confirms, and the bill alert is created once.
16. **`cash payments stay pending until staff confirm receipt`** - a foreign token cannot reserve the table's cash payment; the guest request creates one pending cash row and `cash_pending`; repeated taps do not duplicate; order status stays `new`; staff confirmation settles idempotently; guest attempts to confirm are unauthorized.
17. **`business type and fulfilment modes are administrator-controlled and normalised`** - guest `401`, kitchen `403`, manager/owner can switch to café/bakery, unsupported modes are dropped, and an unknown business type returns `400 VALIDATION_ERROR`.
18. **`loyalty counts one visit per session, progresses, identifies and redeems once`** (extended) - reward code issuance at threshold, identification, and single-use redemption by code/id.
19. **`a closed visit earns no stamp until payment succeeds, then exactly once`** - closing an unpaid order records zero visits; a verified payment after close records one; duplicate simulator/webhook delivery does not add a second.
20. **`an expired loyalty reward code is rejected server-side`** - an expired reward cannot be redeemed even if the code is correct.
21. **`a ready order asks the guest and only the owning guest can confirm service`** - a ready order shows the service prompt; another token gets `404`; “Not yet” keeps `READY` and creates one deduped alert; the owning guest confirms `READY → SERVED`, the alert resolves, duplicate taps keep the timestamp, and `CONFIRM_ORDER_RECEIVED` still works afterwards.

## 3. Tests with actual Razorpay sandbox credentials

Status: **Not run (pending credentials)** — `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` were not configured. Live Razorpay order creation, the live `checkout.js` modal, and Razorpay-signed webhook delivery remain unexecuted.

## 4. Supabase

Status: **Not run (no project configured)** - no migration was applied and no Supabase runtime/concurrency test was performed. `supabase/migrations/0002_lock_down_app_states.sql`, `0003_order_received_lifecycle.sql` and `0004_integrated_lifecycle.sql` are written but unapplied. The runtime adapter still stores the whole snapshot as JSONB in `app_states`.

## 5. Multi-person simulation

- **Automated API concurrency:** parallel guests on one table, competing checkout intents, duplicate webhook delivery, multi-role lifecycle transitions (customer/kitchen/manager/owner sessions), duplicate served confirmations, and multi-order sessions where only one order is confirmed received.
- **Not simulated:** multi-browser Realtime/WebSocket sync against Supabase (local mode polls every 1.8s).

## 6. Real-device test checklist (pending physical devices)

Status: **Pending** — no physical smartphones, printer, or external Razorpay test account were available. Run this checklist before any café pilot (full version in `docs/FINAL_IMPLEMENTATION_REPORT.md` §6):

- [ ] Sign in at `/login` as owner, manager and kitchen; confirm `/admin`, `/setup` and `/kitchen` load for the right roles and show the access screen for the wrong ones.
- [ ] Sign out and confirm the browser can no longer load staff data (APIs return 401).
- [ ] Visit `/menu/olive-kitchen` with no `?table=` and confirm the table picker is shown (no silent T7 ordering).
- [ ] Open `/admin/orders`, then click a second order notification and confirm the modal switches orders; use browser back/forward.
- [ ] Print the QR sheet from `/admin/tables` → **QR toolkit** → **Print sheet** and verify every table label matches its table number.
- [ ] Scan at least 3 printed QR codes with iOS Camera and Android Camera; confirm each opens `/menu/olive-kitchen?table=<N>` with the correct table badge.
- [ ] Connect a phone to the café Wi-Fi using **Copy SSID** / **Copy password** (served by `/api/wifi`), then disable Wi-Fi in `/admin/settings` and confirm the panel disappears.
- [ ] Run a live multi-person table test (Guest A + Guest B on phones, Kitchen on tablet, Manager on desktop):
  - [ ] Both guests place orders for the same table; verify one shared session and live updates on `/kitchen`.
  - [ ] Manager marks served; verify the guest tracking page shows the served confirmation prompt.
  - [ ] Tap **“Not yet”** on one order; verify it stays Served, one Admin assistance alert appears, and no payment is taken.
  - [ ] Tap **“Yes, I've received it”**; verify that order becomes Received, its sibling order is unchanged, and a second tap does not duplicate anything.
  - [ ] Open the table bill preview and **Request bill**; verify the itemized totals, that nothing is marked paid, and that one bill alert reaches Admin.
  - [ ] Trigger a water/assistance request; verify `/admin#requests` and `NotificationBell` show it.
  - [ ] Manager closes a Received order and (separately) a Served order with no guest response; verify both close and loyalty increments once for the session.
  - [ ] With `rzp_test_` credentials, complete a Razorpay test-mode UPI/card checkout, a dismissed checkout, and a failed checkout on `/bill/[orderId]`.
- [ ] Toggle Airplane Mode / drop Wi-Fi mid-cart and mid-tracking; confirm the cart persists and tracking recovers.

## 7. Not verified in this sprint

- No interactive browser click-through of the new login, table picker, Wi-Fi panel, served confirmation prompt, bill preview or order-notification sync. Those changes were verified by typecheck, the API suite and the production build only.
- No physical device, printer, Razorpay sandbox or Supabase runtime testing.
- No load, security-scanning or penetration testing.
- `npm run lint` cannot run because ESLint is not configured; `npm run typecheck` and `npm run build` are the static checks.
