# TableFlow — Product & Technical Audit

**Audit Date:** 2026-12-02  
**Codebase Version:** `tableflow@0.1.0` (Next.js 15.5.29, React 19.1.0, TypeScript 5.9.2)  
**Audit Method:** Direct source inspection of all routes, components, domain modules, data adapters, API handlers, Supabase SQL migration, and automated test suite (`tests/api.test.mjs`), plus baseline execution of `npm run typecheck`, `npm run build`, and `npm test`.  
**Git Status Note:** This workspace is not initialized as a Git repository (`git status` returned `fatal: not a git repository`).

---

## 1. Baseline Verification Results

| Check | Result | Scope & Notes |
|---|---|---|
| `npm run typecheck` | **Pass** (0 errors) | Full TypeScript codebase (`tsc --noEmit`). |
| `npm run build` | **Pass** (29 routes compiled) | Production Next.js build + lint/type checks (`LocalDemoAdapter` active). |
| `npm test` | **26/26 Pass** (29.4s) | `node --test tests/*.test.mjs` against a local `next dev` server on port 3100. |
| Supabase runtime | **Not configured / Not tested** | `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are unset. |
| Razorpay live sandbox API | **Not configured / Not tested** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are unset. |
| Physical multi-device test | **Not executed** | No physical phones, printers, or restaurant Wi-Fi tested in this environment. |

---

## 2. Architecture Overview

TableFlow uses a clean, single-application domain-driven architecture:
- **Domain layer (`lib/domain/`):** Pure TypeScript types (`types.ts`), workflow/pricing/permission rules (`rules.ts`), deterministic ETA calculator (`eta.ts`), settings sanitizer (`settings.ts`), notification/loyalty/automation helpers (`operations.ts`), seed factory (`seed.ts`), and pure state reducer (`reducer.ts`).
- **Data layer (`lib/data/`):** `DataAdapter` interface implemented by `LocalDemoAdapter` (`data/demo-store.json` with an in-process promise queue) and `SupabaseAdapter` (`app_states` JSONB table).
- **API surface (`app/api/`):**
  - `GET /api/state` — returns normalized snapshot with time-based automations applied (`liveSnapshot`).
  - `POST /api/mutations` — centralized typed domain mutation endpoint (`CREATE_PAYMENT_INTENT`, `APPLY_PAYMENT_EVENT`, `CANCEL_PAYMENT_INTENT` blocked with `403 FORBIDDEN_DEMO_ACTION`).
  - `GET /api/tables/[id]/qr` & `GET /api/tables/qr` — server-side QR PNG and bulk data URL generation.
  - `GET /api/sessions/[id]/bill` — authoritative server-calculated session bill.
  - `POST /api/payments/{intent,verify,webhook,cancel,simulate}` — server-priced sandbox payment lifecycle.

---

## 3. Product & Technical Weaknesses Identified

### 3.1 Interface & Operational Friction (Waiter Interface Still Active)
1. **Separate Waiter UI (`/service`) fragments operations:**
   - The landing page (`app/page.tsx`) presents four roles (`Customer`, `Admin`, `Kitchen`, `Waiter`), and `/setup` Step 4 links to `/service`.
   - **Critical relocation gap:** `app/service/page.tsx` is currently the **only** screen where staff can view, acknowledge, and resolve guest assistance requests (`snapshot.assistance`) and quickly mark `ready` orders as `served` from a queue view. Removing `/service` without relocating these into Admin would break assistance handling and slow down ready-order service.
   - `notificationHref()` in `lib/domain/operations.ts` routes all `requestId` / `tableId` notifications to `/service`.

### 3.2 Broken / Incomplete MVP Features Found in Code
1. **Silent Loyalty Bug in Cart (`app/cart/page.tsx`):**
   - `CartContent` calls `const guestToken = useGuestToken();` on line 23, but omits `guestToken` when dispatching `PLACE_ORDER` on line 54.
   - Consequence: Every order placed via the customer UI has `order.guestToken === ''`. Even when an order is closed by a manager, `recordLoyaltyVisit()` cannot attribute the visit to the customer's browser token or linked `CustomerRecord`.
2. **Loyalty Redemption & History Missing in Admin UI (`app/admin/customers/page.tsx`):**
   - The domain reducer implements `REDEEM_LOYALTY_REWARD` with duplicate-redemption guards, and `admin/customers` computes `"N ready"` badges, **but there is no Redeem button and no redemption history table** anywhere in `/admin`.
3. **Read-Only Categories in Admin Menu (`app/admin/menu/page.tsx`):**
   - `UPSERT_CATEGORY` exists in `lib/domain/reducer.ts`, but the `Categories` tab in `/admin/menu` renders static cards with no Create, Edit, or Active/Hidden toggle controls.
   - New items default `imageUrl` to an external `https://placehold.co/...` URL instead of local offline-safe `/menu/*.svg` artwork.
4. **No Non-Destructive Ordering Pause:**
   - `/admin/menu` only offers `"Pause all"` / `"Resume all"` which overwrites `item.available` on every menu item—destroying per-item sold-out states (e.g., `Tiramisu Cup`). There is no restaurant-level `orderingPaused` switch that preserves item availability while clearly informing customers and blocking new orders.
5. **Missing Table Picker / Invalid Table Handling (`app/menu/[restaurantSlug]/page.tsx`, `app/cart/page.tsx`):**
   - `docs/ROUTES.md` specifies showing a table picker when `?table=` is missing, yet `SnapshotProvider` silently defaults `tableNumber` to `7` (`T7`). If an invalid or inactive table number is passed (e.g. `?table=99`), the menu renders it as valid until `PLACE_ORDER` fails with 404, and `requestAssistance()` silently returns without feedback.
