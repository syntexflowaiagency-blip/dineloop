# DineLoop — Implementation Checklist

**Date:** 2026-12-09
**Companion document:** `docs/DINELOOP_REPOSITORY_ANALYSIS.md`
**Target codebase:** DineLoop / `tableflow` (Next.js 15.5, React 19.1, Tailwind 3.4, Supabase or local JSON adapter)

## How to use this checklist

- Each task is independently shippable and must land behind an existing DineLoop abstraction.
- **Constraint:** preserve the existing domain model, APIs, permissions, auth, order workflow and migrations. No task may replace `lib/domain/*` with a reference app's model.
- **No reference code is copied in this phase.** "Recommended reference repo" means "read this for the pattern", not "paste this file".
- Every task has an acceptance test that can be run or observed. A task is only **Done** when:
  1. `npm run typecheck` passes,
  2. `npm run build` passes,
  3. `npm test` passes (existing suite in `tests/api.test.mjs` stays green),
  4. the task's own acceptance test below passes.
- Test convention: add cases to `tests/api.test.mjs` (or a new `tests/<area>.test.mjs`) using `node --test`, matching the existing style. E2E cases go in Playwright (`npm run test:e2e`).
- Licenses: MIT/ISC/Apache-2.0 references may inform patterns with attribution in a new `THIRD_PARTY_NOTICES.md`. **No-license repos** (`restaurant-management-system`, `maid-cafe`, `cafe-app`) and **GPL-3.0** (`VoucherVault`) must not contribute code.
- Status vocabulary used for DineLoop's current state: **Works / Partial / Broken / Missing / Improve / Build internally**.

---

## Phase 0 — Baseline and compliance (must be first)

| Field | Detail |
|---|---|
| Why | Every later task needs a trustworthy build/test signal and a license trail. |
| Current state | `npm run lint` works via `eslint.config.mjs` and reports **0 errors, 16 warnings**. Typecheck and tests exist. No `THIRD_PARTY_NOTICES.md`. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-001 | Ratify the lint gate: keep 0 errors, burn down or explicitly baseline the 16 existing warnings, and record the ceiling so new warnings fail review. | `eslint.config.mjs`, `package.json` (`"lint": "eslint ."`), warnings in `lib/domain/operations.ts`, `lib/domain/rules.ts`, `lib/server/scope.ts`, `postcss.config.mjs`, `tests/api.test.mjs` | None (internal) | `npm run lint` exits 0 with 0 errors; warnings are either fixed or listed in a dated baseline with a fixed ceiling. | None | `npm run lint` exits 0; a deliberately added unused variable is reported and rejected by the documented review rule. |
| DL-002 | Create `THIRD_PARTY_NOTICES.md` recording every reference repo reviewed, its license, and whether code was adapted (currently: none). | repo root; `docs/LICENSE_AUDIT.md` | None | File exists, lists all 15 unique repos, flags the 3 unlicensed and 1 GPL repo as *no code reuse*. | DL-001 optional | File review: every repo from the analysis inventory appears with a license and a reuse decision. |
| DL-003 | Capture the baseline: run and record `typecheck`, `build`, `test` results in a dated log. | `docs/TEST_RESULTS.md` (append, do not overwrite) | None | A dated baseline entry shows pass/fail per script before any feature work. | None | Log entry exists and matches a locally re-run `npm test` count. |
| DL-004 | Audit for accidental reference code: grep for reference-only strings and confirm no copied files. | whole repo | None | No file in the repo originates from a reference archive. | DL-002 | `grep` for reference-specific identifiers returns no source matches; result noted in the notices file. |

**Phase exit gate:** lint runs, notices file exists, baseline recorded, no copied code.

---

## Phase 1 — Runtime truth (unblocks every feature)

