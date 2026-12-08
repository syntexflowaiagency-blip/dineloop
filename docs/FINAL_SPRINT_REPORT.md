# TableFlow — Final Sprint Report (Historical Sprint 2 Log)

> **Historical notice:** This report records Sprint 2 as of its close before Waiter UI removal and final pilot preparation. For the current verified state (3-interface structure, 27 tests, legacy demo payment UI removed from `/bill`), see `docs/FINAL_IMPLEMENTATION_REPORT.md` and `docs/FINAL_REPOSITORY_VERIFICATION.md`.

Date: 2026-12-02
Scope: Two-day MVP completion sprint on the existing TableFlow Next.js 15 + TypeScript prototype.

## Summary

The existing TableFlow MVP was audited first (`docs/SPRINT_AUDIT.md`, `docs/SPRINT_PLAN.md`, `docs/FEATURE_STATUS.md`) and extended incrementally without rewriting the core architecture, breaking guest ordering, or adding new npm dependencies.

## What was completed

1. **Customer retention (`lib/domain/*`, `app/menu/[restaurantSlug]`, `app/cart`, `app/orders/[orderId]`, `app/feedback/[orderId]`)**
   - Configurable restaurant Wi-Fi panel (SSID, password, copy buttons, instructions, optional `WIFI:`/`http(s)` shortcut) hidden completely when disabled.
   - Simple visit-based loyalty: configurable threshold and reward description, optional anonymous `guestToken` (`lib/guest.ts`) with optional `IDENTIFY_LOYALTY`, one-visit-per-closed-session progression, staff redemption via `REDEEM_LOYALTY_REWARD`, and duplicate-redemption guard.
   - Today's special, featured dish, manual recommendations, and non-blocking cart add-on suggestions validated against existing menu item IDs.
   - Feedback completion UX with optional restaurant-configured review link (shown for ratings ≥ 4 with neutral wording, `http(s)`-only).
   - Explicit "Order more" flow reusing the open table session.

2. **Owner convenience & QR toolkit (`app/admin/*`, `app/api/tables/qr/route.ts`)**
   - Grouped settings cards in `/admin/settings` with server-side clamping and `safeLink` sanitization in `lib/domain/settings.ts`.
   - Bulk menu availability (`SET_MENU_AVAILABILITY`), "Pause all / Resume all", and item duplication (`DUPLICATE_MENU_ITEM`) in `/admin/menu`.
   - Item-name search and delayed/paying badges in `/admin/orders`; loyalty reward availability column in `/admin/customers`.
   - Bulk QR toolkit dialog in `/admin/tables` powered by `/api/tables/qr` (all table URLs + PNG data URLs, print sheet, CSV link export, copyable destination URLs, and test-scan guidance).

3. **Notifications & automations (`lib/domain/operations.ts`, `components/admin/notification-bell.tsx`)**
   - Event-driven `notifications` ledger covering 10 event types with role recipients, priorities, per-role `readBy`, and stable deduplication keys.
   - Shared `NotificationBell` wired into the admin shell, `/kitchen`, and `/service`.
   - `applyAutomations` flags delayed orders without altering order status, and escalates unanswered assistance requests (`escalatedAt`) highlighted on `/service`.

4. **Sandbox payment integration (`lib/payments/*`, `app/api/payments/*`, `app/api/sessions/[id]/bill/route.ts`, `app/bill/[orderId]/page.tsx`)**
   - `PaymentGateway` abstraction with `razorpay_sandbox` (env-gated to `rzp_test_` keys) and `local_simulator` (HMAC-SHA256 signed events).
   - Server-calculated session bill (`/api/sessions/[id]/bill`), server-priced intent creation (`/api/payments/intent`), signature-verified webhook (`/api/payments/webhook`), and checkout verification (`/api/payments/verify`).
   - `CREATE_PAYMENT_INTENT` and `APPLY_PAYMENT_EVENT` are blocked on `/api/mutations` (`403 FORBIDDEN_DEMO_ACTION`), ensuring browser requests cannot mark an order paid directly.
   - Supports success, failure, pending, retry, duplicate-event idempotency, and server-side amount validation while keeping `upi_demo` under a collapsed regression section.

## Verification status

- `npm run typecheck`: **Pass**
- `npm run build`: **Pass** (production Next.js 15 build)
- `npm test`: **25/25 passing** (17 baseline MVP tests + 8 new sprint/concurrency tests) — see `docs/TEST_RESULTS.md`.
- **Not production-ready:** Real Razorpay test keys, Supabase runtime/concurrency locking, and physical multi-device QR testing were not available in this environment. See `docs/KNOWN_LIMITATIONS.md`.
