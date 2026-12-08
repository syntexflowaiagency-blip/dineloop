# TableFlow — MVP Completion Sprint: Source Audit

> **Historical baseline.** This document records the codebase as inspected before sprint work started. For the final implemented/tested status see `docs/FEATURE_STATUS.md`, `docs/FINAL_SPRINT_REPORT.md` and `docs/TEST_RESULTS.md`.

Date: 2026-12-01
Scope: full existing tree (`app`, `components`, `data`, `lib`, `public`, `supabase`, `tests`, `docs`, root config).
Method: direct file read of every source file listed below, plus baseline `npm run typecheck` and `npm test`.

## 0. Baseline health (before any change)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` (17 API tests, temporary dev server on port 3100) | 17/17 pass |
| `npm run build` | Previously reported passing in `docs/IMPLEMENTATION_PLAN.md`; re-run at sprint close |

The existing MVP is healthy. **No rewrite is warranted.** All work below is additive/incremental on the current architecture.

## 1. Files inspected

### Domain and rules
- `lib/domain/types.ts` — all entity types and enums.
- `lib/domain/reducer.ts` — 22 mutation cases, pure reducer with `structuredClone`, `nextVersion`.
- `lib/domain/rules.ts` — roles/permissions, order state machine, cart pricing, totals, table status derivation.
- `lib/domain/eta.ts` — deterministic prep estimate + ETA progress (used by tracking).
- `lib/domain/seed.ts` — 1 restaurant, 16 tables, 12 menu items, 3 customization groups, 4 sessions, 4 orders, 1 payment, 2 feedback, 1 assistance request, 3 customers, 4 staff.

### Data and API
- `lib/data/adapter.ts`, `lib/data/local-adapter.ts`, `lib/data/supabase-adapter.ts`, `lib/data/index.ts`.
- `app/api/state/route.ts`, `app/api/mutations/route.ts`, `app/api/tables/[id]/qr/route.ts`.
- `lib/server/respond.ts` — typed `DomainError` → HTTP status mapping.
- `supabase/migrations/0001_initial.sql` — relational target schema + RLS baseline; **not applied** (no project configured).
- `.env.example` — Supabase vars only; no payment provider vars.

### Customer surfaces
- `app/menu/[restaurantSlug]/page.tsx` — search, category filter, featured row, item modal, assistance entry, table badge, sticky mobile cart bar.
- `app/cart/page.tsx` — quantity cap UI, edit options, subtotal/tax/service/total preview, place order.
- `components/customer/item-modal.tsx`, `components/customer/assistance-panel.tsx`.
- `app/orders/[orderId]/page.tsx` — 5-step timeline, live ETA, delay copy, payment badge, itemised bill, bill/feedback/menu links, assistance.
- `app/bill/[orderId]/page.tsx` — itemised bill, tip presets/custom, **simulated** UPI success/failure buttons, payment record.
- `app/feedback/[orderId]/page.tsx` — 1–5 stars, optional note, thank-you state, duplicate guard, "loyalty preview" note.
- `components/providers/snapshot-provider.tsx` — snapshot fetch, 1.8s local polling or Supabase Realtime, demo role cookies, mutations.
- `components/providers/cart-provider.tsx` — localStorage cart with server-mirrored 10-portion cap.

### Staff surfaces
- `app/admin/page.tsx`, `app/admin/orders/page.tsx`, `app/admin/menu/page.tsx`, `app/admin/tables/page.tsx`, `app/admin/settings/page.tsx`, `app/admin/customers/page.tsx`, `app/admin/feedback/page.tsx`, `app/admin/staff/page.tsx`, `app/admin/analytics/page.tsx`.
- `app/kitchen/page.tsx` — dark KDS, filters, start/mark-ready, new-order beep.
- `app/service/page.tsx` — ready queue, assistance acknowledge/resolve, active tables, ready-order beep.
- `components/layout/admin-shell.tsx`, `demo-banner.tsx`, `theme-toggle.tsx`; `components/shared/ui-bits.tsx`; `components/ui/*` primitives.

### Setup, data, tests
- `app/setup/page.tsx` — 4-step wizard (details, logo, CSV menu, go live), export, QR preview.
- `lib/setup/csv.ts`, `lib/setup/colors.ts` (fixed palette).
- `data/demo-store.json` — live local adapter state.
- `tests/api.test.mjs` — 17 end-to-end API tests.
- `docs/*` — architecture, data model, routes, workflow, implementation plan, acceptance report, update notes.

## 2. What already exists and works