| Field | Detail |
|---|---|
| Why | The relational schema and RLS are **unproven**: `supabase/migrations/0002–0005` are marked "implemented, not applied", and `lib/data/supabase-adapter.ts` only persists one JSONB snapshot in `app_states`. |
| Current state | **Partial** — local JSON adapter works; Supabase adapter runtime and RLS are unverified. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-101 | Apply migrations `0001`–`0005` to a dedicated **staging** Supabase project (not production), in order, via psql/SQL editor or an initialised Supabase CLI. Record the applied order and any errors. | `supabase/migrations/0001_initial.sql` … `0005_mvp_fulfilment_and_loyalty_orders.sql` | `stampee-main/supabase/migration.sql` (idempotent migration style); `restaurant-ordering-saas-main/database/setup.sql` (RLS layout) | All migrations apply cleanly in order on an empty project. | Staging project credentials | SQL run in filename order completes with zero errors; table list matches `docs/DATA_MODEL.md`. |
| DL-102 | Exercise the Supabase adapter against staging: read, insert, optimistic-version update, conflict retry. | `lib/data/supabase-adapter.ts`, `lib/data/*` | None | Adapter reads/writes `app_states` and rejects a stale `version` update. | DL-101 | A script or test creates, updates and detects a version conflict against staging; result logged. |
| DL-103 | Write RLS tests proving cross-tenant isolation and guest scoping. | `supabase/migrations/0002_lock_down_app_states.sql`, `0004_integrated_lifecycle.sql`, `0005_*.sql` | `stampee-main/supabase/legacy-patches/*.sql` (policy hardening); `restaurant-ordering-saas-main/database/setup.sql` (policy examples to **avoid** copying: open insert) | Tenant A cannot read/write Tenant B rows; guests cannot read staff/customer/Wi-Fi data; public reads are limited to the open table session. | DL-101 | RLS test script asserts at least: cross-tenant select denied, guest write denied, anonymous order insert constrained to its table. |
| DL-104 | Document the verified persistence reality and update the "implemented, not applied" notes. | `docs/DATA_MODEL.md`, `docs/FEATURE_STATUS.md`, migration headers | None | Docs state exactly which migrations are applied where, and what is still JSONB-only. | DL-101, DL-102 | Docs no longer claim "not applied" without a pointer to the staging result; reviewer can trace each claim to a test. |

**Phase exit gate:** staging schema exists, adapter round-trip proven, RLS isolation proven, docs truthful. Do not start Phase 2+ against Supabase until this passes; UI-only work may proceed in parallel.

---

## Phase 2 — Dashboard and theming

| Field | Detail |
|---|---|
| DineLoop state | **Works — Improve.** `AdminShell` (responsive header, nav, badges, notifications, role badge, sign-out), Recharts dashboard, manual light/dark toggle, single fixed palette via `--tf-*`, per-café brand colour stored but **not** applied to the UI. |
| Guardrail | Keep nav hrefs, RBAC, badges and the default palette. Theming is opt-in; existing tenants must render unchanged. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-201 | Introduce a `themeId` on restaurant settings (default `fixed`), validated server-side, with no schema break for existing snapshots. | `lib/domain/types.ts` (`BrandTheme`, restaurant settings), `lib/domain/settings.ts` | `next-shadcn-dashboard-starter-main/src/components/themes/theme.config.ts` | Missing `themeId` falls back to the current fixed palette; invalid values are rejected. | DL-003 | Settings mutation with an unknown theme is rejected; absence of `themeId` yields the current palette; existing seed snapshot still validates. |
| DL-202 | Map 2–3 optional palettes onto DineLoop's existing `--tf-*` variables and apply via `data-theme` on `<html>`. | `app/globals.css`, `app/layout.tsx` | `next-shadcn-dashboard-starter-main/src/styles/themes/*.css`, `src/components/themes/active-theme.tsx` | Switching `data-theme` changes only colour tokens; layout and contrast remain readable in light and dark. | DL-201 | Snapshot/visual check: each theme renders readable text and the default theme is pixel-identical to today. |
| DL-203 | Add an `auto` (system) mode to the theme toggle alongside light/dark, persisted per device. | `components/layout/theme-toggle.tsx`, `components/providers/snapshot-provider.tsx` (or a small theme provider) | `free-nextjs-admin-dashboard-main/src/context/theme-context.tsx` | `auto` follows `prefers-color-scheme` and updates on OS change; choice survives refresh. | DL-203 (provider) | Manual + Playwright: set auto, emulate dark OS, page is dark; reload keeps auto. |
| DL-204 | Add an "Appearance" card in admin settings (theme picker + mode), applying instantly with no save button. | `app/admin/settings/page.tsx` | `next-shadcn-dashboard-starter-main/src/features/settings/components/appearance-settings.tsx` | Owner changes theme/mode and sees it immediately; reload persists. | DL-201, DL-202, DL-203 | Settings page test: select a theme, assert `data-theme` changes and persists after reload. |
| DL-205 | (Presentation only) Group the sidebar nav and add a collapsible/mobile drawer pattern without changing routes or badge logic. | `components/layout/admin-shell.tsx` | `free-nextjs-admin-dashboard-main/src/layout/app-layout/sidebar/*`; `next-shadcn-dashboard-starter-main/src/components/layout/app-sidebar.tsx` | Nav groups are collapsible on desktop and a drawer on mobile; every existing href still resolves. | DL-001 | Playwright: all admin routes reachable from the new nav at desktop and mobile widths. |

