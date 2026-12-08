# TableFlow — Final Repository Verification & Pilot Preparation Audit

**Verification Date:** 2026-12-02  
**Codebase Version:** `tableflow@0.1.0` (Next.js 15.5.29, React 19.1.0, TypeScript 5.9.2)  
**Git Status:** Workspace is not a Git repository (`git status` returned `fatal: not a git repository`).  
**Scope:** Independent verification of repository integrity, 3-interface structure, MVP workflows, sandbox payments, security/infrastructure boundaries, documentation consistency, and freshly executed build/test checks prior to external Supabase/Razorpay setup and physical-device pilot testing.

---

## 1. Verified Completed Features

### Repository Integrity & Three-Interface Structure
- **Clean compilation & production build:** `npm run typecheck` passed (`0` errors) and `npm run build` compiled all **28** routes (`16` static/prerendered pages + `12` dynamic/API routes).
- **Live production route probe (`next start` on port `3101`):**
  - Customer routes returned HTTP `200`: `/menu/olive-kitchen?table=7`, `/cart?table=7`, `/orders/order_104?table=7`, `/bill/order_104?table=7`, `/feedback/order_101?table=9`.
  - Kitchen & Setup routes returned HTTP `200`: `/kitchen`, `/setup`.
  - Admin routes returned HTTP `200`: `/admin`, `/admin/orders`, `/admin/tables`, `/admin/menu`, `/admin/customers`, `/admin/feedback`, `/admin/analytics`, `/admin/staff`, `/admin/settings`.
  - Entry route returned HTTP `200`: `/`.
  - Legacy Waiter route `/service` is deleted from `app/` and returned HTTP `404` in both the automated API test suite and the production server probe.
- **Zero broken links or unused source modules:** All internal `<Link href=...>` targets across `app/` and `components/` map to existing routes; `hasServiceHref=false` and `hasLegacyPay=false` confirmed on all 18 probed routes; zero unused `.ts`/`.tsx` files found in `components/` or `lib/`.
- **Relocated service operations in Admin:**
  - `/admin` (`app/admin/page.tsx`) implements **Guest assistance queue** (`#requests`) with `Acknowledge` (`pending → acknowledged`) and `Resolve` (`→ resolved`), waiting timers, `Escalated` highlights, and resolved history, plus **Ready & serving queue** (`Mark served` and `Close order`).
  - `AdminShell` (`components/layout/admin-shell.tsx`) displays a live attention badge (`openRequests + readyOrders`) on **Overview**.
  - `notificationHref()` (`lib/domain/operations.ts`) routes assistance notifications to `/admin#requests`, order/payment notifications to `/admin/orders?order=<id>`, feedback notifications to `/admin/feedback`, and table notifications to `/admin/tables`.
  - Legacy `waiter` domain types/rules (`types.ts`, `rules.ts`, `0001_initial.sql`) remain preserved for schema/regression compatibility while `SnapshotProvider` normalizes any `tf_demo_role=waiter` cookie to `manager`.

### Verified Core MVP Workflows (Code + Automated API Tests)
- **Customer:**
  - QR menu (`/menu/[restaurantSlug]`), category filtering, live search, Featured items, Today's special, Popular add-ons (`SpecialsStrip`), customization modal (`ItemModal`), 10-portion per-dish cap (`assertQuantityLimit` + `CartProvider`), cart (`/cart`) passing `guestToken` and optional order `notes` to `PLACE_ORDER`, live tracking (`/orders/[orderId]`) with 5-step status timeline + `orderEta()` countdown + multi-order session switcher + `LoyaltyCard`, assistance panel (`Call staff`, `Water`, `Cutlery`, `Bill`, `Other`), Wi-Fi copy panel (`WifiPanel`), Order more, Session Bill (`/bill/[orderId]`), and 1–5 star Feedback (`/feedback/[orderId]`) with `http(s)`-only review link for ratings `>= 4`.
- **Kitchen:**
  - Dedicated dark-mode KDS (`/kitchen`) displaying incoming orders, item customizations, item notes, `order.notes`, `Target ≈ X min` ETA, overdue/delayed highlights, `soundAlertsDefault` initialization, and `New → Preparing → Ready` transitions (`start_preparation`, `mark_ready`).