6. **Manual Delay Toggle Unwired in Admin UI (`SET_DELAY`):**
   - `SET_DELAY` is implemented and tested in the domain layer, but `/admin/orders` provides no UI control to manually flag or clear an order's delayed status.
7. **Legacy Demo Payment UI Exposed on `/bill/[orderId]`:**
   - `app/bill/[orderId]/page.tsx` still renders a collapsible `"Legacy demo payment (regression)"` section calling `RECORD_PAYMENT` directly from the client. This must be removed/disabled from the pilot-facing customer interface.
8. **Stuck Checkout Edge Cases on `/bill/[orderId]`:**
   - When `settings.payments.provider === 'none'`, `/bill/[orderId]` still defaults `gateway` to `'local_simulator'`, causing `/api/payments/intent` to fail with `409`.
   - If a customer opens Razorpay checkout (creating a `'created'` intent and setting orders to `'pending'`) and closes/refreshes the browser tab before `ondismiss` fires, `isPendingVerification` checks only `status === 'pending'`, leaving the customer unable to cancel or resume the `'created'` intent (`409` on retry).
   - The top payment status badge on `/bill/[orderId]` uses `order.paymentStatus` instead of the session-level outstanding state when multiple orders exist in one session.
9. **Tracking Page Gaps (`app/orders/[orderId]/page.tsx`):**
   - `docs/FEATURE_STATUS.md` notes loyalty progress on the tracking page, but `LoyaltyCard` is not rendered on `/orders/[orderId]`.
   - Assistance submission on `/orders/[orderId]` shows no confirmation banner, and multi-order sessions have no session-order switcher or combined session bill preview.
10. **Silent Error Swallowing & Missing Confirmations in Admin CRUD:**
    - `admin/tables`, `admin/menu`, `admin/customers`, and `admin/staff` ignore `{ ok: false, error }` responses from `mutate()` on delete/save/close-session actions and perform destructive deletes without confirmation prompts.
11. **Broken Print Layout for Bulk QR Sheet (`app/admin/tables/page.tsx`):**
    - Clicking `"Print sheet"` triggers `window.print()` without `@media print` rules, printing the admin sidebar, header, dialog chrome, and underlying page content over the QR cards.
12. **Kitchen Sound Default & Order Notes (`app/kitchen/page.tsx`):**
    - `KitchenPage` initializes `sound` to `false` instead of reading `restaurant.settings.soundAlertsDefault`. Order-level `order.notes` and target ETA/overdue cues are not displayed on kitchen cards.

---

## 4. Technical Reliability & Security Audit

| Area | Current State | Risk Level | Finding |
|---|---|---|---|
| **Money calculations** | Server-side in integer paise (`rules.ts`, `/api/payments/intent`) | Low (Sound) | Client never sends authoritative prices; gateway amounts verified server-side. |
| **Payment state separation** | `Order.status` vs `Order.paymentStatus` + `Payment[]` + `PaymentIntent[]` | Low (Sound) | Verified webhook/verify endpoints are the sole settlement path for gateway payments. |
| **Secrets hygiene** | Server-only `process.env` in `lib/payments/*` & `lib/data/index.ts` | Low (Sound) | No secrets in `NEXT_PUBLIC_*` or browser responses. |
| **Supabase concurrency** | `SupabaseAdapter.apply()` uses read → reduce → unconditional `upsert` | **High** | `app_states.version` exists in schema (`0001_initial.sql`) but is not checked on write; concurrent multi-instance mutations can overwrite each other. |
| **Authentication & authorization** | Cookie `tf_demo_role` + client-supplied `mutation.role` | **Critical (for Prod)** | Anyone can send `{ role: 'owner' }` to `POST /api/mutations`. Acceptable strictly for sandbox demo; blocks pilot/production multi-tenant exposure until real auth is wired. |
| **Tenant isolation** | Fixed `DEMO_RESTAURANT_ID` in adapters; `0001_initial.sql` has anon write policy on `app_states` | **High (for Prod)** | Single-tenant demo works safely; `0001_initial.sql` relational tables are not yet queried by `SupabaseAdapter`, and `app_states` anon policies must be removed before production. |
| **Automation execution** | `applyAutomations` runs during `getSnapshot()` / `liveSnapshot()` | Medium | Relies on active polling or requests; acceptable for single-venue pilot with open Kitchen/Admin screens, not a durable cron job. |
| **Single-tenant slug routing** | `/menu/[restaurantSlug]` loads `snapshot.restaurant` regardless of URL slug | Low (for 1-venue demo) | Needs slug verification / multi-tenant lookup before SaaS onboarding. |

---

## 5. Summary of P0 Fixes Required Before Pilot Demos

1. **Remove Waiter UI (`/service` & Waiter role switcher)** and relocate Assistance Request queue, Ready-order serve controls, and Close Order actions directly into Admin Overview & Operations.
2. **Fix the `guestToken` omission in `/cart`**, add **Admin loyalty redemption + history** in `/admin/customers`, and surface `LoyaltyCard` on `/orders/[orderId]`.
3. **Complete Admin MVP controls:** Category CRUD, restaurant-level `orderingPaused` toggle, manual `SET_DELAY` toggle, payment/intent details in order modal, session bill summary on tables, inline error alerts, and confirmation prompts.
4. **Harden Razorpay sandbox & `/bill/[orderId]`:** Remove legacy `upi_demo` UI from customer bill, handle `provider === 'none'`, handle stale `'created'` intent recovery/cancellation, fix session-level payment badge, and add printable receipt card.
5. **Fix UX & reliability issues:** Table picker when `?table=` is missing/invalid, clean `@media print` QR sheet, kitchen `soundAlertsDefault` + order notes + overdue cues, and `SupabaseAdapter` optimistic version locking.
