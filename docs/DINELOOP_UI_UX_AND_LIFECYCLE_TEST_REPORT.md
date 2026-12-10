# DineLoop — UI/UX Redesign, Interaction Audit & Operational Lifecycle QA Report

**Date:** 2026-12-08
**Repository:** `c:\Users\MOTILAL PRASAD\Downloads\table server`
**Stack:** Next.js `15.5.29`, React `19.1.0`, TypeScript `5.9.2`, Tailwind CSS `3.4.17`, `@radix-ui/*`, Recharts, Node test runner, Playwright (`@playwright/test` + Chrome)

---

## A. Executive Summary

This phase upgraded the user interface, micro-interactions, responsive ergonomics, client state synchronization, lint tooling, concurrency test coverage, and Playwright browser end-to-end verification across the **Customer**, **Kitchen**, and **Admin** interfaces without rebuilding or breaking the existing domain engine, server-side money arithmetic, RBAC authentication, or IDOR boundaries.

User-facing product labels and page metadata were aligned to **DineLoop** while keeping existing internal storage keys (`tf_*`), session cookies (`tf_session`), guest scoping headers (`x-guest-token`), and domain identifiers intact for full compatibility.

### Honest Readiness Summary

| Area | Status | Notes |
| --- | --- | --- |
| Customer QR Ordering, Tracking & Receipt UI | **Verified** | Upgraded skeletons, toasts, modal state reset, cart line editing, and responsive layout (`375px`–`1920px`). |
| Kitchen Display System (`/kitchen`) | **Verified** | Live ticket queue, overdue/delayed emphasis, sound alert toggle, toast & loading states, sign-out control. |
| Admin Dashboard & Subpages (`/admin/*`) | **Verified** | Responsive sticky header & navigation badges, assistance & cash confirmation queues, toast feedback, skeletons. |
| Multi-Table Concurrency & Session Isolation | **Verified (API)** | 16 simultaneous table `PLACE_ORDER` requests + 5 concurrent Kitchen prep updates verified without duplicates or leakage. |
| Browser End-to-End Flow | **Verified (Playwright)** | Customer → Kitchen → Ready/Not Yet → Admin Serve → Customer Receive → Cash → Admin Confirm Cash → Feedback (`2/2` passed). |
| Café / Bakery Multi-Business Mode | **Partial (Config only)** | Business type and fulfilment mode settings persist and normalize cleanly, while `PLACE_ORDER` still requires an active `tableNumber` and no dedicated counter/pickup queue UI exists. |
| External Pilot Infrastructure | **Blocked until env setup** | Supabase runtime (`NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`), live Razorpay keys, and production `SESSION_SECRET` were not exercised against live cloud services in this local run. |

---

## B. Design System & Visual Redesign

### 1. Core Design Tokens & Utilities
- **[`tailwind.config.ts`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/tailwind.config.ts):** Extended shadows (`shadow-card`, `shadow-elevated`) and reduced-motion-safe keyframe animations (`fade-in`, `slide-up-sm`, `scale-pop`, `pulse-soft`).
- **[`app/globals.css`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/globals.css):** Added smooth scroll, `.tabular-nums` alignment for currency/timers/metrics, `.tf-card-interactive`, and refined tactile transitions on `.tf-btn` while preserving the existing `@media (prefers-reduced-motion: reduce)` override.
- **[`app/layout.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/layout.tsx):** Updated metadata to DineLoop and mounted [`ToastProvider`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/providers/toast-provider.tsx) globally.
- **[`components/providers/toast-provider.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/providers/toast-provider.tsx):** Accessible `aria-live="polite"` toast stack with success, error, and informational states positioned cleanly above mobile bottom bars.
- **[`components/shared/ui-bits.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/shared/ui-bits.tsx):** Added `tabular-nums` on `Money`, plus `Skeleton` and `PageSkeleton` components replacing bare `"Loading…"` strings across Customer and Admin routes.
- **[`components/ui/button.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/ui/button.tsx) & [`components/ui/dialog.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/ui/dialog.tsx):** Added tactile `active:scale-[0.98]` press feedback and crisp `animate-fade-in` / `animate-scale-pop` dialog transitions.

### 2. Interface Upgrades
- **Entry & Auth ([`app/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/page.tsx), [`app/login/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/login/page.tsx), [`components/layout/demo-banner.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/layout/demo-banner.tsx)):** Added DineLoop SaaS branding, hover elevation on role cards, and toast notifications on demo resets.
- **Customer Flow ([`app/menu/[restaurantSlug]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/menu/%5BrestaurantSlug%5D/page.tsx), [`app/cart/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/cart/page.tsx), [`app/orders/[orderId]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/orders/%5BorderId%5D/page.tsx), [`app/bill/[orderId]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/bill/%5BorderId%5D/page.tsx), [`app/feedback/[orderId]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/feedback/%5BorderId%5D/page.tsx)):**
  - Menu search clear (`×`) button, toast confirmation on dish additions & assistance requests, `PageSkeleton` loading states, animated slide-up `ReadyNotification` & `ServedNotification`, and descriptive star rating feedback (`Needs improvement` through `Outstanding`).
- **Kitchen Display ([`app/kitchen/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/kitchen/page.tsx)):**
  - Status-colored ticket top accent bars, live `New` / `Preparing` / `Ready` / `Overdue` header metrics, overdue badges when `elapsedMinutes(createdAt) > estimatedMinutes`, highlighted item & order notes, loading spinners on action buttons, toast feedback, and Sign out link.
