# TableFlow — Implementation Plan (Phase 1)

Status: Phases 0–8 implemented and accepted as an MVP; Phase 9 (single-deployment café setup toolkit) and Update 2 (order tracking, food images, quantity cap and fixed-palette light/dark mode) are implemented and automatically verified. Supabase credentials are not configured in this environment, so relational persistence, RLS and cross-device Realtime remain design/production work rather than verified runtime behavior. Waiter app changes are on hold pending a separate plan.

## Phase 0 — Repository research and architecture documentation ✅

Completed:
- Inspected five supplied archives; reported missing `nutrixpos/pos` and missing `/references` folder.
- Created `docs/REPOSITORY_RESEARCH.md` and `docs/LICENSE_AUDIT.md`.
- Created `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/ROUTES.md`, `docs/WORKFLOW.md`.

## Phase 1 — Project foundation, design system, demo environment, data model

Tasks:
1. Scaffold Next.js App Router + TypeScript + Tailwind + shadcn/ui + Lucide.
2. Define Tailwind tokens for light interfaces and kitchen dark theme; load Manrope.
3. Create domain types, money helpers, workflow constants, permission matrix.
4. Create SQL schema and RLS migration under `supabase/migrations/`.
5. Implement `DataAdapter`, `SupabaseAdapter` (env-gated), and `LocalDemoAdapter` (server JSON store + polling).
6. Seed The Olive Kitchen demo data and implement `/api/demo/reset`.
7. Build demo entry `/` with role selector and adapter status banner.
8. Create shared layout shells and UI primitives.

Dependencies: Phase 0 docs. Exit criteria: app starts, seed visible via `/api/state`, reset works, no Supabase secrets in client.

## Phase 2 — Admin overview, tables, menu

Tasks:
- `/admin` KPI cards, live orders, table overview, Recharts sales/popular items.
- `/admin/tables` grid, table CRUD, QR generation/download, session view/close.
- `/admin/menu` categories, item CRUD, availability toggle, reusable customization groups.
- API handlers for menu/table mutations with domain validation.

Exit criteria: admin add/edit/hide item and add table are reflected in the shared snapshot.

## Phase 3 — Customer menu, customization, cart, ordering

Tasks:
- `/menu/[restaurantSlug]` branding, search, category nav, item cards, table badge, assistance entry.
- Item modal with required/optional groups, quantity, instructions, live price.
- `/cart` quantity controls, edit customization, remove, totals display.
- `POST /api/orders` with server-side totals and session creation.
- `/orders/[orderId]` tracked timeline.

Exit criteria: a customer can place a valid order without an account or phone number.

## Phase 4 — Kitchen display

Tasks:
- Dark `/kitchen` layout, active/completed filters, order cards with mods/instructions.
- Start preparation and mark ready transitions; timers; optional sound toggle.

Exit criteria: kitchen actions update customer/admin/service snapshots.

## Phase 5 — Waiter dashboard and assistance

Tasks:
- `/service` ready orders, active tables, order details, mark served.
- Assistance request UI on customer side; waiter acknowledge/resolve queue.
- New-order highlight and optional sound.

Exit criteria: ready→served and assistance request→resolved are visible across roles.

## Phase 6 — Billing and mock payment

Tasks:
- `/bill/[orderId]` itemized bill, tax/service/tip, mock UPI success/failure.
- Separate Payment records; payment status surfaced in admin/service.
- Session close rules.

Exit criteria: failed payment never becomes Paid; totals match server calculation.

## Phase 7 — Feedback and analytics

Tasks:
- `/feedback/[orderId]` rating/note/skip; admin feedback filters.
- Analytics from real timestamps and seeded/demo-labelled history.
- Customers, staff, settings screens.

Exit criteria: feedback appears in admin; analytics do not fabricate data from absent fields.

## Phase 8 — Testing, responsiveness, polish

Tests to run:
- Menu opens, table identified, customization/quantity/remove work.
- Order appears in admin/kitchen/service.
- Kitchen start/ready and waiter served update tracking.
- Assistance, payment success/failure, feedback.
- Admin add/edit/hide item, create table, generate QR, reset demo.
- Tenant fields present on all owned entities; no cross-tenant queries.
- Responsive layouts at mobile/tablet/desktop; keyboard navigation and focus states.

Exit criteria: all listed tests pass or failures are explicitly documented with fixes.

## Phase 9 — Single-deployment café setup toolkit ✅