- **Admin:**
  - Menu CRUD (`UPSERT_MENU_ITEM`, `DELETE_MENU_ITEM`, `DUPLICATE_MENU_ITEM`, `SET_MENU_AVAILABILITY`), Category CRUD (`UPSERT_CATEGORY`), Customization Group CRUD (`UPSERT_GROUP`), non-destructive `operations.orderingPaused` toggle (`409` on `PLACE_ORDER`), Table CRUD (`UPSERT_TABLE`, `DELETE_TABLE`, `CLOSE_SESSION`), single PNG & bulk QR toolkit (`/api/tables/[id]/qr`, `/api/tables/qr`, CSV export, `@media print` sheet), Order monitoring (`SET_DELAY`, `Delayed`/`Unpaid` filters, notes/receipt search, linked `Payment`/`PaymentIntent` details), Assistance queue, Loyalty redemption (`REDEEM_LOYALTY_REWARD` + activity ledger), Feedback distribution, Analytics, Staff, and grouped Settings (`sanitizeRestaurantSettings`).

### Verified Sandbox Payment Architecture (Local Simulator & Server Guards)
- Server-calculated session bill (`GET /api/sessions/[id]/bill`) and server-priced intent creation (`POST /api/payments/intent` using `payableSessionOrders()`).
- Direct browser settlement blocked: `CREATE_PAYMENT_INTENT`, `APPLY_PAYMENT_EVENT`, and `CANCEL_PAYMENT_INTENT` return `403 FORBIDDEN_DEMO_ACTION` on `POST /api/mutations`.
- HMAC-SHA256 webhook verification (`POST /api/payments/webhook` via `processPaymentWebhook()`) rejects bad signatures (`401`) and mismatched amounts (`400`), enforces `INR`, and settles idempotently via `processedEventIds`.
- Checkout verification (`POST /api/payments/verify`) checks HMAC signature (`orderId|paymentId`) and rejects missing fields (`400`) or bad signatures (`401`).
- Checkout dismissal (`POST /api/payments/cancel`) releases `'created'` intents back to `'unpaid'`, and blocks cancelling `'pending'` intents (`409`).
- Legacy `upi_demo` UI (`Legacy demo payment (regression)`) is confirmed **absent** from `/bill/[orderId]` (`hasLegacyPay=false` in live HTML probe), while `RECORD_PAYMENT` remains on `/api/mutations` for MVP regression tests.
- Printable confirmation receipt card, `provider === 'none'` counter-bill fallback, abandoned `'created'` intent recovery (`Resume` / `Cancel & restart`), and session-level header badge are present in `app/bill/[orderId]/page.tsx`.

---

## 2. Features Present But Not Fully Verified