**Phase exit gate:** default look unchanged for existing tenants; opt-in themes readable; `auto` works; no route/permission change.

---

## Phase 3 — Loyalty (keep the domain, rebuild the surface)

| Field | Detail |
|---|---|
| DineLoop state | **Works — Improve (UX only).** Payment-gated visit recording, dedupe per session, reward codes `LF-XXXXXX`, expiry sweep, single-use redemption, complimentary kitchen ticket. The card UI is functional but visually thin; no staff redemption surface, no guest rewards list, no kiosk/public card. |
| Guardrail | **Do not** change `recordLoyaltyVisit`, reward issuance, expiry or redemption logic. Never generate codes on the client. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-301 | Rebuild the loyalty card as a stamp grid (filled/unfilled slots, count, next-reward hint) driven by existing props. | `components/customer/loyalty-card.tsx` | `stampee-main/components/LoyaltyCard.tsx`, `components/StampSlot.tsx` | Grid shows `current / threshold` slots exactly matching server counts; no client-side mutations. | DL-003 | Component test/page check: with 2 of 5 stamps, exactly 2 slots are filled and the threshold text matches `loyaltyVisitCount`. |
| DL-302 | Add a completion celebration/next-reward state when a reward is issued, without blocking the bill. | `components/customer/loyalty-card.tsx`, `app/bill/[orderId]/page.tsx` | `stampee-main/components/RewardModal.tsx` | On reward availability, a dismissible celebratory state appears; dismissing leaves the bill usable. | DL-301 | Manual/E2E: paid qualifying visit shows the celebration once; dismiss works; no layout overflow on mobile. |
| DL-303 | Add a guest "My rewards" list (active + used + expired) on the tracking or bill page. | `app/orders/[orderId]/page.tsx`, `app/bill/[orderId]/page.tsx`, `lib/domain/operations.ts` (`loyaltyRewardsFor`, `activeLoyaltyRewards`) | `stampee-main/components/IssuedCardsPage.tsx` (list-only pattern) | Guest sees their own rewards with state and code; other guests' rewards are never shown. | DL-101 (scoping proven) | Test: reward for guest A is visible to A and absent from guest B's snapshot. |
| DL-304 | Add a staff redemption surface that accepts a reward code and calls the existing redemption mutation. | `app/admin/*` (loyalty area), `lib/domain/reducer.ts` (`REDEEM_LOYALTY_REWARD`), `app/api/mutations/route.ts` | `stampee-main/components/ScanQrDialog.tsx` (flow only; scanning library evaluated separately) | Valid, unexpired, unused code redeems once with correct role; expired/used/unknown codes are rejected with a clear message. | DL-301 | Tests: redeem once succeeds; second redeem fails; expired code fails (mirror existing `tests/api.test.mjs` loyalty cases). |

**Phase exit gate:** reward issued only after paid visit, visible to the right guest, redeemable exactly once, expired rejected, UI matches server counts.

---

## Phase 4 — QR export and branded cards

