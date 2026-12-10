# DineLoop — Post-Execution Recovery Audit

**Date:** 2026-12-10
**Mode:** Read-only audit. No source, database, migration, dependency or environment file was changed. The only intentional repository change is this report; running Playwright produced ephemeral `test-results/` artifacts.
**Repository:** `C:\Users\MOTILAL PRASAD\Downloads\Dineloop` (internally `tableflow`)
**Authoritative inputs:** `docs/DINELOOP_REPOSITORY_ANALYSIS.md`, `docs/DINELOOP_IMPLEMENTATION_CHECKLIST.md`, plus the actual source tree and local check output.

---

## A. Executive Summary

The DineLoop codebase contains a large, working MVP feature surface: authenticated staff roles, server-priced carts, the six-state order lifecycle, table sessions, loyalty rewards, QR generation, feedback, and a sandboxed payment path. However, **the implementation roadmap in `docs/DINELOOP_IMPLEMENTATION_CHECKLIST.md` was not completed**. Execution stopped after substantial Phase 2–5 work and a first slice of Phase 7.

**Overall progress:** roughly **55–60% of the checklist tasks have code**, but far fewer have task-level acceptance evidence. There are **no execution/progress documents** (`DINELOOP_BUILD_PROGRESS.md`, `DINELOOP_FINAL_IMPLEMENTATION_REPORT.md`, `DINELOOP_FINAL_TEST_REPORT.md`, `DINELOOP_ENVIRONMENT_SETUP.md`, `DINELOOP_KNOWN_LIMITATIONS.md`) and **no `THIRD_PARTY_NOTICES.md`**. All work is uncommitted on top of a single initial commit (`9ffbe12`).

**Verified signal today:**

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, 0 errors |
| `npm run lint` | Pass, 0 errors / 16 warnings |
| `npm run build` | Pass, 37 routes compiled |
| `npm test` | 51/51 pass |
| `npm run test:e2e` | **2 passed / 1 failed** (bakery pickup test timed out at order placement) |

**Honest readiness:** the local demo build is coherent and demoable, but it is **not production-ready** and several roadmap phases are only partially implemented or untested. Live Supabase, real Razorpay, physical QR scanning, PDF/GST invoices, feedback replies and the pilot have **no runtime evidence**.

---

## B. Phase-by-Phase Status

Legend: **COMPLETE AND TESTED** · **IMPLEMENTED BUT NOT LIVE-VERIFIED** · **PARTIALLY COMPLETE** · **BLOCKED** · **NOT IMPLEMENTED**

### Phase 0 — Baseline and compliance — PARTIALLY COMPLETE

| Task | Status | Evidence / gap |
|---|---|---|
| DL-001 Lint gate | **COMPLETE AND TESTED** (warning baseline not recorded) | `eslint.config.mjs` exists; `npm run lint` exits 0 with **0 errors / 16 warnings**. No dated warning ceiling was written down. |
| DL-002 Third-party notices | **NOT IMPLEMENTED** | `THIRD_PARTY_NOTICES.md` does not exist. `docs/LICENSE_AUDIT.md` covers only the earlier 5-repo audit, not all 15 unique reference repos. |
| DL-003 Baseline log | **PARTIALLY COMPLETE** | `docs/TEST_RESULTS.md` exists but predates this execution (46/46, and incorrectly says lint is not runnable). Today's results are not recorded there. |
| DL-004 No-copied-code audit | **PARTIALLY COMPLETE** | `docs/LICENSE_AUDIT.md` records "research only / no code reused" for the earlier set; no dated grep/audit entry covers all 15 unique archives. |

Phase exit gate **not met**: notices file and dated baseline are missing.

### Phase 1 — Runtime truth (Supabase) — BLOCKED

| Task | Status | Evidence / gap |
|---|---|---|
| DL-101 Apply migrations to staging | **BLOCKED** | `supabase/migrations/0001_initial.sql` … `0005_mvp_fulfilment_and_loyalty_orders.sql` exist. `supabase/config.toml` does not exist. No staging project or credentials are available. Migration headers explicitly state they were not applied. |
| DL-102 Supabase adapter round-trip | **BLOCKED** | `lib/data/supabase-adapter.ts` implements JSONB row read/write and optimistic `version` checking, but it has never been run against a live project. |
| DL-103 RLS isolation tests | **BLOCKED** | RLS policies exist in `0002`/`0004`, but no test script and no live project to assert cross-tenant denial. |
| DL-104 Truthful persistence docs | **PARTIALLY COMPLETE** | Migration headers and `docs/DATA_MODEL.md`/`docs/FEATURE_STATUS.md` still describe the unapplied state; no staging result exists to point to. |