| Feature / Area | Current State | Why Not Fully Verified |
|---|---|---|
| **Razorpay Live Sandbox Network Flow** | `razorpaySandboxGateway` (`lib/payments/gateway.ts`), `/api/payments/verify` server re-fetch (`api.razorpay.com/v1/payments/:id`), and `checkout.js` modal handler (`app/bill/[orderId]/page.tsx`) are implemented and refuse non-`rzp_test_` keys (`503 PAYMENT_CONFIG` tested). | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are unset in `.env*`; no real `api.razorpay.com` HTTP calls, modal UI interactions, or Razorpay-signed webhooks have executed. |
| **Supabase Persistence, Realtime & Optimistic Locking** | `SupabaseAdapter` (`lib/data/supabase-adapter.ts`) implements `app_states` JSONB read/insert and `version`-checked updates (3 retries, `409 CONFLICT` on contention); `SnapshotProvider` subscribes to `postgres_changes`. | `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are unset; `supabase/migrations/0001_initial.sql` has not been applied to a Supabase project, and concurrent multi-instance locking has not been runtime-tested. |
| **Client-Side Browser UI Flows** | All 18 UI pages render `200` via SSR/production build and API logic is covered by 27 integration tests. | No Playwright/browser E2E test clicked through React modals, `localStorage` cart persistence, `useGuestToken()`, audio chimes, or `window.print()` CSS layouts. |
| **Physical QR Scanning, Printing & Wi-Fi** | PNG QR generation (`/api/tables/[id]/qr`, `/api/tables/qr`) and `@media print` CSS (`app/globals.css`) exist. | Not tested on physical iOS/Android cameras, physical printers, or live venue Wi-Fi networks. |

---

## 3. Missing Functionality (Expected Before Paying Customers / Scale)

1. **Real Staff Authentication & Server-Derived RBAC (P1):** No login, session cookie/JWT verification, or server-side role enforcement exists yet (`tf_demo_role` is a client cookie).
2. **Relational Supabase Adapter & Updated Migration (P1):** `SupabaseAdapter` currently reads/writes the entire restaurant as one `app_states.data` JSONB blob rather than querying the normalized relational tables in `0001_initial.sql`. Furthermore, `0001_initial.sql` is missing Sprint 2/Update 2 tables and columns:
   - Missing tables: `payment_intents`, `notifications`, `loyalty_activity`.
   - Missing columns: `orders.estimated_minutes`, `orders.guest_token`, `customers.guest_token`, `payments.intent_id`, `payments.session_id`, `payments.receipt_number`, `payments.reconciliation_state`, `payments.gateway_reference`, `assistance_requests.escalated_at`.
3. **Production Media Storage Pipeline (P1):** Logos and custom item images rely on base64 data URLs or external links instead of Supabase Storage / CDN uploads.
4. **Admin Payment Reconciliation / Refund Screen (P1):** `reconciliationState` is stored and displayed per order/bill, but there is no dedicated admin reconciliation queue or refund workflow.
5. **Multi-Tenant Routing & Self-Serve Onboarding (P2/Scale):** `/menu/[restaurantSlug]` loads the single `DEMO_RESTAURANT_ID` snapshot rather than looking up tenants by `slug`.
6. **Background Automation Scheduler (P1/Scale):** `applyAutomations` (order delay detection and assistance escalation) runs only on `/api/state` reads and `/api/mutations` writes (`liveSnapshot`), not via a background cron/worker.
7. **Split Bills / Partial Payments (P2):** Checkout settles all payable orders in an open session together.

---

## 4. Remaining Bugs & Minor Edge Cases Found

1. **Silent Default to Table `T7` When `?table=` Is Omitted (`/menu/[restaurantSlug]`):**
   - `SnapshotProvider` initializes `tableNumber` to `7` (`useState(7)`). In `app/menu/[restaurantSlug]/page.tsx`, `needsTableSelection` is `!table || (!rawTableParam && tablePickerOpen)`. Because table `T7` is active in seed data, visiting `/menu/olive-kitchen` *without* `?table=` silently defaults to `T7` instead of forcing the table picker upfront (though a `"Table T7 · Change"` chip is visible in the header, and invalid/inactive table numbers *do* force the picker).
2. **Order Detail Modal Query Sync on `/admin/orders`:**
   - `app/admin/orders/page.tsx` initializes `detailId` with `useState(params.get('order'))`. Navigating from a notification link `/admin/orders?order=<id>` works when entering the page, but clicking a *second* notification while already on `/admin/orders` does not update `detailId` because there is no `useEffect` syncing `params.get('order')`.
3. **No-op `customerId` Parameter in `REDEEM_LOYALTY_REWARD` / `AdminCustomersPage` for Seeded Demo Customers:**
   - Seeded customers (`cust_a`, `cust_b`, `cust_c`) have `visits` set directly on `CustomerRecord` without corresponding `loyaltyActivity` visit rows. Consequently, `cust_c` (`visits: 6`) shows `"1 ready"` in the Rewards column on `/admin/customers`, but has no `LoyaltyActivity` `visit` row for `REDEEM_LOYALTY_REWARD` until an actual session is closed for that customer.
4. **Legacy Unused Helper Exports & Archive Files:**
   - `lib/setup/colors.ts` still exports `extractPaletteFromPixels`, `themeFromPalette`, and `isValidTheme` (unused since Update 2 standardized on `FIXED_THEME`).
   - Five Phase 0 reference `.zip` archives remain in the workspace root (`cafe-app-main.zip`, `imeals-master.zip`, `maid-cafe-master.zip`, `ordering-management-system-main.zip`, `TastyIgniter-4.x.zip`).
5. **`Razorpay` Logo Data URL Caveat:**
   - `app/api/payments/intent/route.ts` passes `snapshot.restaurant.logoUrl` (which `/setup` stores as a `data:image/png;base64,...` URL) into `checkout.image`. Depending on Razorpay Checkout's CSP/image loader, `data:` URLs may not render in the hosted Razorpay modal; an `https://` URL is safer in production.

---

## 5. Security Blockers (Must Resolve Before Public Pilot)

