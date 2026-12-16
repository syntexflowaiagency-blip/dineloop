# Dineloop — Full Project Audit

**Date:** 2026-12-15  
**Scope:** complete repository (excluding the two StudioFlow prototype folders, which are now gitignored)  
**Method:** static code/docs review, directory inventory, and live commands: `npm run typecheck`, `npm run lint`, `npm test`  
**Status:** current source of truth for structure, features, design and blockers. Older phase reports were deleted on this date.

---

## 1. Cleanup performed today

### Deleted historical docs (older than one week / superseded)
`REPOSITORY_RESEARCH.md`, `LICENSE_AUDIT.md`, `UPDATE_2.md`, `IMPLEMENTATION_PLAN.md`, `MVP_ACCEPTANCE_REPORT.md`, `SPRINT_AUDIT.md`, `SPRINT_PLAN.md`, `PRODUCT_AUDIT.md`, `REMOVED_AND_RELOCATED_FEATURES.md`, `SALES_READINESS.md`, `PRODUCT_REVIEW_AND_ROADMAP.md`, `FINAL_SPRINT_REPORT.md`, `FINAL_REPOSITORY_VERIFICATION.md`, `BUILD_COMPLETION_REPORT.md`, `FINAL_IMPLEMENTATION_REPORT.md`, `CUSTOMER_JOURNEY_UPDATE.md`.

Docs remaining: 21, plus this audit. README and three remaining docs were relinked so no link points at a deleted file.

### Deleted regenerable artifacts
`.next/`, `.open-next/`, `.wrangler/`, `test-results/`, `tsconfig.tsbuildinfo`.

### Kept but isolated
- `studio flow/` and `studioflow/` (~1.9 GB) are **kept** as the user requested, but added to `.gitignore`.
- They were still being picked up by TypeScript and ESLint, which broke `npm run typecheck` with hundreds of errors. Added to `tsconfig.json` `exclude` and `eslint.config.mjs` `ignores`. Typecheck now passes.
- `reference-repos/` (~24 MB of ZIPs) is kept for now; recommend deleting before final handover because README confirms no code was reused from it.

### Preserved
All pre-existing uncommitted edits were left untouched: `app/cart/page.tsx`, `app/login/page.tsx`, `app/menu/[restaurantSlug]/page.tsx`, `app/page.tsx`, `app/setup/page.tsx`, `docs/CAFE_SETUP_GUIDE.md`, `docs/ROUTES.md`, `docs/WORKFLOW.md`, `tests/e2e/dineloop.spec.mjs`.

---

## 2. Project structure and stack

**Stack:** Next.js 15.5.29 App Router, React 19, TypeScript strict, Tailwind 3.4, Radix primitives, Supabase JS (DB/Auth/Realtime), OpenNext + Cloudflare Workers deploy, Playwright E2E, Node test runner.

**Runtime model:** one deployment = one restaurant/café. Tenant is selected by `SUPABASE_RESTAURANT_ID` / env config (`lib/data/configuration.ts`). `SupabaseAdapter` reads/writes exactly one `app_states` JSONB row via the service-role key (`lib/data/supabase-adapter.ts`). Local mode uses `data/demo-store.json`.

**Main directories:**

| Path | Role |
|---|---|
| `app/` | Routes: `/`, `/login`, `/setup`, `/admin/*`, `/kitchen`, `/menu/[restaurantSlug]`, `/cart`, `/orders/[id]`, `/bill/[id]`, `/feedback/[id]` |
| `app/api/` | State, mutations, auth, QR, bills, invoices, payments, reconciliation |
| `components/` | `ui/`, `layout/`, `customer/`, `admin/`, `auth/`, `providers/`, `shared/` |
| `lib/domain/` | Snapshot types, seed, reducer, state machines, CSV, recommendations, invoices |
| `lib/auth/` | Signed cookies, server sessions, RBAC, Supabase provider, demo-mode guard |
| `lib/data/` | Local and Supabase adapters, configuration |
| `lib/server/` | Public URL, server-side helpers |
| `supabase/migrations/` | `0001`–`0010`: relational target schema, app_states lockdown, auth sessions, grants |
| `tests/` | Node API tests + Playwright E2E |
| `scripts/` | Existing smoke/deploy helpers |
| `docs/` | 22 current docs after purge |