| Field | Detail |
|---|---|
| DineLoop state | **Works — Improve.** Server PNG + data URL, brand colour, `?download=1`, all-table toolkit, print sheet. No logo QR, no SVG export, no per-table card template, no bulk ZIP. |
| Guardrail | Keep both existing API routes tenant-scoped and owner/manager-only. Add **one** client renderer at most. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-401 | Add server-side colour validation/clamping for the QR brand colour to guarantee scannability/contrast. | `app/api/tables/[id]/qr/route.ts` (`theme.primary`) | None (internal) | Invalid or low-contrast colours fall back to a safe dark-on-light pair; QR still decodes. | None | Decode test: generated PNG for every seeded table decodes to the expected `/menu/<slug>?table=N` URL. |
| DL-402 | Decide and document one client QR renderer (or none). If needed, add `qrcode.react` for an interactive branded preview with logo. | `app/admin/tables/page.tsx` (toolkit dialog) | `qrcode.react-trunk/src/index.tsx` (`imageSettings`), `react-qr-code-master/src/index.js` | Interactive preview decodes to the same URL as the server PNG; only one encoder is added. | DL-401 | Preview and server PNG decode to identical URLs; no duplicate encoder dependency exists. |
| DL-403 | Build a branded printable table-card sheet (café name, table, QR, instructions) using the existing print CSS. | `app/admin/tables/page.tsx`, `app/globals.css` (print rules) | `EasyQRCodeJS-master/readme.md` (feature checklist: title/logo/SVG) | Print preview shows one card per table, scannable after printing, with no clipped content. | DL-402 optional | Print-to-PDF: every card is fully visible and decodes; page breaks between cards. |
| DL-404 | Add SVG download alongside PNG in the table toolkit. | `app/api/tables/[id]/qr/route.ts`, `app/admin/tables/page.tsx` | `react-qr-code-master` / `qrcode.react` SVG output | Owner can download PNG **or** SVG; both decode to the same destination. | DL-402 | Test: both downloads exist and decode identically. |

**Phase exit gate:** QRs decode, are owner/manager-only, print cleanly, and no second encoder is added without deleting the first use case.

---

## Phase 5 — Add-on recommendations (build internally)

| Field | Detail |
|---|---|
| DineLoop state | **Partial — Build internally.** `SpecialsSettings` stores curated `featured/todaySpecial/recommendation/addOn` IDs; `SpecialsStrip` renders up to 4 available items. There is **no** ranking, pairing, cart-context or telemetry anywhere. No reference repo has this either. |
| Guardrail | Keep `specials` as the owner override layer; `SpecialsStrip` remains the renderer; do not claim "AI". |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-501 | Add an item-pairing model (`menuItemId → recommendedMenuItemId`, weight, source: `manual` / `category` / `cooccurrence`). | `lib/domain/types.ts`, `lib/domain/seed.ts`, `supabase/migrations/0004` (append new migration `0006`, do not edit applied ones) | None (no reference supplies this) | Pairings persist and are validated against real menu item IDs in the same tenant. | DL-101 | Validation test: unknown/cross-tenant item IDs are rejected; valid pairings round-trip. |
| DL-502 | Implement a deterministic cart-context scorer: boost items pairing with cart contents, exclude cart/unavailable items, cap at 4. | New `lib/domain/recommendations.ts`; renderer in `components/customer/specials-strip.tsx` | None; add-on shape only from `restaurant-ordering-saas-main/database/setup.sql` (`menu_items.addons`) for comparison | Same inputs always give the same ordered list; never suggests an item already in the cart or unavailable; max 4. | DL-501 | Fixture test: given a cart of item A, scorer returns the paired items in a stable order, excludes A and unavailable items, and caps at 4. |
| DL-503 | Record impression and accept events (non-blocking) for future tuning. | `app/api/mutations/route.ts` or a dedicated events route, snapshot/DB table | None | Impression/accept events are appended with tenant + item IDs; failures never block ordering. | DL-501 | Test: rendering the strip records one impression per shown item; adding an item records one accept; a failing event write does not break checkout. |
| DL-504 | Wire the scorer into menu and cart strips while keeping owner-curated overrides first. | `app/menu/[restaurantSlug]/page.tsx`, `app/cart/page.tsx`, `components/customer/specials-strip.tsx` | None | Curated items appear first; scorer fills remaining slots; empty result hides the strip cleanly. | DL-502, DL-503 | Page test: with curated + scored items, curated order is preserved, total ≤ 4, and the strip hides when nothing qualifies. |