| Severity | Blocker | Exact Code Location | Risk |
|---|---|---|---|
| **Critical** | **Unauthenticated `POST /api/mutations` trusts client-supplied `role`** | `app/api/mutations/route.ts`, `lib/domain/rules.ts` | Any guest on the internet or restaurant Wi-Fi can send `{ "type": "UPDATE_SETTINGS", "role": "owner", ... }`, `{ "type": "RESET" }`, `{ "type": "UPSERT_MENU_ITEM", "role": "manager", ... }`, or close/cancel any order. |
| **Critical** | **Unauthenticated `GET /api/state` exposes full tenant snapshot** | `app/api/state/route.ts` | Every customer browser receives all `customers` (including optional phone numbers & consent), `staff`, `payments`, `paymentIntents`, `notifications`, and `wifi.password` even if only browsing the menu. |
| **Critical** | **Legacy `RECORD_PAYMENT` reachable on `POST /api/mutations`** | `app/api/mutations/route.ts`, `lib/domain/reducer.ts` (`RECORD_PAYMENT`) | Although removed from `/bill/[orderId]` UI, `RECORD_PAYMENT` is still accepted on `/api/mutations` for `role: 'customer'`, allowing a crafted API call to mark an order `paid` (`upi_demo`) without gateway verification. Must be removed or disabled outside test/dev mode before any pilot. |
| **High** | **Demo `anon` read/write RLS policy in SQL migration** | `supabase/migrations/0001_initial.sql` (lines 305–310) | `create policy "demo anon write snapshot" on public.app_states for all to anon` allows anyone with the public `NEXT_PUBLIC_SUPABASE_ANON_KEY` to overwrite the entire restaurant snapshot directly via Supabase REST API. |
| **Medium** | **Default simulator secret fallback** | `lib/payments/gateway.ts` (`\|\| 'tableflow-local-simulator'`) | Harmless when `provider !== 'local_simulator'`, but `local_simulator` and its fallback secret must be disabled in any live pilot environment. |
| **Low (Clean)** | **Server secret hygiene** | Verified across `app/`, `components/`, `lib/` | `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_SIMULATOR_SECRET`, and `SUPABASE_SERVICE_ROLE_KEY` are never referenced in `NEXT_PUBLIC_*` or client components. |

---

## 6. Supabase Configuration Requirements

1. **Create a Supabase project** and configure `.env.local` (server-side environment):
   - `NEXT_PUBLIC_SUPABASE_URL=<project-url>`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<service-role-key>` *(server-only; never expose to client)*
2. **Apply & harden schema (`supabase/migrations/0001_initial.sql`):**
   - Run `0001_initial.sql` in SQL Editor to create `public.restaurants`, `public.app_states`, and the relational target tables.
   - **Before pilot exposure:** Drop the `demo anon read snapshot` and `demo anon write snapshot` policies on `public.app_states` so only the server (`SUPABASE_SERVICE_ROLE_KEY`) or authenticated staff can access `app_states`.
   - **Before relational migration:** Author `0002_sprint2_and_pilot.sql` to add `payment_intents`, `notifications`, `loyalty_activity`, and missing Sprint 2/Update 2 columns (`estimated_minutes`, `guest_token`, `escalated_at`, payment intent/receipt fields).
3. **Verify runtime & concurrency:**
   - Confirm server log outputs `[tableflow] Supabase adapter connected.`
   - Test concurrent writes across two browser/server calls to verify `SupabaseAdapter` optimistic locking (`app_states.version`) and Realtime `postgres_changes` sync.

---

## 7. Razorpay Configuration Requirements

1. **Enable Test Mode** in the Razorpay Dashboard and generate test keys (`rzp_test_...`).
2. **Set server-only environment variables:**
   - `RAZORPAY_KEY_ID=rzp_test_...` *(enforced by `razorpaySandboxGateway`; live keys are rejected)*
   - `RAZORPAY_KEY_SECRET=<test-secret>`
   - `RAZORPAY_WEBHOOK_SECRET=<webhook-secret>`
   - `NEXT_PUBLIC_DEMO_MODE=false` *(optional for pilot presentation)*
3. **Configure Razorpay Webhook:**
   - Point Razorpay Test Mode webhook URL to `https://<your-domain>/api/payments/webhook` (HTTPS required).
   - Subscribe to `payment.captured`, `order.paid`, and `payment.failed` events using `RAZORPAY_WEBHOOK_SECRET`.
4. **Select Gateway in Admin:**
   - In `/admin/settings` → **Payments**, set **Payment provider** to **Razorpay sandbox** (and save settings).
5. **Verify Live Test Cases:**
   - Complete a test UPI/card payment, a dismissed modal (`ondismiss` → `/api/payments/cancel`), a failed test payment + retry, and an async webhook delivery without browser verification.

---

## 8. Physical-Device Testing Requirements