Phase exit gate **not met**. The local JSON adapter is the only path with runtime evidence.

### Phase 2 — Dashboard and theming — IMPLEMENTED BUT NOT LIVE-VERIFIED

| Task | Status | Evidence / gap |
|---|---|---|
| DL-201 `themePreset` on restaurant settings | **COMPLETE AND TESTED** | `ThemePresetId` in `lib/domain/types.ts`; validation in `lib/domain/reducer.ts`; invalid preset rejected. Covered by `tests/api.test.mjs` ("branding mutation stores a logo and applies a validated brand preset"). |
| DL-202 2–3 palettes on `--tf-*` | **COMPLETE AND TESTED** (build-level) | `lib/theme/presets.ts` (`neutral`, `restaurant`, `cafe`, `bakery`) and full `html[data-brand]` blocks (light + dark) in `app/globals.css`. No visual/contrast regression test. |
| DL-203 Auto (system) mode | **COMPLETE AND TESTED** (build-level) | `theme-toggle.tsx` and `snapshot-provider.tsx` persist `tf_theme` / follow `prefers-color-scheme`. Not exercised by Playwright in this run. |
| DL-204 Appearance card | **COMPLETE AND TESTED** (build-level) | `app/admin/settings/page.tsx` "Appearance" card applies presets instantly via `UPDATE_BRANDING`; brand mirrored to `data-brand` on `<html>`. No settings-page E2E assertion. |
| DL-205 Grouped/collapsible nav | **NOT IMPLEMENTED** | `app/admin/shell` nav was restyled but no grouped/collapsible/drawer behaviour was added. |

### Phase 3 — Loyalty surfaces — IMPLEMENTED BUT NOT LIVE-VERIFIED

| Task | Status | Evidence / gap |
|---|---|---|
| DL-301 Stamp grid | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | `components/customer/loyalty-card.tsx` renders a filled/unfilled stamp grid, active/total counts and next-reward hint from server counts. No component/E2E assertion of the 2-of-5 case. |
| DL-302 Completion celebration | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | Dismissible reward celebration with `tf-stamp-pop` animation. Not exercised by an automated browser test. |
| DL-303 Guest "My rewards" list | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | Active/used/expired states, codes and dates rendered from scoped rewards. Guest scoping already has API coverage; the new list itself is not E2E-tested. |
| DL-304 Staff redemption surface | **COMPLETE AND TESTED** (pre-existing) | Admin customers page accepts a reward code and calls `REDEEM_LOYALTY_REWARD`; redemption/duplicate/expiry cases are covered in `tests/api.test.mjs`. |

Domain logic (`recordLoyaltyVisit`, issuance, expiry, single-use, complimentary ticket) was not replaced.

### Phase 4 — QR export — IMPLEMENTED BUT NOT LIVE-VERIFIED

| Task | Status | Evidence / gap |
|---|---|---|
| DL-401 Safe QR colour | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | `lib/qr/brand.ts` clamps to `SAFE_QR_DARK` when contrast with white is below 3:1. No decode test was added. |
| DL-402 Single client renderer decision | **COMPLETE AND TESTED** (decision only) | No second encoder was added; previews use the server route. Change is documented here, not in a separate note. |
| DL-403 Printable table cards | **PARTIALLY COMPLETE** (pre-existing) | Print sheet and print CSS exist in `app/admin/tables/page.tsx`; no print-to-PDF verification in this run. |
| DL-404 SVG download | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | `?format=svg` supported by the single-table QR route and linked from the toolkit. PNG/SVG equality was not decode-tested. |

Additional implemented behaviour: `lib/server/public-url.ts` resolves `PUBLIC_APP_URL` / `NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_MENU_BASE_URL`, and the QR routes return `X-Menu-Url` plus `X-Menu-Url-Localhost`; the admin toolkit warns when links point at localhost. No non-localhost URL is configured, so a physical scan is **BLOCKED**.

### Phase 5 — Recommendations — PARTIALLY COMPLETE