---

## 3. Current features (verified by the 105-test suite)

**Guest:** QR/table-token entry, menu browse/search/categories, Today's Special, item customisation, 10-portion server cap, cart, multi-order session, order tracking with ETA, ready/served confirmations, assistance requests, Wi-Fi panel, feedback + review routing, visit loyalty/stamps/reward redemption, recommendations/add-ons, bill with tip and printable receipt, cash and counter-UPI flows, bakery preorder/pickup.

**Kitchen:** dark high-contrast board, new → preparing → ready workflow, ticket modifiers/notes, target prep time, delay flags, ready-to-serve handoff.

**Admin:** overview, orders, tables + QR toolkit/sheet, menu + CSV import, customers, feedback, analytics, staff, settings; floor/assistance queue; reconciliation and refund controls; business type and fulfilment modes; ordering pause; category CRUD.

**Setup:** 4-step wizard — café details/slug/table count, logo upload, menu CSV import, go-live links/export. This configures the single deployment, not many cafés.

**Auth/security:** HTTP-only signed session cookie, server session records with revocation, scrypt password hashing, rate limiting, role derived from server session, guest mutations bound to browser token, guest snapshots sanitised, Supabase Auth provider with `staff.auth_user_id` mapping, demo-login disabled outside local demo mode, middleware gate for `/admin`, `/kitchen`, `/setup`.

**Payments:** Razorpay Standard Checkout sandbox wiring, server-priced intents, webhook/verify settlement, idempotent single settlement, failed-payment retry, refund ledger logic, GST invoice/PDF generation. **No verified live online payments.**

---

## 4. Design audit

**Strengths**
- Central tokens exist: `tailwind.config.ts` defines brand/ink/surface/accent colours, radii (`card`, `input`), shadows, and four motion keyframes; `app/globals.css` defines CSS variables, focus-visible styles, and a `prefers-reduced-motion` block.
- Kitchen has a dedicated high-contrast palette (`kitchen.bg/card/text/new/preparing/ready/error`).
- Shared primitives exist: `button`, `card`, `badge`, `input`, `dialog`, `switch`, `tabs`; domain components for item modal, loyalty, assistance, Wi-Fi, notifications, review prompt.
- Toast, cart and snapshot providers centralise cross-screen state.

**Gaps found**
- ESLint reports 6 warnings, **0 errors**: four raw `<img>` usages (`app/menu/[restaurantSlug]/page.tsx`, `app/page.tsx`, `app/setup/page.tsx`, `components/layout/admin-shell.tsx`) and two `window.location.href` internal navigations (`app/kitchen/page.tsx`, `components/layout/admin-shell.tsx`).
- No dedicated `skeleton`, `sheet`, `empty-state`, `offline-banner` or `error-retry` component set — Prompt B will need to add these.
- No `safe-area-inset` usage found; cart bar can overlap inputs on notched phones.
- `components/layout/demo-banner.tsx` exists and must be hidden in production builds.
- Per-café accent/logo is stored in the snapshot and applied via `data-brand`, but colours are fixed presets by design; true per-client palettes are not implemented.
- No Lighthouse or axe evidence exists yet at 375/390/430 px or tablet size.

---

## 5. Verification results (2026-12-15)

| Check | Result |
|---|---|
| `npm run typecheck` | **Pass** (after excluding prototype folders) |
| `npm run lint` | **0 errors, 6 warnings** (listed above) |
| `npm test` | **105 pass, 0 fail** in 107.9 s — docs previously said 27; README corrected |
| Prototype folders | 1.9 GB kept, gitignored, excluded from TS/ESLint |
| Docs | 16 old docs deleted, 21 + this audit remain |

Note: Node emits `MODULE_TYPELESS_PACKAGE_JSON` performance warnings for several ESM `.ts` files; harmless but can be fixed later by adding `"type": "module"` to `package.json` (must be regression-tested).