Tasks completed:
- `/setup` wizard for café name, slug, tagline, logo letters, contact details, address, GSTIN and table count.
- `UPDATE_RESTAURANT_PROFILE`, `UPDATE_BRANDING`, `IMPORT_MENU` and `SET_TABLE_COUNT` mutations with owner/manager demo permissions and server-side validation.
- CSV template download, upload/paste, row-level validation preview, replace/merge import, category/customization-group generation and historical-order preservation.
- Browser-side logo resizing and, at the time, deterministic palette extraction; Update 2 supersedes this with one fixed palette and a separate light/dark preference.
- Setup export file for backup/migration; dynamic customer URL, logos and QR tokens use the configured slug.
- `docs/CAFE_SETUP_GUIDE.md` with the CSV specification and production boundaries.

Exit criteria: setup mutations reject customer roles and invalid data; imported menu takes a real order with server-side option pricing; table-count reduction protects active sessions; reset restores the seed. All verified automatically.

## Update 2 — Customer tracking, images, quantity cap and one-palette appearance ✅

Tasks completed:
- Order tracking page with five-step timeline, immutable preparation ETA, live countdown/progress, delay messaging, payment status, item photos/options/notes and links to bill/feedback/menu/assistance.
- Direct tracking entry from the cart confirmation and from the table’s latest order on the guest menu.
- Local SVG food illustrations for all seeded dishes; richer menu cards with prep time, popular badge, explicit Add action and larger detail-modal image.
- CSV **Image URL** column with local path/http(s)/data-URL validation and setup preview thumbnails.
- `MAX_QUANTITY_PER_ITEM = 10` enforced in the domain reducer across all lines for one dish, plus cart/modal clamping and disabled increment controls.
- Fixed palette replaces logo-derived themes; `UPDATE_BRANDING` and snapshot normalisation always restore `FIXED_THEME`.
- Persisted `tf_theme` light/dark mode with pre-hydration script, semantic CSS variables and a toggle on home/banner/admin shell; dark surfaces match the kitchen display.
- Simplified `/setup` steps: details, logo, menu, go live. Logo colour analysis and hex pickers removed.

Exit criteria: all 17 end-to-end tests pass, including ETA persistence, 10-portion rejection (direct and split lines), fixed palette on branding, CSV image validation and static image delivery; production build generates all 17 pages. Full details in `docs/UPDATE_2.md`.

Waiter/table-side ordering is explicitly **on hold** until a separate plan is agreed.

## Build order rationale

The core order workflow is prioritized inside these phases: admin/menu tables are foundational data, then customer ordering, then kitchen/waiter execution, then payment/feedback. Secondary management screens are completed after the loop works.

## Validation performed

- `npm run typecheck` — passed.
- `npm run build` — passed; all 17 pages generated (`/setup` added).
- `node --test tests/*.test.mjs` (the `npm test` script) — 17/17 end-to-end API tests passed. Coverage includes seed integrity and tenant fields, server-side totals, required-option rejection, `New → Preparing → Ready → Served → Closed` with invalid-transition and role-denial checks, simulated payment success/failure, assistance lifecycle, single-per-order feedback, admin menu/table mutations, QR PNG generation and reset, setup permissions/validation/import/table counts, plus Update 2 cases for ETA, the 10-portion cap, fixed palette, CSV image URLs and static food illustrations.
- No reference-repository code was executed or copied.
- **Original MVP user acceptance test: PASSED.** The project owner confirmed hands-on that the MVP works as intended and declared it a success. Full evidence in `docs/MVP_ACCEPTANCE_REPORT.md`.
- **Phase 9 user acceptance: PENDING.** Automated verification passed; hands-on review of the simplified `/setup` and a real café CSV is requested.
- **Update 2 user acceptance: PENDING.** Automated verification passed; hands-on review of order tracking, food imagery, the quantity cap and light/dark mode is requested.

## Remaining production work (not claimed as complete)

- Configure a Supabase project, apply `supabase/migrations/0001_initial.sql` and verify RLS with real staff JWTs.
- Replace demo role cookies with Supabase Auth and a verified staff-membership lookup.
- Replace the JSONB snapshot adapter with relational queries for high-volume tenants.
- Add real payment gateway integration only with explicit consent and compliance review.
- Replace the setup logo data URL with Supabase Storage uploads and per-restaurant asset paths.
- Decide whether multi-café signup, domain mapping and true tenant isolation are needed; Phase 9 configures one deployment, not a public multi-tenant platform.
- Plan the deferred waiter table-side ordering app separately.