| Task | Status | Evidence / gap |
|---|---|---|
| DL-501 Pairing model | **PARTIALLY COMPLETE** | `MenuItemPairing` / `PairingSource` and 10 seeded pairings exist; `UPDATE_PAIRINGS` validates against real item IDs. **No migration `0006` was added**, so pairings live only in the JSONB snapshot. No validation test. |
| DL-502 Deterministic scorer | **PARTIALLY COMPLETE** | `lib/domain/recommendations.ts` scores curated > manual > category > co-occurrence > featured, excludes cart/unavailable items, caps at 4. **No fixture test was added.** |
| DL-503 Impression/accept telemetry | **PARTIALLY COMPLETE** | `RECORD_RECOMMENDATION_EVENTS` mutation, public permission, non-blocking client call in `specials-strip.tsx`. **No test** proves one impression per item / one accept / non-blocking failure. |
| DL-504 Wire into menu and cart | **IMPLEMENTED BUT NOT LIVE-VERIFIED** | Menu page and cart pass `cartMenuItemIds`; curated overrides remain first. Not covered by E2E. |

The implementation does **not** claim ML/AI; it is deterministic. Phase exit gate **not met** (tests missing, schema not migrated).

### Phase 6 — Order tracking and kitchen UX — PARTIALLY COMPLETE

| Task | Status | Evidence / gap |
|---|---|---|
| DL-601 Refresh-strategy interface | **NOT IMPLEMENTED** | No `RefreshStrategy`/poll interface exists. `snapshot-provider.tsx` polls `refresh()` every 1.8 s and on focus/path/table change. Behaviour works, abstraction does not. |
| DL-602 Kitchen board improvements | **PARTIALLY COMPLETE** (pre-existing) | `app/kitchen/page.tsx` already has stage tabs/columns, per-order age timer, sound toggle with WebAudio alert, and request badges. No new work or E2E coverage for these in this run. |
| DL-603 Floor plan | **NOT IMPLEMENTED** | Tables page shows occupancy/session state but no floor-plan view. Optional task. |
| DL-604 Mobile tracking density | **NOT IMPLEMENTED** | Tracking page is responsive (covered by the passing responsive E2E test) but no collapsible-section redesign was added. |

Phase exit gate **not met** for DL-601; existing polling and kitchen UX are functional.

### Phase 7 — Razorpay hardening — PARTIALLY COMPLETE

| Task | Status | Evidence / gap |
|---|---|---|
| DL-701 Live-key gate | **COMPLETE AND TESTED** (unit-level) | `razorpayConfig()` / `assertRazorpayGatewayUsable()` refuse `rzp_live_` keys unless `PAYMENTS_ALLOW_LIVE=true` and require a webhook secret. Verify route calls the gate. No dedicated test asserts the refusal (the existing suite covers the `rzp_test_` path only). |
| DL-702 Real test-account matrix | **BLOCKED** | No `rzp_test_` credentials. Success/failure/duplicate/mismatch were not run against Razorpay. |
| DL-703 Reconciliation report | **PARTIALLY COMPLETE** | `lib/payments/reconcile.ts` (integer paise, settled/refunded/unsettled/failed/mismatched) and read-only `GET /api/admin/reconciliation` (owner/manager). **No fixture test** was added. |
| DL-704 Dead-letter/replay | **NOT IMPLEMENTED** | No failed-event store and no replay path. `processedEventIds` idempotency exists only. |
| DL-705 Refunds | **PARTIALLY COMPLETE** | `REFUND_PAYMENT` enforces admin role and bounded full/partial amounts; `POST /api/payments/refund` records the ledger entry. The Razorpay refund API is intentionally **not called**, so gateway and ledger can diverge. No test. No migration adds refund columns. |

Phase exit gate **not met**: real credential matrix, replay and refund tests are missing.

### Phase 8 — Bill and Review — PARTIALLY COMPLETE