**Phase exit gate:** deterministic, excluded/capped, curated-first, instrumented, no false "recommendation engine from a repo" claim.

---

## Phase 6 — Order tracking and kitchen UX

| Field | Detail |
|---|---|
| DineLoop state | **Works — Improve.** Full timeline, ETA, delay, served/received prompts, multi-order switcher, bill preview, assistance, loyalty. Refresh/poll only; no push. |
| Guardrail | Server remains authoritative for status and bill. Do not duplicate prompts or add a second realtime stack without a concrete need. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-601 | Introduce a refresh-strategy interface (poll now, realtime later) used by the tracking and kitchen pages. | `components/providers/snapshot-provider.tsx`, `app/orders/[orderId]/page.tsx`, `app/kitchen/page.tsx` | `restaurant-ordering-saas-main/src/services/restaurantService.ts` (channel shape, **do not** copy auth) | Tracking reflects a status change within the agreed interval (e.g. ≤10 s) without a manual reload. | DL-101 | Test/E2E: change status server-side, tracking updates within the interval; no duplicate toasts. |
| DL-602 | Improve the kitchen board: status columns/tabs, per-order age timer, special-request/assistance badges, sound-on-new-order. | `app/kitchen/page.tsx`, `components/*` | `qr-restaurant-main/client/src/pages/KitchenDisplay.tsx` | Staff can see queue by status, order age, and alerts; transitions still go through existing mutations/RBAC. | DL-601 | E2E: new order appears with age timer and alert; advancing status moves it between columns; non-staff cannot transition. |
| DL-603 | (Optional) Floor-plan view with table occupancy and paid/unpaid state, presentation only. | `app/admin/tables/page.tsx` | `qr-restaurant-main/client/src/pages/TableManagement.tsx` | Tables show occupancy/session state; no new pricing or lifecycle logic. | DL-601 | E2E: occupied table shows its session; clearing it does not alter historical orders. |
| DL-604 | Tighten mobile density of the tracking page (collapsible sections) without losing timeline/bill info. | `app/orders/[orderId]/page.tsx` | `qr-restaurant-main` kitchen drawer patterns (visual only) | On a 360 px viewport the page is navigable with no horizontal scroll. | DL-601 | Playwright at 360×740: no horizontal scroll; timeline, bill and prompts reachable. |

**Phase exit gate:** status updates arrive within the interval, no duplicate prompts, kitchen and bill stay authoritative.

---

## Phase 7 — Razorpay payments (harden internally; no reference code exists)