---

## 6. Issues and risks, ranked

**P0 — must fix before any paying pilot**
1. **Single-tenant runtime.** One Worker/process serves one `SUPABASE_RESTAURANT_ID`. There is no tenant provisioning, no tenant switcher, no host/subdomain resolution, and no "create restaurant" path. This blocks the multi-client goal.
2. **Service-role trust boundary.** Supabase migrations revoke browser access to `app_states`; all isolation lives in server code. A missed `restaurant_id` check is a cross-café leak.
3. **Demo residue in production.** `Reset demo data` is exposed on the landing page to signed-in staff and the demo banner component exists. Must be removed/gated for live tenants.
4. **Live payments unverified.** Sandbox only; presenter must not claim online payments are live.

**P1 — before scale**
5. **No per-café domain/tooling.** QR base URL is global env; no custom domain field or DNS/TLS automation. Prompt A addresses this with one Worker per café.
6. **Credential handoff risk.** Provisioning must use generated passwords + forced rotation/invite links, never shared plaintext passwords.
7. **Docs drift.** Several retained docs still describe old counts/state (e.g. `REFERENCE_REPO_AUDIT.md`, `DINELOOP_POST_EXECUTION_AUDIT.md`); they are historical and should be treated as such.
8. **UI warnings and missing states** from §4.

**P2 — later**
9. True single-deployment multi-tenancy (hostname-resolved tenants, membership table, per-tenant RLS) — defer until after paying clients.
10. Gateway refunds, thermal printing, waiter screen, WhatsApp/SMS, photo storage — explicit cut list.
11. `reference-repos/` ZIPs still tracked; remove before handover.

---

## 7. December plan (from the owner’s schedule)

| Dates | Goal |
|---|---|
| Dec 14–16 | Supabase live in Mumbai, migrations pushed, first café provisioned, base Worker deployed |
| Dec 17–19 | Payment safety Batch 1 + **Prompt A** (multi-café tooling) |
| Dec 20–22 | **Prompt B** (premium design pass), CSV import polish, demo data for café/restaurant/bakery |
| Dec 23–25 | Retention v1: reward reveal, “your usual”, streak |
| Dec 26–27 | Real-phone QA on all three cafés; **feature freeze end of Dec 27** |
| Dec 28–30 | Friendly-café pilot, landing page, pitch deck, fix-only |
| Dec 31 | Buffer + go/no-go |

**Cut list if a day slips:** live online payments (test mode only), single-deployment multi-tenancy, gateway refunds, thermal printing, waiter order screen, WhatsApp/SMS, photo storage. Never cut the Dec 26–27 QA days.

### Prompt A — multi-café tooling (scheduled Dec 17–19)
`scripts/new-cafe.mjs --slug --name --type --domain --tables N --owner-email [--dry-run]`, per-café `SESSION_SECRET` via stdin to `wrangler secret put`, `cafes/<slug>.jsonc`, `scripts/list-cafes.mjs`, `scripts/smoke-all.mjs` (20 cycles/café, non-zero on failure), two-tenant isolation tests at adapter and HTTP layers, `docs/ADD_A_CAFE.md`. Local first; no remote action without explicit owner run.

### Prompt B — premium design pass (scheduled Dec 20–22)
Design tokens + shared button/card/chip/sheet, guest sticky header, safe-area cart bar, consistent image ratio/fallbacks, skeleton/empty/offline/error states, remove demo/dev UI in production, 2-metre-readable kitchen board with persisted sound toggle, AA contrast/44px targets/labels/focus, before-after screenshots at 375/390/430 px + 10-inch tablet, Lighthouse mobile and axe results, then typecheck/lint/test/build/e2e.

---

## 8. Next actions

1. Confirm Mumbai Supabase region and push migrations; provision first café row + snapshot.
2. Run Prompt A on Dec 17–19; do **not** run both prompts in one session.
3. Run Prompt B on Dec 20–22; keep selectors stable for tests.
4. Lock demo-reset/demo-banner behind production checks before any handover.
5. Re-run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and Playwright after each phase; record real counts in this audit.