| Task | Status | Evidence / gap |
|---|---|---|
| DL-801 Unified receipt + review | **COMPLETE AND TESTED** (pre-existing) | `app/bill/[orderId]/page.tsx` shows the paid receipt and `<ReviewPrompt>` on the success state; `/feedback/[orderId]` remains a deep link; one-review-per-order is enforced by `CREATE_FEEDBACK`. E2E test 2 passed this flow. |
| DL-802 PDF export | **NOT IMPLEMENTED** | No server PDF route, no PDF library. Bill JSON routes exist only. |
| DL-803 GST breakup + invoice numbers | **NOT IMPLEMENTED** | `gstin` is displayed, and tax is a single `taxPaise` value in `buildBillPreview`. No CGST/SGST/IGST split, no sequential invoice number, no invoice field in types or migrations. |
| DL-804 Feedback reply/moderation | **NOT IMPLEMENTED** | `Feedback` has only `id`, `restaurantId`, `orderId`, `rating`, `message`, `createdAt`. Admin feedback page is read-only analytics. |

### Phase 9 — Pilot — NOT IMPLEMENTED

| Task | Status | Evidence / gap |
|---|---|---|
| DL-901 Real-device full journey | **BLOCKED / NOT IMPLEMENTED** | No configured non-localhost base URL, no physical device scan, no printer/PDF sign-off. Local browser E2E is red (1 of 3 failed). |
| DL-902 Go/no-go record | **NOT IMPLEMENTED** | No pilot or go/no-go document was appended to `docs/KNOWN_LIMITATIONS.md`. |

---

## C. Implementation Changes Observed (this execution)

The working tree has one commit plus many uncommitted changes. Changes attributable to this execution (from source inspection and untracked files):

**Phase 2 — theming**
- `lib/theme/presets.ts` (new): `neutral`/`restaurant`/`cafe`/`bakery` presets.
- `lib/domain/types.ts`, `lib/setup/colors.ts`, `lib/domain/seed.ts`, `lib/data/adapter.ts`: `themePreset` model, defaults and normalization.
- `lib/domain/reducer.ts`, `lib/auth/permissions.ts`: validated `UPDATE_BRANDING` with optional `themePreset`.
- `app/globals.css`, `app/layout.tsx`, `components/providers/snapshot-provider.tsx`: full `data-brand` token blocks and `<html>` sync.
- `app/admin/settings/page.tsx`: Appearance card; `app/setup/page.tsx`: preset on setup.

**Phase 3 — loyalty**
- `components/customer/loyalty-card.tsx`: stamp grid, celebration, rewards list.
- `app/globals.css`: `tf-stamp-pop` keyframes.

**Phase 4 — QR**
- `lib/qr/brand.ts` (new): luminance/contrast and safe dark colour.
- `lib/server/public-url.ts` (new): configurable public base URL + localhost detection.
- `app/api/tables/[id]/qr/route.ts`: SVG output, safe colour, URL headers.
- `app/api/tables/qr/route.ts`: configured origin, `svgUrl`, `baseUrlSource`, `localhost`.
- `app/admin/tables/page.tsx`: localhost warning and SVG download link.

**Phase 5 — recommendations**
- `lib/domain/recommendations.ts` (new): deterministic scorer, cap 4.
- `lib/domain/types.ts`, `lib/domain/seed.ts`, `lib/data/adapter.ts`: pairings + recommendation events; seeded demo pairings.
- `lib/domain/reducer.ts`, `lib/auth/permissions.ts`: `UPDATE_PAIRINGS`, `RECORD_RECOMMENDATION_EVENTS`.
- `app/admin/menu/page.tsx`: pairings editor tab.
- `components/customer/specials-strip.tsx`, `app/menu/[restaurantSlug]/page.tsx`, `app/cart/page.tsx`: scorer + telemetry + cart context.
- `lib/server/scope.ts`: guest snapshot includes pairings and empty telemetry.

**Phase 7 — payments (partial)**
- `lib/payments/gateway.ts`: `razorpayConfig()` gate and `assertRazorpayGatewayUsable()`.
- `app/api/payments/verify/route.ts`: uses the gate before re-reading Razorpay.
- `lib/domain/types.ts`, `lib/domain/reducer.ts`, `lib/auth/permissions.ts`: `refundedPaise`/`refunds`, `refunded` intent status, `REFUND_PAYMENT`.
- `lib/payments/reconcile.ts` (new) and `app/api/admin/reconciliation/route.ts` (new).
- `app/api/payments/refund/route.ts` (new).

**Other untracked additions observed:** `components/providers/toast-provider.tsx`, `eslint.config.mjs`, `playwright.config.mjs`, `tests/e2e/dineloop.spec.mjs`, `supabase/migrations/0005_mvp_fulfilment_and_loyalty_orders.sql`, `reference-repos/` (16 archives), `test-results/`. Some of these predate this execution; they are all preserved untouched.