| Field | Detail |
|---|---|
| DineLoop state | **Works (sandbox) — Improve/Harden.** Server-priced order creation, `rzp_test_` gate, HMAC checkout verify, signed webhook with timing-safe compare, amount check, `processedEventIds` idempotency, simulator, cash-pending flow. Untested against real Razorpay credentials; no refunds/reconciliation/replay tooling. |
| Guardrail | Only official Razorpay docs/SDK may inform implementation. **No downloaded repo contains Razorpay code** — do not invent "reference implementations". Keep secrets server-only. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-701 | Add a live-mode gate and key-source checklist so production keys cannot be enabled accidentally. | `lib/payments/gateway.ts`, env config | Razorpay official docs / Node SDK (external) | Sandbox keys only outside an explicit production flag; missing/mismatched keys fail closed with a clear error. | DL-003 | Test: without the production flag, `rzp_live_` keys are refused; missing webhook secret refuses startup of payment routes. |
| DL-702 | Run the Razorpay test matrix against a real test account: success, failure, duplicate webhook, amount mismatch. | `app/api/payments/{intent,verify,webhook}/route.ts`, `lib/payments/process.ts`, `tests/api.test.mjs` (existing sandbox cases) | Razorpay official test docs | Each case produces the correct terminal state; duplicates are idempotent; mismatch is rejected and logged. | DL-701 | Documented matrix run: 1 UPI success → Paid once; 1 failure → not Paid; duplicate webhook → no double settle; tampered amount → rejected. |
| DL-703 | Add a reconciliation job/report comparing gateway settlements to `paymentIntents`. | `lib/domain/types.ts` (`PaymentIntent`), `lib/payments/*`, admin reports | Razorpay settlement/payments API docs | A daily report lists settled/unsettled/mismatched intents with totals in paise. | DL-702 | Fixture test: seeded intents produce correct settled/unsettled/mismatch counts and totals. |
| DL-704 | Add webhook dead-letter/replay for failed processing. | `app/api/payments/webhook/route.ts`, `lib/payments/process.ts` | Razorpay webhook docs | A failed event is stored with its payload and can be replayed without double-settling. | DL-702 | Test: force a processing failure, replay the stored event, assert exactly one settlement. |
| DL-705 | Add refund support (full/partial) tied to an existing `PaymentIntent`, with audit entry. | `lib/payments/gateway.ts`, reducer, migration `0006` | Razorpay refunds docs | Refund records status and amount; bill shows refunded state; totals never go negative. | DL-702 | Test: full refund marks bill refunded; partial refund records remaining amount; over-refund is rejected. |

**Phase exit gate:** the four-case matrix passes with real test credentials, reconciliation is accurate, replay is idempotent, refunds are bounded.

---

## Phase 8 — Bill and Review (unify the journey)

| Field | Detail |
|---|---|
| DineLoop state | **Works — Improve.** Itemised session bill, tips, Razorpay/simulator/cash, receipt, print CSS, review prompt, loyalty card; separate `/feedback/[orderId]` (one per order) and `/admin/feedback` analytics. No PDF, no GST breakup lines, no invoice numbering, no feedback reply/moderation. |
| Guardrail | Server `buildBillPreview`/`sessionBill` stays the single source of totals. Feedback stays one-per-order and derived from verified state. |

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-801 | Unify the post-payment experience into one "Receipt & review" section on the bill success state, keeping `/feedback/[orderId]` as a deep link. | `app/bill/[orderId]/page.tsx`, `app/feedback/[orderId]/page.tsx`, `components/customer/review-prompt.tsx` | `next-shadcn-dashboard-starter-main` form patterns (visual only) | After payment, guest sees receipt + review in one flow; deep link still works; review still one-per-order. | DL-003 | E2E: pay → see receipt and review; submit → cannot submit twice; deep link after submit shows the recorded review. |
| DL-802 | Add a PDF receipt/invoice export (server-generated, deterministic) that matches the printed bill. | `app/api/sessions/[id]/bill/route.ts`, `app/api/orders/[id]/bill/route.ts`, new export route | None (avoid `jsPDF`/`html2canvas` from `restaurant-ordering-saas` — listed but unimplemented there) | Downloaded PDF totals equal `buildBillPreview`; currency renders correctly; no client-only data leaked. | DL-801 | Test: PDF totals and line items equal the bill API for the same session; ₹ glyph renders. |
| DL-803 | Add GST/tax breakup lines (CGST/SGST or IGST) driven by settings, with a sequential invoice number separate from the payment receipt. | `lib/domain/rules.ts` (`buildBillPreview`), `lib/domain/settings.ts`, migration `0006` | None (internal; reference `cafe-app-main/Infrastructure/printer/receipt_printer.py` layout **concept only**, no license) | Tax lines sum to the existing tax total; invoice numbers are sequential, unique, and never reused. | DL-802 | Test: breakup sums equal tax total; two consecutive bills get incrementing unique numbers; reset does not reuse a number. |
| DL-804 | Add feedback acknowledgement/reply state and optional moderation flag in admin. | `app/admin/feedback/page.tsx`, reducer (`CREATE_FEEDBACK`), migration `0006` | None (no reference has real reviews) | Staff can mark replied/flagged; state persists; guest-visible only where intended. | DL-801 | Test: reply persists across reload; flag is visible to staff only; guest snapshot unchanged. |