- **Admin Dashboard ([`components/layout/admin-shell.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/layout/admin-shell.tsx), `app/admin/**/page.tsx`):**
  - Sticky translucent header optimized for `375px` mobile viewports, live attention & active-order badges in navigation, `PageSkeleton` across all sub-views (`Overview`, `Orders`, `Tables`, `Menu`, `Customers`, `Feedback`, `Analytics`, `Staff`, `Settings`), and toast confirmations for mutations.

---

## C. Functional & Interaction Bugs Identified and Fixed

1. **Broken Cart Line Edit When Changing Customizations or Notes ([`components/providers/cart-provider.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/providers/cart-provider.tsx), [`app/cart/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/cart/page.tsx))**
   - **Root cause:** `CartLine.key` embeds selected option IDs and item notes. `replaceLine(line)` previously matched `entry.key === line.key`, so editing an item's options or notes produced a different `line.key` and silently dropped the edit.
   - **Fix:** Updated `replaceLine(line, previousKey)` to match `previousKey`, preserve per-item `MAX_QUANTITY_PER_ITEM` limits, and merge quantities if an identical target key already exists.
2. **Stale Modal Selections Across Dish Transitions ([`components/customer/item-modal.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/customer/item-modal.tsx))**
   - **Root cause:** Resetting modal state only fired when `initialLine` was present or via `onOpenChange`, leaving stale selections when switching items or closing via parent state, and missing an upfront required-group prompt.
   - **Fix:** Reset `selected`, `quantity`, `notes`, and `error` whenever `!open || !item` or when switching items without `initialLine`; added live required-choice counter and `useMemo` for `draft`.
3. **Table Query Synchronization on Navigation ([`components/providers/snapshot-provider.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/components/providers/snapshot-provider.tsx))**
   - **Root cause:** Navigating across pages with `?table=N` updated `window.location.search` without syncing React `tableNumber` state unless explicitly set by the page.
   - **Fix:** Synced `tableNumber` and `tf_table` cookie from URL `?table=` on route navigation before calling `refresh()`.
4. **Bill Custom Tip `NaN` Guard & Cash Double-Pay Guard ([`app/bill/[orderId]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/bill/%5BorderId%5D/page.tsx))**
   - **Root cause:** Malformed custom tip strings produced `NaN` in `Math.max(0, Math.round(Number(customTip) * 100))`, and `"Pay cash at reception"` remained visible even while an online payment was `pending` verification.
   - **Fix:** Added `Number.isFinite` + `100_000` paise cap on `customTip`, and hid `"Pay cash at reception"` while `isPendingVerification` is true.