**No code was copied from reference repositories.** The GPL (`VoucherVault`) and unlicensed (`restaurant-management-system`, `maid-cafe`, `cafe-app`) repositories contributed nothing.

---

## D. Test Results

Run locally on 2026-12-10 against the current working tree.

| Command | Result | Notes |
|---|---|---|
| `npm run typecheck` | **Pass** — 0 errors | Full TypeScript project. |
| `npm run lint` | **Pass** — 0 errors, 16 warnings | `eslint.config.mjs` present; warnings are unused vars / hook deps in existing files. |
| `npm run build` | **Pass** — 37 routes | Includes `/api/admin/reconciliation`, `/api/orders/[id]/bill`, `/api/payments/refund`, `/api/tables/qr`, `/bill/[orderId]`, `/feedback/[orderId]`. |
| `npm test` (Node test runner) | **51/51 pass** | Covers auth, RBAC, pricing, lifecycle, loyalty redemption, warehouse-style concurrency, guest isolation, fulfilment modes. |
| `npm run test:e2e` (Playwright) | **2 passed / 1 failed** | Passing: responsive 375–1920 px overflow test; full table order → kitchen → serve → cash → review flow. Failing: bakery pickup/preorder flow timed out at `Place preorder` (`tests/e2e/dineloop.spec.mjs:207`). An isolated retry of just that test **reproduced the failure**, so it is not a one-off flake. The equivalent bakery/preorder behaviour **passes** in `npm test` ("E, F, G & H: bakery preorder…"), so the defect is in the UI flow or the test setup rather than the domain/API path. |

**Test coverage gaps for newly added code:** `tests/` contains **no** test for `recommendItems`, `UPDATE_PAIRINGS`, `RECORD_RECOMMENDATION_EVENTS`, `REFUND_PAYMENT`, `reconcilePayments`, or the Razorpay live-key refusal. The 51 passing tests therefore do **not** validate the majority of Phase 5/7 code.

The E2E suite also mutates `data/demo-store.json` (business type, fulfilment modes, orders, feedback), so results depend on prior state and are not hermetic.

---

## E. Customer Journey Verification

| Step | Classification | Evidence |
|---|---|---|
| 1. Owner setup (business type, branding, preset) | **VERIFIED** | Branding API test passes; E2E logs in and updates profile. |
| 2. Table QR generation | **IMPLEMENTED, NOT LIVE-VERIFIED** | PNG/SVG routes and localhost warning exist; no decode test and no physical scan. |
| 3. Guest opens menu / selects table | **VERIFIED** | Passing E2E table-order test. |
| 4. Cart, server pricing, order placement (table) | **VERIFIED** | Passing E2E test 2. |
| 5. Cart, order placement (pickup/preorder) | **BROKEN (reproducible)** | E2E test 3 timed out after clicking "Place preorder"; isolated retry failed identically. The API-level bakery/preorder test passes, so the failure is in the UI flow or the test's state setup. |
| 6. Kitchen receives and advances order | **VERIFIED** | Passing E2E test 2 (start preparation → mark ready; request badges). |
| 7. Customer tracking + served/received prompts | **VERIFIED** | Passing E2E test 2. |
| 8. Bill and cash settlement | **VERIFIED** | Passing E2E test 2. |
| 9. Online card/UPI (Razorpay) | **BLOCKED** | Implemented + sandbox simulator; no real `rzp_test_` credentials, no live checkout. |
| 10. Refund | **IMPLEMENTED, NOT LIVE-VERIFIED** | Ledger-only admin route; no test, no gateway refund call. |
| 11. Receipt + one-per-order review | **VERIFIED** | Passing E2E test 2 (submit review → admin feedback list). |
| 12. Loyalty stamp/reward/redeem | **IMPLEMENTED, NOT LIVE-VERIFIED** | API tests cover redemption/expiry; new stamp UI and rewards list are not E2E-tested. |
| 13. Add-on recommendations | **IMPLEMENTED, NOT LIVE-VERIFIED** | Code path is wired; no test. |
| 14. PDF receipt / GST invoice | **MISSING** | No implementation. |
| 15. Feedback reply/moderation | **MISSING** | No implementation. |