**Phase exit gate:** one coherent receipt+review journey, PDF equals print, tax/invoice correct, feedback state persists.

---

## Phase 9 — Pilot (end-to-end)

| Task ID | Description | Existing code location | Recommended reference repo | Expected behaviour | Dependencies | Acceptance test |
|---|---|---|---|---|---|---|
| DL-901 | Run one café through the full journey on a real phone and a real printer/PDF: setup → menu → table QR scan → order → kitchen → serve → pay (test) → bill → review → loyalty reward → redeem. | Whole app; `app/setup`, `/menu/[restaurantSlug]`, `/orders/[orderId]`, `/kitchen`, `/bill/[orderId]`, `/admin/loyalty` | None (integration of all phases) | Every step succeeds without a manual DB edit; totals, statuses and loyalty are consistent end-to-end. | Phases 0–8 | A signed-off pilot script with screenshots/logs for each step; the QR decodes on a physical device; the receipt/PDF totals match the bill API. |
| DL-902 | Record residual risks and go/no-go for a second café. | `docs/KNOWN_LIMITATIONS.md` (append) | None | A short go/no-go lists unproven areas (live Razorpay, horizontal scaling, push) with owners. | DL-901 | Document reviewed and accepted by the project owner. |

---

## Definition of Done (applies to every task)

1. Change is additive and behind an existing abstraction; no replacement of the reducer, RBAC, auth or order lifecycle.
2. `npm run typecheck`, `npm run build`, `npm test` pass; the task's acceptance test is added and green.
3. No code copied from a no-license or GPL repository; any MIT/ISC/Apache adaptation is recorded in `THIRD_PARTY_NOTICES.md`.
4. Docs updated where behaviour or status changed (`docs/FEATURE_STATUS.md` only when a test actually proves the claim).
5. Existing tenants see no regression: default theme, default settings, existing routes and permissions unchanged.

---

## Five most valuable repositories

1. **`next-shadcn-dashboard-starter-main` (MIT)** — only complete multi-theme token architecture, instant switching, appearance settings and a clean admin shell/data-table reference.
2. **`stampee-main` (MIT)** — best loyalty *presentation* (stamp grid, reward modal, staff flow) and RLS-policy patterns; its domain logic must be ignored.
3. **`restaurant-management-system-main` (license UNVERIFIED)** — closest independent confirmation of DineLoop's session → orders → bill model, integer paise, QR-token scoping and atomic orderer claim. Reference only, no code.
4. **`qrcode.react-trunk` (ISC)** — safest, most compatible drop-in library if a client-side branded QR preview is required.
5. **`qr-restaurant-main` (MIT)** — strongest kitchen-display and table/floor-plan UX reference for order tracking.

Honourable mentions: `free-nextjs-admin-dashboard-main` (MIT, `auto` theme + shell composition) and `restaurant-ordering-saas-main` (MIT, Supabase Realtime channel shape + report metrics).

---

## Recommended implementation order

1. **DL-001…004 Baseline & compliance** — cheapest, unblocks trustworthy signals.
2. **DL-101…104 Runtime truth** — proves what actually persists before anything leans on it.
3. **DL-201…205 Dashboard & theming** — visible, low-risk, exercises the token layer.
4. **DL-301…304 Loyalty UX** — builds on already-correct domain; high customer value.
5. **DL-401…404 QR export** — small, isolated, commercially useful.
6. **DL-501…504 Add-on recommendations** — needs telemetry; do after menu/cart are stable.
7. **DL-601…604 Order tracking** — poll/realtime + kitchen UX; depends on Phase 1.
8. **DL-701…705 Razorpay hardening** — highest risk; gated by the four-case test matrix.
9. **DL-801…804 Bill & Review** — depends on payments and tracking; receipt must reflect verified state.
10. **DL-901…902 Pilot** — end-to-end acceptance on a real device.

**Stop condition:** this checklist and the analysis document exist; no DineLoop source, database or reference repository was modified; no dependency was installed; no code was copied.