| Area | Evidence |
|---|---|
| Guest ordering without account/phone | `PLACE_ORDER` requires only table number + lines; tests cover pricing. |
| Server-side money | `priceCartLine` + `calculateTotals` (integer paise, tax/service); tests assert 44100 paise for 2×penne+cheese. |
| Per-dish quantity cap | `assertQuantityLimit` + cart clamping; tests cover direct and split lines. |
| Order lifecycle | `New → Preparing → Ready → Served → Closed`, cancel separate, role matrix enforced; tests cover forbidden/skip transitions. |
| Payment/order status separation | `Order.paymentStatus` distinct from `Order.status`; separate `Payment[]`; failed payment does not set Paid. |
| Table sessions | Open session found/reused in `PLACE_ORDER`; `CLOSE_SESSION` blocks active orders; `deriveTableStatus`. |
| Customizations | Required/single/multiple groups with min/max and price modifiers, validated server-side. |
| QR generation | `GET /api/tables/[id]/qr` renders PNG from `/menu/{slug}?table=N`; `?download=1` attachment; tests assert PNG. |
| Order tracking | Dedicated page with timeline, ETA, delay banner, payment badge, item details. |
| Manual delay flag | `SET_DELAY` mutation; kitchen and tracking render `order.delayed`. |
| Assistance requests | Create → acknowledge → resolve with notes; service dashboard queue; tests cover lifecycle. |
| Feedback | 1–5 stars, optional note, thank-you state, one per order; admin rating filters. |
| Setup toolkit | Profile, branding (fixed palette), CSV import with validation, table count, export. |
| Mock payment | `RECORD_PAYMENT` creates a payment row; success/failure; duplicate success rejected; amount recomputed with tip server-side. |
| Demo reset | `RESET` restores seed; multiple tests verify. |
| Local demo persistence | Serialized JSON file adapter with polling; Supabase JSONB adapter with Realtime when env set. |
| Responsive UI / design system | Mobile sticky cart bar, horizontal nav, shared Tailwind tokens, dark kitchen theme. |

## 3. What exists but is incomplete

| Area | Current state | Gap |
|---|---|---|
| Loyalty | `settings.loyaltyEnabled`, `CustomerRecord.visits/loyaltyPoints`, admin edit form, feedback page "Loyalty preview" note | No configurable threshold/reward, no visit events, no progression, no redemption records, no duplicate prevention, guest cannot identify optionally. |
| Wi-Fi | None | No fields, no settings UI, no customer panel. |
| Specials/recommendations | `MenuItem.featured` + "Featured today" cards + "Popular" badge | No today's special, no manual recommendations, no add-on suggestions, no config. |
| Notifications | Kitchen/service beeps, "Request sent" banner, tracking page | No central event log, unread count, priority, role recipients, navigation, sound preference storage. |
| Delay detection | Manual `SET_DELAY` only | No elapsed-time vs ETA grace period rule, no staff notification, no automatic clear. |
| Assistance escalation | Statuses exist | No response threshold, no overdue highlight, no timeline fields beyond ack/resolve. |
| Payment | `upi_demo` simulation only | No gateway abstraction, no pending/retry/idempotency/webhook/signature/receipt/session bill/concurrency guard. |
| QR toolkit | Single-table PNG + download | No bulk generation, combined print sheet, table labels, test-scan destination. |
| Menu management | Per-item availability toggle, edit, delete, CSV import | No bulk availability, no duplicate item, no operational pause. |
| Order search | Order number + table label | No customer/notes/status/payment/date search; no improved empty states. |
| Settings | One flat card | Needs organization into billing / customer experience / operations / payments sections. |
| Feedback UX | Rating + note + thanks | No configured review link, no "not incentivize only positive" copy, no event. |
| Order more | Back-to-menu link clears cart, session reuse works | No explicit "add to this table" CTA or session-aware confirmation. |

## 4. What is missing entirely

- Central `Notification` domain entity and `NotificationEvent` definitions with role routing.
- Notification centre UI (unread badge, list, mark read, deep links, sound preference, priority).
- Wi-Fi configuration entity/fields and customer Wi-Fi panel.
- Loyalty settings (`eligibleVisits`, `rewardDescription`), loyalty activity ledger, redemption records, validation + duplicate guard.
- Specials/recommendation configuration and customer display surfaces.
- Payment gateway abstraction, sandbox provider, signed webhook handler, receipt, reconciliation states.
- Session-level bill calculation API and payment intents.
- Bulk QR sheet / QR toolkit.
- Delay automation and assistance escalation automation.
- Automated tests for all of the above; multi-person and real-device test records.

## 5. Constraints that must be preserved

- Single Next.js App Router app; one shared snapshot domain; server-side reducer for all writes.
- Integer paise money; totals computed from `Restaurant.settings` and menu tax overrides on the server.
- `Order.status` and `Payment.status` remain independent dimensions.
- Tenant boundary: every owned entity carries `restaurantId`; mutations resolve tenant from adapter, never client input. (Current demo uses a single fixed restaurant; production RLS is unverified.)
- Guest ordering stays account-free; any loyalty identification must be optional.
- No secrets in client code; no real payments; sandbox only; no browser-trust for payment success.
- Existing 17 tests and seeded workflows must keep passing.

## 6. Risk notes for the sprint

- The local adapter serializes writes via a promise queue; the Supabase adapter does **not** (read → reduce → upsert). Multi-device concurrent writes need a documented limitation or a guarded mutation for payment intents.
- `data/demo-store.json` is mutated by tests; the final test resets it, but manual runs should reset after testing.
- No Supabase credentials, real gateway credentials, or physical devices are available in this environment. Sandbox simulation and device checklists must be documented honestly rather than claimed as verified production/real-device testing.
- Payment provider choice: Razorpay is the selected sandbox provider because it supports INR/UPI, documented order creation + webhook signature verification, and test-mode key prefixes (`rzp_test_`). Integration will be sandbox-only and env-gated, with a local signed simulator for automated tests when no credentials exist.

## 7. Audit conclusion

The MVP foundation is sound. The sprint will extend the existing domain types/reducer/API/UI rather than replace them. Priority order: domain + tests first, then owner/customer UX, then notifications/automations, then QR toolkit, then sandbox payment flow, then regression and honest reporting.