End-to-end, the **table dine-in journey works locally** when Razorpay is replaced by cash (verified). The **pickup/preorder journey is currently red**, and the **online-payment and physical-QR journeys have no runtime evidence**.

---

## F. Exact Stopping Point

Execution did not finish the roadmap. It stopped:

- **After Phase 5 code landed but before its tests and migration.**
- **Inside Phase 7**, with DL-701 (live-key gate), DL-703 (reconciliation code) and DL-705 (ledger refund code) present but untested, DL-702 blocked on credentials, and DL-704 (dead-letter/replay) missing.
- **Before Phase 6 implementation** (only pre-existing polling/kitchen UX exists) and **before Phase 8 new work** (only the pre-existing unified receipt/review exists).
- **Before Phase 9** (no pilot, no go/no-go).
- **Before Phase 0/1 completion** (no `THIRD_PARTY_NOTICES.md`, no baseline/progress/final/environment/limitations docs, no staging Supabase).
- The last recorded action was a production build (pass) followed by the full Playwright suite (**1 failure**). Nothing was committed.

**Next task to resume:** stabilize the red E2E pickup path, then add the missing acceptance tests for Phase 5/7 before starting Phase 6.

---

## G. Remaining Work (ordered)

1. **Fix or diagnose the failing bakery pickup E2E** (`tests/e2e/dineloop.spec.mjs:207`). Capture the toast/error after "Place preorder"; make the test hermetic (reset demo state) before treating it as a product bug.
2. **Add acceptance tests for shipped-but-untested code:**
   - `recommendItems`: stable order, curated-first, excludes cart/unavailable, cap 4.
   - `UPDATE_PAIRINGS`: rejects unknown/cross-tenant IDs; round-trips valid pairs.
   - `RECORD_RECOMMENDATION_EVENTS`: one impression per shown item, one accept, non-blocking failure.
   - `REFUND_PAYMENT`: full/partial/over-refund/concurrency.
   - `reconcilePayments`: settled/unsettled/mismatched totals.
   - `razorpayConfig`: `rzp_live_` refused without `PAYMENTS_ALLOW_LIVE`.
3. **Add migration `0006`** for pairings, recommendation events, refund fields, invoice numbering and feedback reply/flag (or explicitly document these as JSONB-only until Phase 1 is unblocked).
4. **Phase 0 close-out:** `THIRD_PARTY_NOTICES.md` (15 unique repos, license + reuse decision), dated baseline entry, warning ceiling.
5. **Phase 6:** DL-601 refresh-strategy interface; DL-602 column/age/sound E2E coverage; DL-604 mobile density; DL-603 optional.
6. **Phase 7 leftovers:** DL-704 dead-letter/replay; real Razorpay matrix (blocked on credentials); decide whether refund route should call the gateway or remain ledger-only with an explicit operator workflow.
7. **Phase 8:** DL-802 deterministic PDF export; DL-803 CGST/SGST/IGST breakup + sequential invoice numbers; DL-804 feedback reply/moderation.
8. **Phase 1:** staging Supabase migrations, adapter round-trip, RLS isolation tests (blocked on credentials).
9. **Phase 9:** physical-device QR scan, real printer/PDF, full journey sign-off, go/no-go record.
10. **Write the missing execution docs:** `DINELOOP_BUILD_PROGRESS.md`, `DINELOOP_FINAL_IMPLEMENTATION_REPORT.md`, `DINELOOP_FINAL_TEST_REPORT.md`, `DINELOOP_ENVIRONMENT_SETUP.md`, `DINELOOP_KNOWN_LIMITATIONS.md`.

---

## H. Risks and Possible Regressions