Before placing QR stands in a real restaurant, execute the checklist in `docs/FINAL_IMPLEMENTATION_REPORT.md` Section 6 covering:
- **Printed QR legibility & camera scan** on both iOS Camera and Android Camera across at least 3 printed tables from `/admin/tables` → **QR toolkit** → **Print sheet**.
- **Two-phone shared session test** (Guest A + Guest B at the same table placing staggered orders, testing Wi-Fi copy, assistance requests, and multi-order session billing).
- **Tablet/Desktop staff sync** (`/kitchen` + `/admin`) verifying order transitions, escalated assistance highlights, `orderingPaused` toggle, loyalty visit increment on `close`, and reward redemption.
- **Connectivity resilience** (Airplane Mode / Wi-Fi drop mid-cart and mid-order-tracking) and **live Razorpay Test Mode** checkout on mobile browsers.

---

## 9. Exact Test Command Results (Freshly Executed 2026-12-02)

| Command | Mode | Exit Code | Result |
|---|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | Sandboxed | `0` | **Pass** — 0 TypeScript errors. |
| `npm run build` (`next build`) | Unsandboxed (`BypassSandbox: true`, Windows sandbox `mkdir` EPERM on `.next`) | `0` | **Pass** — compiled in `3.6s`, `16/16` static pages generated, `28` total routes (`0` errors; `/service` absent). |
| `npm test` (`node --test tests/*.test.mjs`) | Unsandboxed (`BypassSandbox: true`, sandbox blocks loopback port `3100` fetch) | `0` | **Pass — 27 / 27 tests passed, 0 failed, 0 skipped** (`18629.484ms` total against `next dev -p 3100` + `LocalDemoAdapter`). |
| Live production route probe (`next start -p 3101`) | Unsandboxed (`BypassSandbox: true`) | `0` | **Pass** — 17/17 expected routes returned `200`, `/service` returned `404`, `hasServiceHref=false`, `hasLegacyPay=false`. |

---

## 10. Documentation Reconciliation Performed

Updated current-state documentation so all files agree on the **3-interface architecture**, **27 tests**, and **removal of legacy demo payment UI from `/bill/[orderId]`**:
- Updated [README.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/README.md) (removed `/service` and Waiter references, updated to 3 interfaces and 27 tests).
- Updated [docs/FEATURE_STATUS.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/FEATURE_STATUS.md) (updated Waiter removal, ordering pause, order search scope, Supabase optimistic locking, `/bill` legacy UI removal, and 27 tests).
- Updated [docs/ROUTES.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/ROUTES.md), [docs/TEST_RESULTS.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/TEST_RESULTS.md), [docs/KNOWN_LIMITATIONS.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/KNOWN_LIMITATIONS.md), and [docs/FINAL_IMPLEMENTATION_REPORT.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/FINAL_IMPLEMENTATION_REPORT.md).
- Added historical notice to [docs/FINAL_SPRINT_REPORT.md](file:///C:/Users/MOTILAL%20PRASAD/Downloads/table%20server/docs/FINAL_SPRINT_REPORT.md) so Sprint 2 snapshots are clearly distinguished from the current state.

---

## 11. Recommended Next Actions (Priority Order)

1. **[P0 — Security Gate Before Any Public URL]** Implement real staff authentication (Supabase Auth / signed server session) and derive staff `role` + `restaurantId` server-side inside `POST /api/mutations`, disable/remove `RECORD_PAYMENT` from public `POST /api/mutations`, and strip sensitive staff/customer PII from public `GET /api/state` (or scope customer reads to menu/table/session only).
2. **[P0 — Infrastructure Wiring]** Provision Supabase project, apply `0001_initial.sql`, **drop the `anon` policies on `app_states`**, and configure `SUPABASE_SERVICE_ROLE_KEY` in server env; verify optimistic locking and Realtime sync across 2+ browsers.
3. **[P0 — Gateway Verification]** Add Razorpay `rzp_test_` credentials + HTTPS webhook URL, switch provider to `razorpay_sandbox`, and execute real test-mode payment, dismissal, failure, retry, and webhook flows.
4. **[P1 — Physical Pilot Dry Run]** Complete the real-phone QR scan, print sheet, Wi-Fi, and multi-guest session checklist on physical devices before pilot launch.
5. **[P1 — UX & Schema Polish]** Fix the two minor UX edge cases noted in Section 4 (`?table=` explicit picker when omitted vs default `T7`, and `detailId` query sync on `/admin/orders`), remove unused legacy palette exports/zip archives if desired, and add `0002` migration for relational tables before multi-restaurant onboarding.