5. **Feedback Double-Submission Guard ([`app/feedback/[orderId]/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/feedback/%5BorderId%5D/page.tsx))**
   - **Root cause:** Submit button had no loading/busy lock, allowing duplicate clicks before server response.
   - **Fix:** Added `busy` state lock, explicit client-side `1–5` star validation, and toast feedback.
6. **ESLint v9 Setup & Source Lint Fixes ([`eslint.config.mjs`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/eslint.config.mjs), [`lib/domain/reducer.ts`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/lib/domain/reducer.ts), [`app/admin/settings/page.tsx`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/app/admin/settings/page.tsx))**
   - **Root cause:** `npm run lint` failed without an ESLint config; migrating to ESLint 9 flat config surfaced 3 `prefer-const` errors in `reducer.ts`, 1 `react/no-unescaped-entities` error in `admin/settings/page.tsx`, and unused `Input` import in `item-modal.tsx`.
   - **Fix:** Fixed all source lint errors, added `eslint.config.mjs`, updated `"lint": "eslint ."` in `package.json`, and scoped out React-19-Compiler-only `set-state-in-effect` and `refs` rules that conflict with Next 15 localStorage/effect patterns.

---

## D. Operational Lifecycle & Concurrency Verification

All core operational scenarios were tested in [`tests/api.test.mjs`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/tests/api.test.mjs) (`48/48` passing) against a live Next.js server with `TF_DEMO_AUTH=off`:

1. **Single-Table End-to-End Ordering:** Guest places customized order → server calculates subtotal, tax, service charge, and total in integer paise → Kitchen `start_preparation` → `mark_ready` → Admin `mark_served` → Guest `CONFIRM_ORDER_RECEIVED` → Staff `close`.
2. **Simultaneous Multi-Table Concurrency (16 Tables):** New concurrency test in [`tests/api.test.mjs`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/tests/api.test.mjs) executed **16 simultaneous `PLACE_ORDER` requests** via `Promise.all` (tables `1–16` with distinct guest tokens):
   - **Measured completion time:** `332 ms` for all 16 concurrent `PLACE_ORDER` calls.
   - Verified 16 unique order IDs, 16 unique sequential `orderNumber`s, 16 independent open table sessions, zero cross-table snapshot leakage (`?table=5` never exposes table `6`), and simultaneous Kitchen transitions across 5 concurrent tables without lost updates.
3. **Multiple Orders in Same Table Session:** New session-aggregation test placed two orders on Table `6`, verified `/api/sessions/[id]/bill` summed both unpaid orders (`order1.totalPaise + order2.totalPaise`), settled both with one payment intent, and confirmed loyalty awarded **1 visit stamp** for the session upon closing both orders.
4. **"Not Yet" Customer Alert & Recovery:** Guest tapping `"Not yet"` keeps order in `ready` / `served`, deduplicates staff alerts, and permits subsequent `"Yes"` confirmation without blocking settlement.
5. **Cash at Reception Workflow:** `REQUEST_CASH_PAYMENT` leaves orders in `cash_pending`; Admin `CONFIRM_CASH_PAYMENT` transitions orders to `paid`, emits notification, and awards qualifying loyalty visit stamp.
6. **Payment Failure, Retry, Dismissal & Webhooks:** Failed simulator/checkout leaves order `unpaid`/`failed`, allows clean retry, verifies server-side HMAC webhook & Razorpay signature validation, and rejects direct `RECORD_PAYMENT` via `/api/mutations` (`403 PAYMENT_VERIFICATION_REQUIRED`).
7. **Loyalty Program Rules:** Digital stamp card (`eligibleVisits` threshold), single-use `LF-XXXXXX` reward codes, expiry enforcement (`expired`), and `Admin -> Customers` redemption all verified. Note: redeeming a loyalty reward marks the reward `redeemed` and creates a `LoyaltyActivity` ledger record; it does **not** automatically inject a complimentary dish order into the Kitchen queue.
8. **Café / Bakery Templates (Partial):** Business type (`restaurant` | `cafe` | `bakery`) and `fulfilmentModes` (`table` | `counter` | `pickup`) normalize and persist in Admin Settings. However, `PLACE_ORDER` still validates an active `tableNumber` and there is no standalone counter/pickup order queue yet.

---

## E. Playwright Browser E2E & Responsive Verification

Test file: [`tests/e2e/dineloop.spec.mjs`](file:///c:/Users/MOTILAL%20PRASAD/Downloads/table%20server/tests/e2e/dineloop.spec.mjs) (`playwright.config.mjs`, headless Chrome channel):

1. **Multi-Viewport Layout Check (`0` Horizontal Overflow):**
   - Verified `document.documentElement.scrollWidth <= window.innerWidth` across `375×812`, `430×932`, `768×1024`, `1366×768`, and `1920×1080` on `/`, `/menu/olive-kitchen?table=7`, `/cart?table=7`, and `/login`, plus `375×812` and `768×1024` on `/admin`.
2. **Multi-Role Live Browser Lifecycle (3 Isolated Browser Contexts):**
   - **Customer (`390×844`):** Opens `/menu/olive-kitchen?table=4` → searches & clears search → customizes Margherita Pizza (`qty = 2`) → verifies add-to-cart toast → edits customization note on `/cart` (`"Extra crispy crust"`) verifying the `replaceLine` fix → places order with order note → lands on `/orders/[id]?table=4&placed=1`.
   - **Kitchen (`1366×768`):** Signs in at `/login` → views ticket `#105` on `/kitchen` with customized & order notes → clicks `"Start preparation"` → clicks `"Mark ready"`.
   - **Customer + Admin (`1366×768`):** Customer sees `ReadyNotification` and clicks `"Not yet"` → Admin logs in, verifies responsive overview, clicks `"Mark served"` → Customer confirms `"Yes, I've received it"` → navigates to `/bill/[id]?table=4` → clicks `"Pay cash at reception"` → Admin confirms `"Confirm cash received"` → Customer receives `Payment confirmed` receipt & submits 5-star review → Admin verifies review on `/admin/feedback`.

---

## F. Final Verification Command Results

All commands below were executed cleanly after the final code edit:

| Check | Command | Outcome | Scope / Observations |
| --- | --- | --- | --- |
| TypeScript check | `npm run typecheck` | **Pass (exit 0)** | `tsc --noEmit` — 0 errors across the entire project. |
| ESLint check | `npm run lint` | **Pass (exit 0)** | `eslint .` — 0 errors, 15 pre-existing warnings (`no-img-element`, unused vars). React 19 compiler rules disabled in `eslint.config.mjs` for Next 15 compatibility. |
| API & Concurrency Tests | `npm test` | **Pass (`48/48`)** | `node --test tests/*.test.mjs` with `TF_DEMO_AUTH=off` in `29958.8 ms`; includes 16-table parallel order stress test (`332 ms`). |
| Browser E2E & Viewports | `npm run test:e2e` | **Pass (`2/2`)** | `playwright test` (`2.1 min`) against live Next dev server on port `3105` using headless Chrome. |
| Production Build | `npm run build` | **Pass (exit 0)** | `next build` compiled in `26.4s`; generated 17/17 static pages and all dynamic API/app routes. |

---

## G. Remaining Issues & Pilot Blockers

1. **External Infrastructure Not Exercised Locally:** Supabase (`supabase/migrations/0001`–`0004`) and live Razorpay credentials were not connected in this local test run; runtime persistence used `LocalDemoAdapter` (`data/demo-store.json`).
2. **Production Secrets Required:** Deployment must supply `SESSION_SECRET` (non-empty server secret), staff account password overrides (`TF_SEED_*`), Razorpay keys/webhook secret, and set `TF_DEMO_AUTH=off`.
3. **Café / Bakery Fulfilment Scope:** Counter/pickup ordering without a `tableNumber` is not yet supported in `PLACE_ORDER` or Customer checkout UI.
4. **Loyalty Complimentary Item Kitchen Dispatch:** Staff redeem `LF-XXXXXX` codes in `Admin -> Customers`; automatic Kitchen ticket creation for complimentary items does not exist if desired by a pilot venue.
5. **Pre-existing ESLint Warnings:** 15 non-blocking warnings remain (mostly `<img>` tags vs `next/image` and pre-existing unused symbols in `lib/` and `app/admin/`).

---

## H. Recommended Next Steps Before Pilot Launch

1. Apply Supabase migrations `0001` through `0004` on the target staging Postgres instance and execute `npm test` / smoke flows against `SupabaseAdapter`.
2. Configure production environment variables (`SESSION_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, Razorpay live/test merchant credentials, `RAZORPAY_WEBHOOK_SECRET`) and verify webhook delivery from Razorpay dashboard.
3. Add `data/`, `test-results/`, and `playwright-report/` review/cleanup before tagging the pilot release commit.
4. Decide whether pilot venues need table-less `counter`/`pickup` checkout in Customer Cart before launching cafés/bakeries.