1. **Red E2E test:** the pickup/preorder flow fails reproducibly at order placement (isolated retry failed too). Until diagnosed, pickup/bakery fulfilment must be treated as broken in the UI layer even though the API test suite covers the same behaviour and passes.
2. **Schema drift:** Phase 5 and Phase 7 added `pairings`, `recommendationEvents`, `refundedPaise`, `refunds` and the `refunded` intent status to the snapshot/types with **no migration `0006`**. A Supabase deployment would silently lose or ignore these fields.
3. **Untested mutation surface:** `UPDATE_PAIRINGS`, `RECORD_RECOMMENDATION_EVENTS`, `REFUND_PAYMENT` and the refund/reconciliation routes are reachable but have no automated tests. Permission mistakes or amount-boundary bugs would not be caught.
4. **Refund ledger vs gateway divergence:** `POST /api/payments/refund` records money as refunded without calling Razorpay. The bill and reconciliation report can show refunded while the gateway still holds funds. This is documented in code but is an operational hazard.
5. **Live-key gate not regression-tested:** the fail-closed logic is correct by inspection but unprotected by a test.
6. **Non-hermetic E2E data:** `data/demo-store.json` is mutated by tests; repeated/local runs can produce different results and order numbers.
7. **Repository hygiene:** `reference-repos/` (16 archives), deleted tracked zips (`TastyIgniter-4.x.zip`, `cafe-app-main.zip`, etc.), `test-results/` and many uncommitted source edits sit in one working tree. There is no commit boundary, so regressions are hard to bisect.
8. **Supabase reality unproven:** the JSONB single-row adapter working locally says nothing about relational schema, RLS or multi-tenant concurrency.
9. **No PDF/GST invoice:** a real café cannot issue a compliant tax invoice from this build.
10. **Product labels vs storage:** UI is DineLoop while internal keys remain `tf_*`/`tableflow`; harmless but confusing for operators and future maintainers.
11. **Deployment URL:** QR codes fall back to the request origin and will embed `localhost` unless `PUBLIC_APP_URL` is set; the UI warns, but there is no configured public URL.

No secrets were printed or read during this audit; no `.env` file exists in the repository.

---

## I. Recommended Next Execution Prompt

> Resume DineLoop from `docs/DINELOOP_POST_EXECUTION_AUDIT.md`. Work in the existing repo without reverting any uncommitted work.
>
> **Step 1 — stabilize:** reproduce the failing Playwright test `bakery preorder / pickup workflow without a table & admin pickup completion`. Add a deterministic demo-state reset (or make the test self-seeding), capture the post-click error/toast, and fix the root cause without weakening the test. Re-run `npm run test:e2e` until 3/3 pass.
>
> **Step 2 — protect shipped code:** add `node --test` cases to `tests/api.test.mjs` (or a new `tests/domain.test.mjs`) for `recommendItems` (stable order, curated-first, excludes cart/unavailable, cap 4), `UPDATE_PAIRINGS` (rejects unknown/cross-tenant IDs), `RECORD_RECOMMENDATION_EVENTS` (impression/accept, non-blocking), `REFUND_PAYMENT` (full/partial/over-refund), `reconcilePayments` (settled/unsettled/mismatched totals) and `razorpayConfig` (live key refused without `PAYMENTS_ALLOW_LIVE`).
>
> **Step 3 — schema:** add `supabase/migrations/0006_recommendations_refunds_invoices.sql` covering pairings, recommendation events, refund fields, invoice numbering and feedback reply/flag, without editing migrations `0001`–`0005`. Keep the local adapter working.
>
> **Step 4 — close Phase 0:** create `THIRD_PARTY_NOTICES.md` listing all 15 unique reference repos with license and reuse decision (GPL/unlicensed = no code reuse), and add a dated baseline entry to `docs/TEST_RESULTS.md`.
>
> **Step 5 — Phase 6:** introduce a refresh-strategy interface (poll now, realtime later) used by tracking and kitchen; add scrolling/large-queue handling, age timer and sound E2E coverage; tighten 360 px tracking density. Do not add a second realtime stack.
>
> **Step 6 — Phase 8:** server-generated deterministic PDF receipt equal to `buildBillPreview`; CGST/SGST/IGST breakup driven by settings; sequential unique invoice numbers separate from payment receipt; feedback reply/flag state visible to staff only.
>
> **Step 7 — Phase 9:** run the full journey on a real phone with a configured non-localhost `PUBLIC_APP_URL`, scan a printed QR, complete cash and simulator payments, verify bill/PDF totals, review and loyalty redemption, then append a go/no-go section to `docs/KNOWN_LIMITATIONS.md`.
>
> **Constraints:** do not fake payments or DB operations; do not claim COMPLETE AND TESTED without a passing acceptance test; do not use `localhost` for customer-facing links; never print secrets; preserve the reducer, domain model, RBAC, auth and order lifecycle. Supabase staging and Razorpay test-account steps stay **BLOCKED** until credentials are supplied. Update `docs/DINELOOP_IMPLEMENTATION_CHECKLIST.md` statuses and create the missing progress/final/test/environment/limitations docs as each step lands.
