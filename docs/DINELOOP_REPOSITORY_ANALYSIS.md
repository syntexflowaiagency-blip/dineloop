# DineLoop — Reference Repository Analysis

**Date:** 2026-12-09
**Scope:** 16 downloaded repositories in `reference-repos/` (15 unique; one byte-identical duplicate)
**Target codebase:** DineLoop / `tableflow` (`Next.js 15.5`, React 19.1, Tailwind 3.4, Supabase adapter, local JSON adapter)
**Mode:** read-only research. No reference repository and no DineLoop source file was modified, no dependency was installed, and no code was copied into DineLoop.

---

## Verification policy used in this document

1. Every claim below was checked against the actual source tree, manifest, license file or shipped changelog — not against a README feature list.
2. "Maintenance" is stated only when the archive contains evidence (a version and dated CHANGELOG, a dated migration, or a pinned framework version). The archives contain **no `.git` directory**, so commit recency, open issues, release cadence and CVE status are **UNVERIFIED**.
3. Missing license file = **UNVERIFIED license**, which is treated as *not usable for code reuse*.
4. Repositories that could only be assessed at "structure" level (e.g. a Laravel skeleton whose application code lives in a Composer package) are marked as low value rather than assumed complete.
5. DineLoop's own status is taken from the code (`lib/domain/*`, `app/**`, `lib/payments/*`, `supabase/migrations/*`) and cross-checked against `docs/FEATURE_STATUS.md`. Claimed status was not accepted on its own.

**Duplicate handling:** `next-shadcn-dashboard-starter-main.zip` and `next-shadcn-dashboard-starter-main (1).zip` are byte-identical (2,969,345 bytes each). The analysis counts 15 unique repositories.

---

## 1. Executive summary

The reference set is dominated by **full-stack restaurant-ordering demos**, not by reusable libraries. Only four items are genuinely drop-in or near drop-in for DineLoop: `qrcode.react` (ISC), `react-qr-code` (MIT), `EasyQRCodeJS` (MIT), and the two Next.js admin dashboards from which *layout and theming patterns* can be adapted (both MIT).

The most important finding is that **DineLoop already implements most of the seven target requirements at a depth equal to or greater than any reference repository**:

| Requirement | DineLoop reality (verified) | Best external contribution |
|---|---|---|
| Dashboard & theming | Working admin shell, light/dark, fixed brand palette, Recharts analytics, notifications | Theme-switching architecture (`data-theme` + token CSS) and admin shell layout |
| Loyalty | Complete server-side stamp/reward engine with codes, expiry, single-use redemption, payment-gated visits | Stamp-card UI, reward modal, kiosk/public-card UX, RLS policy patterns |
| QR | Server-generated PNG + data URL, all-table toolkit, print sheet, no manual URLs | Client-side QR rendering with logo / SVG / print export |
| Add-on recommendations | **Curated settings IDs only** — no ranking, no pairing, no cart-context logic | Nothing usable; build ranking internally |
| Order tracking | Full lifecycle timeline, ETA, delay, served/received prompts, bill preview | Kitchen-display/table-map UX and Supabase Realtime subscription shape |
| Razorpay payments | Sandbox order + HMAC checkout verify + signed webhook + idempotent event ledger | **No Razorpay code exists in any repository** — official Razorpay docs only |
| Bill & Review | Itemised session bill, tips, cash, receipt, feedback + review link, admin feedback analytics | Form/UX patterns only; DineLoop is ahead of every reference here |

Consequences for the plan:

- **Do not import an ordering application.** Every full-stack demo would replace DineLoop's proven domain model (integer paise, `new → preparing → ready → served → received → closed`, RBAC, idempotent payments) with a weaker one.
- **Reuse at the library level only** (QR rendering), and **adapt at the pattern level** (theme tokens, sidebar shell, stamp card, kitchen display, realtime subscription, receipt layout).
- **Recommendations, Bill & Review and Razorpay must be built internally** on DineLoop's existing abstractions. No repository supplies a recommendation engine, a review system, or a Razorpay integration.
- **License risk is concentrated in `VoucherVault` (GPL-3.0)** and in three repositories with **no license file at all** (`restaurant-management-system`, `maid-cafe`, `cafe-app`). None of those may contribute code.

---

## 2. Repository inventory

| # | Archive | Unique repo | Stack (verified from manifest) | License file | Approx. archive size |
|---|---|---|---|---|---|
| 1 | `cafe-app-main.zip` | cafe-app | Python · PySide6 desktop + FastAPI/SQLAlchemy web, SQLite (`cafe.db`) | **NONE → UNVERIFIED** | 197 KB |
| 2 | `EasyQRCodeJS-master.zip` | EasyQRCodeJS | Pure browser JS QR library (canvas/SVG/table) | MIT | 1.5 MB |
| 3 | `free-nextjs-admin-dashboard-main.zip` | TailAdmin Free Next.js | Next 16.4.6, React 19.3.1, Tailwind v4, `@base-ui/react` | MIT | 9.4 MB |
| 4 | `imeals-master.zip` | imeals | Parse Cloud (Node) + EJS admin; app itself in a git submodule | Apache-2.0 | 3.6 MB |
| 5 | `maid-cafe-master.zip` | maid-cafe | Django 1.x-era admin + separate React kitchen app | **NONE → UNVERIFIED** | 2.2 MB |
| 6 | `next-shadcn-dashboard-starter-main.zip` (+ `(1)`) | Kiranism shadcn dashboard | Next 16.4.6, React 19, Tailwind v4, Clerk, shadcn/ui | MIT | 2.97 MB |
| 7 | `ordering-management-system-main.zip` | ordering-management-system | Laravel 10 + Inertia/Vue 3, Pusher/Echo, spatie permissions | MIT | 7.2 MB |
| 8 | `qr-restaurant-main.zip` | qr-restaurant | MERN + TypeScript, socket.io, Chakra UI, Docker | MIT | 367 KB |
| 9 | `qrcode.react-trunk.zip` | qrcode.react | React QR component (SVG/canvas), bundled `qrcodegen` | ISC | 151 KB |
| 10 | `react-qr-code-master.zip` | react-qr-code | React SVG QR component on `qrcode-generator` | MIT | 914 KB |
| 11 | `restaurant-management-system-main.zip` | restaurant-management-system | FastAPI + SQLAlchemy 2 + asyncpg + Alembic; React/Vite | **NONE → UNVERIFIED** | 940 KB |
| 12 | `restaurant-ordering-saas-main.zip` | restaurant-ordering-saas | Vite React 19 SPA + Supabase, Recharts, `qrcode.react` | MIT | 130 KB |
| 13 | `stampee-main.zip` | stampee | Vite React 18 + Supabase stamp-card SaaS | MIT | 4.9 MB |
| 14 | `TastyIgniter-4.x.zip` | TastyIgniter 4.x | Laravel 13 **skeleton**; features in `tastyigniter/core` package | MIT | 61 KB |
| 15 | `VoucherVault-main.zip` | VoucherVault | Django voucher/coupon vault, Celery, qrcode/treepoem | **GPL-3.0** | 20.9 MB |

Stack compatibility with DineLoop in one line: only #2, #9, #10 are directly compatible (browser/React libraries); #3 and #6 are same-framework but different major versions (Next 16 / Tailwind 4 vs DineLoop Next 15 / Tailwind 3); everything else is a different runtime.

---

## 3. Repository-by-repository analysis

### 3.1 `stampee-main` — digital stamp-card SaaS (MIT)

**Verified implementation**

- `components/LoyaltyCard.tsx` (695 lines) renders the stamp grid, customer name, QR card, history drawer, social links and reward state; it is driven by `Template`/`Transaction` types, not by a POS order.
- `components/StampSlot.tsx` renders one animated stamp slot (`active` prop, dashed inactive border, icon, ARIA label).
- `components/RewardModal.tsx` contains the completion copy array and a Lottie celebration (`lottie-react`, lazy-loaded).
- `components/KioskMode.tsx`, `components/ScanQrDialog.tsx`, `components/CustomerDirectory.tsx`, `components/IssuedCardsPage.tsx` show the staff-side flow: issue card → scan QR → add/remove stamp → redeem.
- `supabase/migration.sql` (30 KB, idempotent) defines `profiles`, `campaigns`, `customers`, `issued_cards`, `transactions`, plus RLS policies and `get_public_card(slug, card_uuid)` RPC. `transactions.type` is constrained to `stamp_add | stamp_remove | redeem | issued`, i.e. an append-only audit trail.
- `services/rewardService.ts` generates reward codes **on the client** from a hard-coded array (`STAMP10`, `COOKIE30`, …). It is a UI stub, not a secure issuance mechanism.

**What is genuinely useful**

- The visual language of the stamp card and the completion modal (DineLoop's `components/customer/loyalty-card.tsx` is functional but visually thin).
- The transaction-ledger idea (`stamp_add`/`stamp_remove`/`redeem`/`issued`) as an audit vocabulary — DineLoop already has an equivalent `loyaltyActivity` ledger, so this is confirmation, not new code.
- RLS patterns that explicitly separate owner vs staff vs public RPC access, including `security definer` search-path hardening in `supabase/legacy-patches/*`.

**Limits / risks**

- Loyalty is **decoupled from orders and payment**. Stamps are manual. DineLoop's payment-gated, session-deduplicated visit recording is strictly better.
- Reward code generation and redemption are client-side; copying that pattern would be a security regression.
- Heavily coupled to Supabase Auth and a marketing-site shell; cannot be dropped into DineLoop.

**Decision:** **ADAPT** — UI composition and RLS policy patterns only. No business logic.

---

### 3.2 `VoucherVault-main` — voucher/coupon vault (GPL-3.0)

**Verified implementation**

- Django app (`myapp/models.py`, `forms.py`, `admin.py`) with `Item` vouchers, expiry dates, value types, logos, barcode/QR codes, reminders via Celery, and a Cloudflare deeplink worker.
- `myapp/management/commands/check_expiration.py` and `create_default_periodic_tasks.py` implement scheduled expiry reminders.
- `CHANGELOG.md` shows `1.32.0` released **2026-11-19** — actively maintained.

**What is genuinely useful**

- The expiry-reminder lifecycle (issue → warn before expiry → expire) and the QR/barcode export layout.
- Confirmation that a single expiry sweep on read + a scheduled job is a sane design; DineLoop's `applyRewardExpiry` already does the read-time sweep.

**Limits / risks**

- **GPL-3.0 is strong copyleft.** Linking or copying code into a proprietary SaaS creates a distribution obligation for the whole combined work. Even "small" copied snippets are unsafe without legal review.
- Django/Celery/Treepoem stack is irrelevant to a Next.js/Supabase product.

**Decision:** **REJECT** for code reuse. Reference the expiry/reminder concept only.

---

### 3.3 `restaurant-ordering-saas-main` — multi-tenant Supabase ordering SPA (MIT)

**Verified implementation**

- `database/setup.sql` defines `restaurants`, `users`, `menu_categories`, `menu_items` (with `sizes JSONB`, `addons JSONB`, `tags[]`, `prep_time_minutes`), `orders` (items as JSONB, statuses `pending/accepted/preparing/ready/completed/cancelled/rejected`, `payment_method`, `payment_status`, `payment_transaction_id`), `notifications`, and RLS policies.
- RLS is present but weak: `"Public can create orders" ON orders FOR INSERT WITH CHECK (TRUE)` allows arbitrary inserts; `admin_users` passwords are hashed but the SPA stores the session in `localStorage` (`src/pages/restaurant/Reports.tsx` reads `JSON.parse(localStorage.getItem("user"))`).
- `src/services/restaurantService.ts` shows the correct Supabase Realtime shape: `supabase.channel('restaurant-orders-<id>').on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: 'restaurant_id=eq.<id>' }, cb)`.
- `src/pages/customer/CustomerMenu.tsx` implements a cart with `selectedSize` and `selectedAddons`, item totals, phone validation and order creation.
- `src/pages/restaurant/Reports.tsx` computes revenue, order count, average order value, top items, daily revenue and order-type distribution with Recharts.
- No bill page and no PDF export exist despite `jsPDF`/`html2canvas` being listed in the README; a grep for `jsPDF|html2canvas|invoice|bill` finds only `taxRate` in `src/config/config.ts`.

**What is genuinely useful**

- The Realtime channel/filter shape if DineLoop ever moves from snapshot polling to Supabase Realtime.
- The `addons JSONB` menu shape as a reference for light-weight add-on groups (DineLoop uses normalized `CustomizationGroup`/`CustomizationOption`, which is stronger).
- The report metric set (revenue, AOV, top items, daily series, order-type mix) as a checklist for DineLoop's `/admin/analytics`.

**Limits / risks**

- Auth is local-storage based; RLS insert policy is open; money is `DECIMAL` in the client and JSONB on the order, which is weaker than DineLoop's integer paise.
- Status model is less granular than DineLoop's; no tips, no cash confirmation, no idempotent webhooks.

**Decision:** **ADAPT** — Realtime subscription pattern and reporting metrics. **REJECT** its auth and pricing model.

---

### 3.4 `restaurant-management-system-main` — FastAPI dining-session system (license UNVERIFIED)

**Verified implementation**

- `src/restaurant_api/models/order.py`: orders belong to `dining_sessions`, status constraint `pending/confirmed/preparing/ready/served/completed/cancelled`, totals stored as `total_price_paisa` (integer minor units).
- `src/restaurant_api/models/bill.py`: **one bill per dining session** (`UniqueConstraint("dining_session_id")`), status `open/paid/confirmed`, `subtotal_paisa`, `total_paisa`.
- `src/restaurant_api/models/dining_session.py`: session `open/closed`, `started_at`, `orderer_token_hash`, `orderer_claimed_at`.
- `src/restaurant_api/router/order_router.py`:
  - `POST /api/tables/{table_id}/orders` validates the table/session and creates orders;
  - the "orderer claim" uses an atomic conditional update (`UPDATE ... WHERE orderer_token_hash IS NULL`) and returns `409` if another guest already claimed ordering — a clean concurrency guard;
  - `GET /api/public/tables/{qr_token}/orders` resolves a table by QR token and returns the **open session's** orders only;
  - admin endpoints are behind `require_admin`/`require_staff`.
- `src/restaurant_api/services/qr.py` is a 14-line PNG generator using `qrcode[pil]`.
- `frontend/src/features/orders/KitchenDashboard.tsx` loads `/api/admin/orders` on mount and after actions — polling, not realtime.

**What is genuinely useful**

- A second opinion on DineLoop's data model: session → multiple orders → one session bill, integer paise, and "public reads are scoped to the open table session". DineLoop already matches or exceeds this.
- The `orderer_token` claim pattern (atomic update + 409) is a good reference if DineLoop adds "one guest is allowed to order for the table".

**Limits / risks**

- **No LICENSE file.** Default copyright applies; no code may be reused.
- No realtime; KitchenDashboard is a simple poll.
- FastAPI/SQLAlchemy stack is not portable to DineLoop.

**Decision:** **REFERENCE** — model and concurrency reasoning only.

---

### 3.5 `qr-restaurant-main` — MERN + socket.io ordering (MIT)

**Verified implementation**

- `server/models/Order.ts`: `tableNumber`, items with `selectedOptions: Map<string,string>` and `specialInstructions`, statuses `pending/in-progress/completed/cancelled`, `paymentStatus pending/paid/cancelled`, `specialRequests[]`.
- `server/controllers/orderController.ts`: `getAllOrders` and `createOrder` are thin Mongoose wrappers; `getAllOrders` silently drops orders whose menu items no longer resolve.
- `server/index.ts`: Express + `socket.io` with `cors({ origin: true, credentials: true })` — permissive CORS is the default for development and is not production-safe.
- `client/src/context/SocketContext.tsx` and `client/src/pages/KitchenDisplay.tsx` implement a real-time kitchen board with tabs, status transitions, sound/toast alerts and order drawers.
- `client/src/pages/TableManagement.tsx` contains a drag-and-drop floor-plan editor with table timers and paid/unpaid indicators.
- `client/src/components/CartDrawer.tsx` posts `totalAmount` from client state; the server does not recompute from menu prices.

**What is genuinely useful**

- Kitchen-display UX: status columns/tabs, per-order age timer, special-request badges, sound-on-new-order behavior.
- Table-management UX: drag positions persisted per table, occupancy timer, active/inactive + paid/unpaid visual states.
- Socket event names and room strategy are a useful reference if DineLoop ever adds a push channel.

**Limits / risks**

- Client-calculated totals, permissive CORS, Mongo schema, four-state order model — all weaker than DineLoop.
- No payments, no bill, no reviews, no loyalty.

**Decision:** **REFERENCE** — UX and socket design; no code import.

---

### 3.6 `ordering-management-system-main` — Laravel/Vue ordering system (MIT)

**Verified implementation**

- Domain events exist: `app/Events/NewOrder.php`, `OrderStatusUpdated.php`, `PendingOrdersNumber.php`; `app/Broadcasting/OrderChannel.php`; Pusher/Echo configuration. This is the cleanest event-driven kitchen notification design in the set.
- `app/Http/Controllers/Admin/*` covers categories, products, orders, roles, settings, users; `spatie/laravel-permission` supplies RBAC.
- `resources/js/pages/Customer/Products/Show.vue` contains a **commented-out** review block (`// const reviews = ...`) and star markup that is never wired to data. There is no review model, controller, migration or route.
- No invoice/receipt/PDF implementation was found in `app/` or `resources/`.
- Stack is Laravel 10 + Inertia/Vue 3 + PHP; not portable.

**What is genuinely useful**

- The event list and channel-per-order design as a conceptual model for a future DineLoop push/realtime layer.
- The admin resource split (categories/products/orders/roles/settings) matches DineLoop's admin navigation and confirms no missing admin surface.

**Limits / risks**

- PHP runtime; no review or billing feature to copy.
- `_ide_helper.php` and `_ide_helper_models.php` inflate the tree and are not source.

**Decision:** **REFERENCE** — architecture only.

---

### 3.7 `free-nextjs-admin-dashboard-main` — TailAdmin Free (MIT)

**Verified implementation**

- `src/layout/app-layout/sidebar/index.tsx` plus `sidebar-header.tsx`, `sidebar-menu-item.tsx`, `sidebar-submenu-item.tsx`, `sidebar-nav-group.tsx`, `sidebar-widget.tsx` implement a collapsible desktop sidebar with mobile drawer, nested groups and an active-route state.
- `src/layout/app-layout/header/index.tsx`, `src/layout/header/notification-dropdown/index.tsx`, `src/layout/header/user-dropdown/index.tsx` implement the top bar with a notification dropdown and user menu.
- `src/context/theme-context.tsx` implements `light | dark | auto`, persists to `localStorage`, listens to `prefers-color-scheme` and toggles the `dark` class on `<html>`.
- `src/components/common/theme-toggler.tsx` is the button; `src/layout/header/theme-toggler/index.tsx` is the header variant.
- Dashboard widgets: metric cards, monthly sales chart, statistics chart, recent orders, demographic card, tables, forms, calendar, profile.

**What is genuinely useful**

- Sidebar/header/mobile-drawer composition and notification dropdown as a visual upgrade path for `components/layout/admin-shell.tsx`.
- The `auto` theme mode (follow OS) — DineLoop currently only toggles light/dark manually.

**Limits / risks**

- Next **16.4.6** + React 19.3.1 + **Tailwind v4** + `@base-ui/react`; DineLoop is Next 15.5 + Tailwind 3 + Radix. Components are not drop-in.
- It is a demo dashboard: no auth, no data layer, no RLS, no domain logic. Only presentational value.
- Large tree (9.4 MB) with locale scaffolding and demo pages; cherry-picking is required.

**Decision:** **ADAPT** — layout, sidebar behavior, `auto` theme mode. Not a dependency.

---

### 3.8 `next-shadcn-dashboard-starter-main` — Kiranism starter (MIT)

**Verified implementation**

- Theme system: `src/styles/themes/*.css` contains ten complete token sets (`astro-vista`, `claude`, `discord`, `light-green`, `mono`, `notebook`, `supabase`, `vercel`, `whatsapp`, `zen`); `src/components/themes/theme.config.ts` lists them; `active-theme.tsx` applies a `data-theme` attribute on `<html>` and persists a cookie; `theme-selector.tsx` switches instantly; `theme-mode-toggle.tsx` + `theme-provider.tsx` wrap `next-themes` for light/dark/system.
- `src/features/settings/components/appearance-settings.tsx` renders live theme swatches, a radio theme picker and a light/dark/system picker; changes apply immediately with nothing to save.
- Admin layout: `src/components/layout/app-sidebar.tsx`, `header.tsx`, `page-container.tsx`, `sidebar-toggle.tsx`, `user-nav.tsx`.
- Data table toolkit: `src/components/data-table/*` (toolbar, faceted filter, date filter, slider filter, pagination, view options, skeleton, column header) and `src/lib/data-table-*.ts`.
- Auth is Clerk, with multi-tenant organization handling; many feature modules (AI chat, kanban, forms) are demo code.

**What is genuinely useful**

- The **only credible multi-theme architecture in the set**: tokens as CSS variables, `data-theme` on the root, instant switching, cookie persistence, and a settings UI. This is the best reference if DineLoop ever wants per-café brand themes instead of its single fixed palette.
- `appearance-settings.tsx` is a good model for a "brand & appearance" settings card.
- Data-table filters/pagination are a reference for `/admin/orders` and `/admin/customers` if those tables grow.
- `docs/themes.md` documents how to add a theme.

**Limits / risks**

- Next 16 / Tailwind 4 / Clerk; not drop-in.
- Theme CSS uses the shadcn token vocabulary (`--primary`, `--background`, `--radius`, fonts), which does not match DineLoop's `--tf-*` tokens. Adaptation is a token-mapping job, not a copy.
- Clerk cannot be adopted without replacing DineLoop's own staff auth, which would violate the "preserve auth" constraint.

**Decision:** **ADAPT** — theme tokens, `data-theme` switching, appearance settings UI. **REJECT** Clerk.

---

### 3.9 `maid-cafe-master` — Django café admin + React kitchen (license UNVERIFIED)

**Verified implementation**

- `admin/cafe/models.py`: `Table(number,label)`, `Menu(item,description,available,price via djmoney MoneyField)`, `Order(client,table,paid,start_at,end_at)`, `Request(maid,table,order,start_at,end_at,menus M2M through RequestMenu,finish,additional_info)`.
- Migrations run from `0001_initial` to `0017_auto_20200514_0026`; the last migration date is **2020-05-14**, indicating the project has been stale for years.
- Separate `kitchen` and `maid` React apps (not inspected in depth) talk to the Django REST API.
- `Request` is effectively a service/assistance ticket with an assigned staff member — conceptually close to DineLoop's assistance requests, but no escalation, no dedupe, no notification model.

**What is genuinely useful**

- Minimal confirmation that table + order + assistance-ticket + bill entities are the right core.
- Nothing that DineLoop does not already model better.

**Limits / risks**

- **No LICENSE file**, stale (2020), Django 1.x-era static assets and jQuery/Bower dependencies, `MoneyField` instead of integer paise.
- No tests of substance.

**Decision:** **REJECT**.

---

### 3.10 `cafe-app-main` — Python desktop + web café POS (license UNVERIFIED)

**Verified implementation**

- Clean-ish layered Python: `domain/entities/{order,order_item,product,table}.py`, `domain/value_objects/money.py`, `domain/repositories/*`, `Infrastructure/database/*`, `application/*_service.py`, `ui/*` (PySide6), `web/api.py`.
- `Infrastructure/printer/receipt_printer.py` builds a plain-text receipt (header, order info, items, totals, footer) and prints it on Windows via `win32print` in RAW mode.
- `domain/entities/order.py` enforces invariants (cannot add/remove/change a closed order; discount cannot exceed total) and uses a `Money` value object.
- Ships a committed SQLite database (`cafe.db`), Persian UI strings, and no automated test suite.

**What is genuinely useful**

- Receipt text layout (line width, header/footer, totals block) as a design reference for a thermal-printer variant of DineLoop's printable bill.
- `Money` value object and order invariants as a sanity check — DineLoop already uses integer paise and reducer guards.

**Limits / risks**

- **No LICENSE file**; desktop/PySide6/win32print stack; committed database; no tests.
- Printing is Windows-only and blocks the UI thread.

**Decision:** **REJECT** (reference the receipt format conceptually only).

---

### 3.11 `imeals-master` — Parse Cloud meal app (Apache-2.0)

**Verified implementation**

- Only `cloud/` (Parse Cloud Code: `app.js`, `main.js`, `models.js`, `controllers/{admin,api,default}.js`, EJS admin/front views) is present; `.gitmodules` points to the actual client app, which is **not in the archive**.
- No restaurant ordering lifecycle, no QR, no payments, no loyalty, no recommendations.
- `CHANGELOG.md` exists but the architecture is Parse-specific and partially missing.

**What is genuinely useful**

- Very little. The `models.js` and `api.js` show a basic user/meal data model, not a restaurant workflow.

**Limits / risks**

- Incomplete download (submodule omitted); Parse platform is deprecated for new projects; no overlap with DineLoop's requirements.

**Decision:** **REJECT**.

---

### 3.12 `TastyIgniter-4.x` — Laravel skeleton (MIT)

**Verified implementation**

- `composer.json` requires `tastyigniter/core: ^4.4` and `laravel/framework: ^13.0`. The archive contains only the Laravel application skeleton (`app/Http/Kernel.php`, `app/Models/User.php`, providers, config, `artisan`, `.github` workflows) — the ordering/menu/reservation/admin features live inside the Composer package and are **not in the download**.
- No migrations, models, controllers or views for restaurant features are present.

**What is genuinely useful**

- The MIT license and the fact that TastyIgniter is a mature restaurant platform — but this download cannot support any code-level claim.

**Limits / risks**

- Evaluating it requires fetching `tastyigniter/core` from a private Composer repository; the archive is not a feature source.

**Decision:** **REJECT** (for this analysis; would need a different artifact to assess).

---

### 3.13 `qrcode.react-trunk` — React QR component (ISC)

**Verified implementation**

- `src/index.tsx` (592 lines) exports `QRCodeSVG` and `QRCodeCanvas`; imports a vendored `./third-party/qrcodegen`; supports `value`, `size`, `level` (`L/M/Q/H`), `bgColor`, `fgColor`, `marginSize`, `minVersion`, `title`, `imageSettings` (src/height/width/excavate/crossOrigin/opacity), `boostLevel`.
- `package.json` peer range includes React 19; `CHANGELOG.md` shows `4.2.0` on **2024-12-11** (added React 19 peer support).
- License: **ISC** (bundled `qrcodegen` is MIT).

**What is genuinely useful**

- If DineLoop needs a **client-side** QR preview, logo-embedded table cards, or SVG export inside React, this is the lowest-risk dependency in the whole set.
- `imageSettings.excavate` is a clean way to put a café logo in the center without breaking error correction.

**Limits / risks**

- DineLoop already generates PNG server-side with the `qrcode` package (`app/api/tables/[id]/qr/route.ts`, `app/api/tables/qr/route.ts`). Adding a second QR encoder is only justified for interactive client rendering; otherwise it is duplication.
- No print-sheet/layout features; you build those.

**Decision:** **REUSE** (conditional on a real client-side need; otherwise keep the server `qrcode` package).

---

### 3.14 `react-qr-code-master` — React SVG QR component (MIT)

**Verified implementation**

- `src/index.js` is a small `forwardRef` component: creates `qrcode(0, level)`, `addData`, `make`, maps modules to an SVG path in `src/QRCodeSvg`.
- Props: `bgColor`, `fgColor`, `level` (default `L`), `size` (default 256), `value`; uses `TextEncoder` for bytes.
- `CHANGELOG.md` shows `2.2.0` on **2026-06-09** and frequent releases through 2025–2026 — the most recently maintained QR option.

**What is genuinely useful**

- Minimal, SVG-only, no canvas, easy to style and print; a good fit for a print-ready table-card sheet.
- No logo support (unlike `qrcode.react`).

**Limits / risks**

- Fewer features than `qrcode.react`; no image embedding; `level` defaults to `L` (lower resilience — should be set explicitly).

**Decision:** **REFERENCE / alternative REUSE** — pick either this or `qrcode.react`, not both.

---

### 3.15 `EasyQRCodeJS-master` — browser QR library (MIT)

**Verified implementation**

- Pure DOM JavaScript library (`easyqrcodejs 4.6.2`). Supports Canvas, SVG and Table drawing, logo, background image, title, dot styles, color gradients and binary (HEX) data; exposes download in the browser; explicitly documents Angular/Vue/React/Next/Svelte usage.
- No React wrapper; it manipulates a DOM element.

**What is genuinely useful**

- The strongest **print/marketing QR** feature set in the set: title text under the QR, logo, styled dots, SVG output, browser download.
- Good reference for a future "branded table card" generator.

**Limits / risks**

- DOM-only, imperative API, 1.5 MB repo; integrating into React requires a ref/effect wrapper and careful SSR avoidance.
- DineLoop's current server-side PNG is simpler and already produces printable output; adopting this is a UX decision, not a necessity.

**Decision:** **REFERENCE** — evaluate only if branded/logo QR cards become a requirement.

---

## 4. Useful components and exact paths

Paths are relative to each repository root.

| Requirement | Repository | Exact files worth studying | Why |
|---|---|---|---|
| Dashboard layout | `free-nextjs-admin-dashboard-main` | `src/layout/app-layout/sidebar/index.tsx`, `sidebar-menu-item.tsx`, `sidebar-submenu-item.tsx`, `sidebar-header.tsx`, `src/layout/app-layout/header/index.tsx`, `src/layout/header/notification-dropdown/index.tsx` | Collapsible sidebar, mobile drawer, nested nav, notification menu |
| Dashboard layout | `next-shadcn-dashboard-starter-main` | `src/components/layout/app-sidebar.tsx`, `header.tsx`, `page-container.tsx`, `sidebar-toggle.tsx`, `user-nav.tsx` | shadcn `SidebarProvider` composition and page shell |
| Theming | `next-shadcn-dashboard-starter-main` | `src/styles/themes/*.css`, `src/components/themes/theme.config.ts`, `active-theme.tsx`, `theme-selector.tsx`, `theme-mode-toggle.tsx`, `theme-provider.tsx`, `src/features/settings/components/appearance-settings.tsx`, `docs/themes.md` | Full multi-theme token system with instant switch and cookie persistence |
| Theming | `free-nextjs-admin-dashboard-main` | `src/context/theme-context.tsx`, `src/components/common/theme-toggler.tsx`, `src/layout/header/theme-toggler/index.tsx` | `light / dark / auto` with OS preference listener |
| Data tables | `next-shadcn-dashboard-starter-main` | `src/components/data-table/data-table.tsx`, `data-table-toolbar.tsx`, `data-table-faceted-filter.tsx`, `data-table-date-filter.tsx`, `data-table-pagination.tsx`, `src/lib/data-table-*.ts` | Filtering/sorting/pagination patterns for orders/customers |
| Loyalty UI | `stampee-main` | `components/LoyaltyCard.tsx`, `components/StampSlot.tsx`, `components/RewardModal.tsx`, `components/KioskMode.tsx`, `components/ScanQrDialog.tsx`, `components/CustomerDirectory.tsx` | Stamp grid, reward celebration, staff issue/redeem flow |
| Loyalty schema/RLS | `stampee-main` | `supabase/migration.sql` (tables `profiles`, `campaigns`, `customers`, `issued_cards`, `transactions`; `get_public_card` RPC), `supabase/legacy-patches/*.sql` | Owner/staff/public policy split and `security definer` hardening |
| Loyalty ledger idea | `stampee-main` | `supabase/migration.sql` (`transactions.type` check constraint) | Audit vocabulary for stamp add/remove/redeem/issue |
| QR component | `qrcode.react-trunk` | `src/index.tsx` (`QRCodeSVG`, `QRCodeCanvas`, `imageSettings`), `src/third-party/qrcodegen` | Logo embed, SVG/canvas, React 19 peer |
| QR component | `react-qr-code-master` | `src/index.js`, `src/QRCodeSvg.js` | Minimal SVG QR |
| QR styling/export | `EasyQRCodeJS-master` | `readme.md` (options/methods), `src/easy.qrcode.js` | Title, logo, dot styles, SVG/table output, browser download |
| QR backend | `restaurant-management-system-main` | `src/restaurant_api/services/qr.py` | Minimal server PNG generator (reference) |
| Table sessions / bill model | `restaurant-management-system-main` | `src/restaurant_api/models/dining_session.py`, `bill.py`, `order.py` | One open session → many orders → one bill; integer paise |
| Public table reads / orderer claim | `restaurant-management-system-main` | `src/restaurant_api/router/order_router.py` | QR-token scoping and atomic `orderer_token` claim |
| Kitchen UX | `qr-restaurant-main` | `client/src/pages/KitchenDisplay.tsx`, `client/src/context/SocketContext.tsx`, `server/index.ts` | Status tabs, age timers, special requests, socket rooms |
| Floor plan / table UX | `qr-restaurant-main` | `client/src/pages/TableManagement.tsx` | Drag-and-drop table positions, occupancy timers, paid/unpaid |
| Cart with add-ons | `restaurant-ordering-saas-main` | `src/pages/customer/CustomerMenu.tsx` | `selectedAddons` + size selection and line totals |
| Realtime subscription | `restaurant-ordering-saas-main` | `src/services/restaurantService.ts` | Supabase `postgres_changes` channel with tenant filter |
| Reports/analytics | `restaurant-ordering-saas-main` | `src/pages/restaurant/Reports.tsx` | Revenue, AOV, top items, daily series, order-type mix |
| Event-driven kitchen | `ordering-management-system-main` | `app/Events/NewOrder.php`, `OrderStatusUpdated.php`, `PendingOrdersNumber.php`, `app/Broadcasting/OrderChannel.php` | Domain-event and broadcast-channel model |
| Receipt layout | `cafe-app-main` | `Infrastructure/printer/receipt_printer.py` | Plain-text thermal receipt layout (reference only; no license) |
| Menu/order/add-on JSON shape | `restaurant-ordering-saas-main` | `database/setup.sql` (`menu_items.sizes/addons`, `orders.items`) | Lightweight add-on representation to compare against DineLoop's normalized groups |
| Voucher expiry | `VoucherVault-main` | `myapp/management/commands/check_expiration.py`, `myapp/models.py` | Expiry sweep/reminder concept (GPL — concept only) |

---

## 5. License and maintenance assessment

### 5.1 Licenses (verified from license files)

| Repository | License | Reuse position |
|---|---|---|
| `stampee-main` | MIT | Allowed with attribution; adapt UI/patterns |
| `restaurant-ordering-saas-main` | MIT | Allowed; adapt patterns |
| `restaurant-management-system-main` | **No license file** | **UNVERIFIED — do not reuse code** |
| `qr-restaurant-main` | MIT | Allowed; reference/adapt |
| `ordering-management-system-main` | MIT | Allowed; reference only |
| `free-nextjs-admin-dashboard-main` | MIT | Allowed; adapt layout |
| `next-shadcn-dashboard-starter-main` | MIT | Allowed; adapt theme system |
| `maid-cafe-master` | **No license file** | **UNVERIFIED — do not reuse code** |
| `cafe-app-main` | **No license file** | **UNVERIFIED — do not reuse code** |
| `imeals-master` | Apache-2.0 | Allowed with NOTICE obligations; no value |
| `TastyIgniter-4.x` | MIT | Allowed; skeleton only |
| `qrcode.react-trunk` | ISC (bundled MIT) | **Reuse allowed** |
| `react-qr-code-master` | MIT | **Reuse allowed** |
| `EasyQRCodeJS-master` | MIT | Reference/reuse allowed |
| `VoucherVault-main` | **GPL-3.0** | **Copyleft — reject for code reuse** |

### 5.2 Maintenance signals (only what the archive proves)

| Repository | Evidence | Assessment |
|---|---|---|
| `qrcode.react` | `CHANGELOG` 4.2.0 dated 2024-12-11; React 19 peers | Maintained; ~2 years since last listed release (as of 2026-12) |
| `react-qr-code` | `CHANGELOG` 2.2.0 dated 2026-06-09; releases through 2026 | Actively maintained |
| `VoucherVault` | `CHANGELOG` 1.32.0 dated 2026-11-19 | Actively maintained (but GPL) |
| `EasyQRCodeJS` | manifest `easyqrcodejs 4.6.2`; no dated changelog in archive | Version known; recency **UNVERIFIED** |
| `free-nextjs-admin-dashboard` | manifest `2.5.2`; Next 16.4.6 / React 19.3.1 pins | Recent major versions, but no commit history |
| `next-shadcn-dashboard-starter` | Next 16.4.6 / Tailwind v4 pins; extensive docs | Recent majors; commit recency **UNVERIFIED** |
| `maid-cafe` | last migration `0017_auto_20200514_0026` (2020) | Stale |
| `restaurant-management-system` | SQLAlchemy 2.x + Alembic; no changelog | Modern stack, recency **UNVERIFIED** |
| `stampee` | React 18 + Supabase; no dated changelog | Recency **UNVERIFIED** |
| `restaurant-ordering-saas` | React 19 + Vite; no changelog | Recency **UNVERIFIED** |
| `qr-restaurant` | React 18-era CRA/Chakra; Docker | Recency **UNVERIFIED** |
| `ordering-management-system` | Laravel 10 + Vue 3; no changelog | Recency **UNVERIFIED** |
| `imeals` | Parse Cloud; submodule missing | Incomplete |
| `TastyIgniter` | Laravel 13 skeleton, core in Composer | Artifact incomplete for assessment |
| `cafe-app` | PySide6 + committed `cafe.db`; no changelog | Recency **UNVERIFIED** |

### 5.3 License rules applied to this plan

1. **MIT/ISC/Apache-2.0** repositories may contribute *patterns and small adapted fragments* with attribution and a NOTICE update.
2. **No-license repositories may not contribute code at all** — not even short snippets. They are read-only architecture references.
3. **GPL-3.0 `VoucherVault` is excluded from code reuse.** Any similarity to its implementation must be independently derived from the requirement, not from its source.
4. **No license header may be stripped** from an adapted fragment, and DineLoop must add a `THIRD_PARTY_NOTICES.md` entry for anything actually copied/adapted.
5. Because no code is copied in this phase, no license obligation is created today.

---

## 6. Compatibility matrix

### 6.1 Master comparison table

| Repository | Relevant feature | Useful files | Compatibility | License | Maintenance | Decision |
|---|---|---|---|---|---|---|
| `stampee-main` | Loyalty stamp card, reward modal, staff issue/redeem, RLS policies | `components/LoyaltyCard.tsx`, `StampSlot.tsx`, `RewardModal.tsx`, `KioskMode.tsx`, `supabase/migration.sql` | Low code compatibility (Vite SPA + Supabase Auth); high pattern compatibility | MIT | UNVERIFIED (no git/dated changelog) | **ADAPT** |
| `VoucherVault-main` | Voucher expiry, QR/barcode, reminders | `myapp/models.py`, `myapp/management/commands/check_expiration.py` | None (Django/Celery) | **GPL-3.0** | Active (1.32.0, 2026-11-19) | **REJECT** |
| `restaurant-ordering-saas-main` | Supabase Realtime, cart add-ons, reports | `src/services/restaurantService.ts`, `src/pages/customer/CustomerMenu.tsx`, `src/pages/restaurant/Reports.tsx`, `database/setup.sql` | Medium (React + Supabase, but Vite and different schema) | MIT | UNVERIFIED | **ADAPT** |
| `restaurant-management-system-main` | Session/order/bill model, QR token, orderer claim | `src/restaurant_api/models/{dining_session,bill,order}.py`, `router/order_router.py`, `services/qr.py` | Low (Python/FastAPI); high model similarity | **NONE → UNVERIFIED** | Modern stack, recency UNVERIFIED | **REFERENCE** |
| `qr-restaurant-main` | Kitchen display, floor plan, socket realtime | `client/src/pages/KitchenDisplay.tsx`, `TableManagement.tsx`, `client/src/context/SocketContext.tsx`, `server/index.ts` | Low (MERN + socket.io); medium UX compatibility | MIT | UNVERIFIED | **REFERENCE** |
| `ordering-management-system-main` | Event-driven kitchen notifications, RBAC resources | `app/Events/*.php`, `app/Broadcasting/OrderChannel.php`, `app/Http/Controllers/Admin/*` | None (Laravel/PHP) | MIT | UNVERIFIED | **REFERENCE** |
| `free-nextjs-admin-dashboard-main` | Admin shell, sidebar, notification dropdown, light/dark/auto | `src/layout/app-layout/sidebar/*`, `src/layout/app-layout/header/index.tsx`, `src/context/theme-context.tsx` | Medium (Next 16 + Tailwind 4 vs Next 15 + Tailwind 3) | MIT | Recent majors, recency UNVERIFIED | **ADAPT** |
| `next-shadcn-dashboard-starter-main` | Multi-theme tokens, instant theme switch, appearance settings, data table | `src/styles/themes/*.css`, `src/components/themes/*`, `src/features/settings/components/appearance-settings.tsx`, `src/components/data-table/*` | Medium (Next 16 + Tailwind 4 + Clerk) | MIT | Recent majors, recency UNVERIFIED | **ADAPT** |
| `maid-cafe-master` | Table/order/assistance/bill entities | `admin/cafe/models.py` | None (Django 1.x era) | **NONE → UNVERIFIED** | Stale (2020 migrations) | **REJECT** |
| `cafe-app-main` | Thermal receipt text layout, Money/order invariants | `Infrastructure/printer/receipt_printer.py`, `domain/entities/order.py` | None (PySide6/desktop) | **NONE → UNVERIFIED** | UNVERIFIED | **REJECT** |
| `imeals-master` | Basic meal/user model only | `cloud/models.js`, `cloud/controllers/api.js` | None (Parse Cloud); incomplete | Apache-2.0 | Incomplete artifact | **REJECT** |
| `TastyIgniter-4.x` | None available in archive | `composer.json` only | None (skeleton) | MIT | Core not downloaded | **REJECT** |
| `qrcode.react-trunk` | React SVG/canvas QR with logo | `src/index.tsx`, `src/third-party/qrcodegen` | **High** (React 19 peer, SVG) | ISC | 4.2.0 (2024-12-11) | **REUSE** (conditional) |
| `react-qr-code-master` | Minimal React SVG QR | `src/index.js`, `src/QRCodeSvg.js` | **High** (React) | MIT | Active (2.2.0, 2026-06-09) | **REUSE** (alternative) |
| `EasyQRCodeJS-master` | Branded QR with title/logo, print/download | `readme.md`, `src/easy.qrcode.js` | Medium (DOM-only, SSR wrapper needed) | MIT | Version 4.6.2, recency UNVERIFIED | **REFERENCE** |

### 6.2 Runtime compatibility detail

| Area | DineLoop | Reference | Verdict |
|---|---|---|---|
| Framework | Next 15.5 App Router, React 19.1 | Next 16.4 (both dashboards) | Same family, different major — copy patterns, not files |
| Styling | Tailwind 3.4 + `--tf-*` CSS variables + Radix | Tailwind 4 + shadcn tokens / `@base-ui` | Token mapping required; no shared build config |
| Data | JSONB snapshot + optional Supabase adapter, integer paise | Supabase tables / Mongo / Postgres / Django ORM | DineLoop's domain layer is the source of truth |
| Auth | Server-managed HMAC session + scrypt + RBAC | Clerk / localStorage / Django admin / Laravel spatie | Do not import any auth |
| Payments | Razorpay sandbox + local simulator + event ledger | None | Build internally from official docs |
| Realtime | Snapshot refresh + notifications | Supabase channels / socket.io / Pusher | Pattern reference only |
| QR | Server `qrcode` PNG + data URL | React SVG/canvas libraries | Reuse only if client-side need appears |
| Domain model | 6-state order, session bill, loyalty rewards | 4–7 states, simpler bills | DineLoop is ahead |

---

## 7. Gap analysis (requirement → DineLoop today → target)

Status vocabulary: **Works / Partial / Broken / Missing / Improve / Build internally**.

### 7.1 Dashboard & theming

**Current (verified):** `components/layout/admin-shell.tsx` (responsive header, 10-item nav, badges, notification bell, role badge, sign-out), `components/layout/theme-toggle.tsx` (manual light/dark), `app/globals.css` (single fixed palette via `--tf-*`), `app/admin/page.tsx` (Recharts revenue chart, metrics, live queues), `app/admin/analytics/page.tsx`, `app/admin/settings/page.tsx`, `app/setup/page.tsx` (logo upload + `FIXED_THEME`). Brand colour is stored in `restaurant.theme` and used for QR and Razorpay modal theme, but the UI palette does **not** consume it.

**Gap:** one palette forced for every café; no `auto` mode; no per-café theme selection; sidebar is a simple list with no groups/collapse; theme state is a boolean in the snapshot provider (not persisted per device beyond that).

**Classification:** **Works — Improve.**

### 7.2 Loyalty

**Current (verified):** `lib/domain/operations.ts` (`recordLoyaltyVisit`, dedupe by session, `applyRewardExpiry`, `loyaltyVisitCount/RedemptionCount/RewardsFor`), `lib/domain/reducer.ts` (`IDENTIFY_LOYALTY`, `REDEEM_LOYALTY_REWARD`, reward code `LF-XXXXXX`, menu-item/table override), `components/customer/loyalty-card.tsx`, `app/bill/[orderId]/page.tsx` (renders card after payment), `app/api/mutations/route.ts`, `supabase/migrations/0004_integrated_lifecycle.sql` (`loyalty_activity`, `loyalty_rewards`), `supabase/migrations/0005_...sql` (complimentary ticket linkage). Payment-gated via `recordLoyaltyVisit` called only on closed+paid orders.

**Gap:** visual richness only (stamp grid is simple), no staff-facing "scan card" surface, no kiosk/public card page, no per-visit history UI for the guest, no campaign/theming per card.

**Classification:** **Works — Improve (UX), keep domain.**

### 7.3 QR

**Current (verified):** `app/api/tables/[id]/qr/route.ts` (tenant-scoped, owner/manager only, PNG/DataURL, brand colour, `?download=1`), `app/api/tables/qr/route.ts` (all tables → URL + data URL), `app/admin/tables/page.tsx` (toolkit dialog, print sheet, CSV, test-scan copy), `qrcode` dependency. No camera scanner.

**Gap:** no branded/logo QR, no vector (SVG) export, no per-table card template, no bulk ZIP, no scanner for staff redemption.

**Classification:** **Works — Improve.**

### 7.4 Add-on recommendations

**Current (verified):** `lib/domain/types.ts` `SpecialsSettings { featuredMenuItemId, todaySpecialMenuItemId, todaySpecialLabel, recommendationMenuItemIds, addOnMenuItemIds }`; `lib/domain/settings.ts` validates IDs against the menu; `components/customer/specials-strip.tsx` renders up to 4 available items; used in `app/menu/[restaurantSlug]/page.tsx` and `app/cart/page.tsx`. There is **no** ranking, pairing, cart-context, co-occurrence, or item-level add-on attachment anywhere in DineLoop.

**Gap:** entirely manual curation; same strip on every visit/cart; no "goes well with", no "frequently ordered together", no acceptance/decline telemetry.

**Classification:** **Partial — Build internally (ranking), keep curation UI.**

### 7.5 Order tracking

**Current (verified):** `app/orders/[orderId]/page.tsx` (timeline new→preparing→ready→received→closed, ETA via `lib/domain/eta.ts`, delay copy, multi-order switcher, session bill preview, assistance panel, loyalty card, served/received prompts), `components/customer/{ready-notification,served-notification,assistance-panel}.tsx`, `lib/domain/operations.ts` automations, `/admin/orders` and `/kitchen`.

**Gap:** refresh/poll rather than push; no live push channel; tracking page is long on small screens; no map/visual table context.

**Classification:** **Works — Improve (realtime + density).**

### 7.6 Razorpay payments

**Current (verified):** `lib/payments/gateway.ts` (Razorpay Standard Checkout order creation, refuses non-`rzp_test_` keys, HMAC checkout verify, webhook verify with timing-safe compare), `lib/payments/process.ts` (`processPaymentWebhook`, amount check, intent lookup), `app/api/payments/{intent,verify,webhook,cancel,simulate}/route.ts`, `app/bill/[orderId]/page.tsx` (checkout.js loader, resume/cancel/dismiss handling), `lib/domain/reducer.ts` (`processedEventIds` idempotency ledger), `supabase/migrations/0004` (`payment_intents`), `app/api/sessions/[id]/bill/route.ts`.

**Gap:** sandbox-only by design; network call to Razorpay never exercised (no credentials); no live-mode switch, no refunds, no reconciliation job, no saved payment methods, no webhook replay tooling; verification of the Supabase persistence path is unproven.

**Classification:** **Works (sandbox) — Improve/Harden; no external repo can help.**

### 7.7 Bill & Review

**Current (verified):** `app/bill/[orderId]/page.tsx` (session/order bill, itemised, tips, Razorpay/simulator/cash, receipt, print CSS, review prompt, loyalty card), `app/api/sessions/[id]/bill/route.ts`, `app/api/orders/[id]/bill/route.ts`, `lib/domain/rules.ts` (`buildBillPreview`, `sessionBill`, `orderBill`), `app/feedback/[orderId]/page.tsx` (1–5 stars, optional note, review link for ≥4, one per order), `app/admin/feedback/page.tsx` (average, distribution, filters), `components/customer/review-prompt.tsx`, `CREATE_FEEDBACK` in `lib/domain/reducer.ts`.

**Gap:** Bill and Review are two routes, not one journey; no PDF/invoice download (print only); no GST breakdown line items beyond text; no feedback reply/acknowledgement; no review moderation; no post-visit email/SMS (no delivery channel at all).

**Classification:** **Works — Improve (unify journey, export).**

### 7.8 Cross-cutting gaps that affect all seven

| Gap | Evidence | Impact |
|---|---|---|
| Supabase runtime unverified | `lib/data/supabase-adapter.ts` reads/writes `app_states` only; no credentials; migrations 0002–0005 "implemented, not applied" | Relational schema and RLS are unproven; must be validated before any feature leans on it |
| Lint warnings only | `npm run lint` (ESLint 9 + `eslint.config.mjs`) currently reports **0 errors, 16 warnings** (unused vars, anonymous default export) | Warnings are not yet a CI gate; keep a warning ceiling so new ones are visible |
| File-backed identity store | `lib/auth/session-store.ts` | Multi-instance deployment needs Supabase Auth or a shared store |
| No push channel | `docs/FEATURE_STATUS.md` "Browser push — Planned" | Tracking is refresh-based |
| No recommendation telemetry | No event/analytics model for impressions/accepts | Ranking cannot be evaluated |
| No third-party notices file | No `THIRD_PARTY_NOTICES.md` found | Required before any adapted code is merged |

---

## 8. Recommended approach per requirement

Guiding rule: **preserve the existing domain model, APIs, permissions, auth and order workflow.** Every recommendation below is additive and behind existing abstractions.

### 8.1 Dashboard & theming — **Improve internally, adapt next-shadcn**

- Keep `AdminShell`, nav, RBAC and Recharts. Do not replace with TailAdmin/Kiranism.
- Adopt a *theme descriptor* (`themeId`) on the restaurant and a `data-theme` attribute on `<html>`; map a small set of palettes to DineLoop's `--tf-*` tokens. Reference: `next-shadcn-dashboard-starter-main/src/components/themes/active-theme.tsx` + `src/styles/themes/*.css`.
- Add `auto` (system) mode and persist mode in `localStorage`/cookie. Reference: `free-nextjs-admin-dashboard-main/src/context/theme-context.tsx`.
- Upgrade the sidebar with groups/collapse/mobile drawer **as presentation only**; keep the same hrefs and badge logic.
- Keep the fixed-palette default so existing tenants are unchanged; theming is opt-in per café.

### 8.2 Loyalty — **Keep domain, adapt stampee UI**

- **Do not** touch `recordLoyaltyVisit`, reward issuance, expiry or redemption — they are correct and payment-gated.
- Rebuild `LoyaltyCard` presentation as a grid of stamp slots with a filled/unfilled state and a completion celebration. Reference `stampee-main/components/{StampSlot,RewardModal}.tsx`.
- Add a staff redemption surface that accepts a reward code (already supported by `REDEEM_LOYALTY_REWARD`) and optionally a QR that encodes the code. Reference `stampee-main/components/ScanQrDialog.tsx` (but implement scanning with a maintained library, not by copying).
- Add a guest "my rewards" list on the tracking/bill page using `loyaltyRewardsFor`/`activeLoyaltyRewards`.
- **Never** generate codes client-side (reject `rewardService.ts`).

### 8.3 QR — **Keep server generation, extend export**

- Keep `qrcode` server-side generation and both protected routes; they are tenant-scoped and authenticated.
- If an interactive preview/logo is required, add **one** client renderer: `qrcode.react` (ISC, logo support) or `react-qr-code` (MIT, minimal SVG). Do not add both.
- Build the branded card sheet internally (HTML/CSS print) using the existing toolkit dialog; reference `EasyQRCodeJS` features (title, logo, SVG) only as a feature checklist.
- If staff scanning is needed, choose a maintained scanner (e.g. `qr-scanner` or `@zxing/browser`) — **not** in this repo set; evaluate separately.

### 8.4 Add-on recommendations — **Build internally**

- Keep `specials` settings as the owner override layer.
- Add an **item-to-item pairing** model: `menuItemId → recommendedMenuItemId → weight/source`. Sources: manual owner picks, same-category complements, and co-occurrence counts from historical order items.
- Add a **cart-context scorer**: boost items that pair with cart contents; exclude items already in the cart; exclude unavailable items; cap at 4; deterministic ordering.
- Add impression/accept events so weights can be tuned later.
- Reuse `SpecialsStrip` as the renderer; it is already non-blocking and available-only. Reference the `addons JSONB` shape only if a lighter data model is desired — DineLoop's normalized groups are better.
- No external repository supplies this logic; any claim otherwise would be false.

### 8.5 Order tracking — **Improve internally, reference qr-restaurant/restaurant-ordering-saas**

- Keep the existing timeline, ETA, delay, served/received and bill preview.
- Add a realtime/poll refresh strategy behind an interface (start with a 5–10 s poll on tracking; only add Supabase Realtime if the adapter is production-validated). Reference: `restaurant-ordering-saas-main/src/services/restaurantService.ts` channel shape.
- Improve the kitchen board with status tabs, age timer and special-request badges. Reference: `qr-restaurant-main/client/src/pages/KitchenDisplay.tsx`.
- Optional: floor-plan view for tables. Reference: `qr-restaurant-main/client/src/pages/TableManagement.tsx`; do not copy its drag library choice blindly.

### 8.6 Razorpay payments — **Build/harden internally from official docs**

- Keep `PaymentGateway` abstraction, server-side order creation, HMAC verification, signed webhook, amount validation and `processedEventIds` idempotency.
- Complete the production path: live-key gate, key rotation, webhook endpoint registration, refund API, reconciliation job, dead-letter/replay for failed webhooks, structured audit log, and a sandbox→live checklist.
- **No reference repository contains Razorpay code.** The only acceptable sources are Razorpay's official docs and official SDK (`razorpay` Node SDK, optional). Do not copy payment logic from any downloaded repo.
- Verify the untested branch: real `rzp_test_` credentials, one successful UPI test payment, one failure, one duplicate webhook, one amount mismatch.

### 8.7 Bill & Review — **Improve internally, unify the journey**

- Keep the authoritative server-side `buildBillPreview`/`sessionBill` and the existing bill page.
- Merge the post-payment review into the bill success state (already rendered) and keep `/feedback/[orderId]` as a deep link; add a single "Receipt & review" section with print + optional PDF.
- Add PDF/invoice generation (e.g. `pdf-lib` or the browser print-to-PDF path first). Do not use `jsPDF/html2canvas` from `restaurant-ordering-saas` — it is listed but not implemented there.
- Add GST breakup lines (CGST/SGST or IGST) driven by settings, and a sequential invoice number separate from the payment receipt number.
- Add admin acknowledgement/reply state for feedback and optional moderation flags; no external repo has this.
- Reference `next-shadcn-dashboard-starter` form patterns for the feedback form only.

---

## 9. Dependencies worth using

| Dependency | License | Why | Where it fits | Risk |
|---|---|---|---|---|
| `qrcode` (already installed, `^1.5.4`) | MIT | Server PNG/data URL, already used by both QR routes | Keep | None |
| `qrcode.react` (`4.2.0`) | ISC | Client SVG/canvas with logo embed, React 19 peer | Only if an interactive branded QR preview is built | Adds a second encoder; bundle size small |
| `react-qr-code` (`2.2.0`) | MIT | Minimal SVG QR, actively maintained | Alternative to `qrcode.react` | No logo support |
| `next-themes` (optional) | MIT | Standard light/dark/system provider if DineLoop moves to `data-theme` tokens | Only if the current snapshot-based toggle is replaced | Adds a provider; must not break SSR |
| `pdf-lib` (optional) | MIT | Deterministic server-side PDF invoices/receipts | Bill & Review PDF export | New dependency; font embedding for ₹/GST text |
| Razorpay official Node SDK (optional) | MIT | Official order/refund API surface | Payments hardening | Prefer the existing `fetch` boundary if it already covers the calls |

**Not recommended as dependencies:** TailAdmin, Kiranism starter, Clerk, shadcn CLI theme packages, `jsPDF`/`html2canvas`, any Laravel/Django/Mongo package, `lottie-react` (only for a reward animation — CSS can do it), and anything GPL.

---

## 10. Dependencies to avoid

| Dependency / repo | Reason |
|---|---|
| `VoucherVault-main` (GPL-3.0) | Copyleft contamination; Django/Celery unusable here |
| `maid-cafe-master`, `cafe-app-main`, `restaurant-management-system-main` | No license file → **UNVERIFIED**, legally unsafe to reuse |
| `TastyIgniter-4.x`, `imeals-master` | Incomplete artifacts; no feature source to reuse |
| `ordering-management-system-main` | Laravel/PHP runtime; no review/billing implementation |
| `qr-restaurant-main` | MERN/socket.io/Mongo; client-priced totals; permissive CORS |
| `restaurant-ordering-saas-main` auth | `localStorage` session + open `orders` insert policy |
| Clerk | Would replace DineLoop's staff auth and RBAC |
| TailAdmin / Kiranism as packages | Next 16 + Tailwind 4 + base-ui/Clerk; incompatible and demo-heavy |
| `socket.io` / Pusher | Would add a second realtime stack beside Supabase/snapshot; only adopt with a concrete multi-instance need |
| `jsPDF` + `html2canvas` | Large, rasterised output; not implemented in the source repo that lists it |
| `lottie-react` | Heavy for one celebration animation |
| `qrcode-generator` direct | Already a transitive dep of `react-qr-code`; do not add a third encoder |
| `djmoney` / `Decimal` money models | DineLoop's integer paise is safer; never mix |
| Any copied Supabase policy | The reference policies are weaker (open insert, localStorage auth) |

---

## 11. Security risks and mitigations

### 11.1 Risks in the reference set (do not inherit)

| Risk | Repository / evidence | Mitigation in DineLoop |
|---|---|---|
| Client-generated reward codes | `stampee-main/services/rewardService.ts` picks from 10 constants | DineLoop already issues `LF-XXXXXX` server-side in `operations.ts`; never move issuance to the client |
| Open order insert policy | `restaurant-ordering-saas-main/database/setup.sql`: `CREATE POLICY "Public can create orders" ... WITH CHECK (TRUE)` | DineLoop validates guest token, table scope, item availability and server prices in the reducer |
| LocalStorage auth | `restaurant-ordering-saas-main` `Reports.tsx` reads `localStorage.user` | DineLoop uses HttpOnly signed cookie + server session registry; keep it |
| Permissive CORS | `qr-restaurant-main/server/index.ts` `origin: true, credentials: true` | DineLoop uses same-origin Next routes; do not add wildcard CORS |
| Client-computed totals | `qr-restaurant-main/client/src/components/CartDrawer.tsx` sends `totalAmount` | DineLoop recomputes totals server-side from menu + options |
| GPL contamination | `VoucherVault-main` | No code reuse; independent implementation |
| Unlicensed code | three repos with no LICENSE | Treat as read-only; document in NOTICE review |
| Public RPC over-sharing | `stampee-main` `get_public_card` returns card + customer + history | If DineLoop adds a public card, return only stamps + reward status, never phone/consent |
| Logo upload abuse | `app/setup/page.tsx` resizes client-side to 256 px | Enforce MIME/size server-side on any future upload path; never trust data URLs |
| QR destination tampering | QR encodes `/menu/<slug>?table=N` | Server resolves slug/table; guest cannot set price or restaurant |
| Webhook spoofing | DineLoop verifies HMAC; references have no webhook code | Keep raw-body verification, timing-safe compare, amount check, event ledger |
| Replay / duplicate settlement | DineLoop `processedEventIds` | Keep; add alerting on duplicate event IDs |
| Secrets in client | Reference demos embed keys/env assumptions | Keep `RAZORPAY_KEY_SECRET`, webhook secret server-only; test keys only |
| GPL/Apache notice failure | MIT/Apache require attribution | Add `THIRD_PARTY_NOTICES.md` before merging adapted code |

### 11.2 Risks already present in DineLoop that the plan must not worsen

| Risk | Evidence | Mitigation |
|---|---|---|
| Supabase RLS unproven | migrations 0002–0005 not applied; adapter uses `app_states` | Apply migrations in a staging project and run RLS tests before claiming multi-tenant isolation |
| File-backed sessions | `lib/auth/session-store.ts` | Do not scale horizontally until replaced |
| Lint warnings unmanaged | `npm run lint` passes with 0 errors / 16 warnings | Set and enforce a warning ceiling |
| No third-party notices | no `THIRD_PARTY_NOTICES.md` | Add before adapting any MIT/ISC code |
| Browser push absent | `FEATURE_STATUS.md` | Do not promise push; poll or add a real channel deliberately |
| `qrcode` colour from tenant theme | `app/api/tables/[id]/qr/route.ts` uses `theme.primary` | Validate/sanitise colour before it reaches the encoder; low contrast can make a QR unscannable |
| Payment network path unverified | sandbox keys unavailable | Run the Razorpay test matrix before enabling for a pilot café |

---

## 12. Final integration plan

### 12.1 Principles

1. **No big-bang import.** Every change lands behind an existing DineLoop module.
2. **Domain first, UI second.** Any feature that changes money, loyalty, payments or order state must be implemented in `lib/domain/*` and covered by `tests/*.test.mjs`.
3. **Preserve contracts.** `ORDER_FLOW`, `RECEIVE`/`SERVE` transitions, RBAC in `lib/domain/rules.ts`, `/api/*` shapes and migration history stay intact.
4. **One dependency at a time**, with license + bundle + SSR checks.
5. **Evidence before status.** A feature is only "done" when typecheck, build, tests and the acceptance test in the checklist pass.

### 12.2 Phased plan

| Phase | Work | Requirements | Exit gate |
|---|---|---|---|
| 0 — Baseline & compliance | Record lint baseline (0 errors / 16 warnings); add `THIRD_PARTY_NOTICES.md`; record current typecheck/build/test results; verify no reference code is present | Cross-cutting | `npm run typecheck`, `npm run build`, `npm test` all pass; lint stays at 0 errors; notices file exists |
| 1 — Runtime truth | Apply migrations 0001–0005 to a staging Supabase project; run adapter + RLS tests; document what actually persists | Cross-cutting (unblocks all) | Supabase adapter test suite passes; RLS denies cross-tenant reads |
| 2 — Theming | Add `themeId` + `data-theme` palettes mapped to `--tf-*`; add `auto` mode; keep fixed default; build appearance settings card | Dashboard & theming | Existing tenants render unchanged; switching themes does not reload; persistence survives refresh |
| 3 — Loyalty UX | Stamp-grid card, completion celebration, guest rewards list, staff code redemption surface | Loyalty | Reward code issued on qualifying paid visit, visible to guest, redeemable once, expired code rejected |
| 4 — QR export | Optional client renderer (one library), branded print sheet, SVG/PNG download; no change to server routes | QR | Generated QR resolves to the correct table menu; owner/manager only; print sheet is scannable |
| 5 — Recommendations | Pairing table + scorer + impression/accept events; wire to menu and cart strips; owner overrides | Add-on recommendations | Strip excludes cart items/unavailable items, caps at 4, and is deterministic for a fixture |
| 6 — Tracking | Poll/realtime abstraction; kitchen tabs + age timer; optional floor plan | Order tracking | Status change appears within the agreed interval; no duplicate prompts; bill preview still authoritative |
| 7 — Payments hardening | Razorpay test matrix, live-key gate, refunds, reconciliation, webhook replay, audit log | Razorpay payments | One successful UPI test payment, one failure, one duplicate webhook, one amount mismatch — all handled correctly |
| 8 — Bill & Review | Unified receipt/review journey, PDF export, GST breakup, invoice numbering, feedback reply state | Bill & Review | Receipt totals equal server bill; PDF matches print; one feedback per order; reply persists |
| 9 — Pilot | Run a café through setup → order → pay → bill → review → loyalty reward, with a real device scan | All | `docs/DINELOOP_IMPLEMENTATION_CHECKLIST.md` acceptance tests pass |

### 12.3 What NOT to do

- Do not replace the reducer/domain layer with any reference app's model.
- Do not adopt Clerk, TailAdmin, Kiranism, Laravel, Django, Mongo or socket.io as runtime dependencies.
- Do not copy `VoucherVault` (GPL), or any code from the three unlicensed repositories.
- Do not introduce a second QR encoder without deleting the first use case.
- Do not add recommendation "AI" claims without a measurable scorer and telemetry.

### 12.4 Five most valuable repositories

1. **`next-shadcn-dashboard-starter-main` (MIT)** — the only complete multi-theme token architecture and a clean admin shell/data-table reference. Highest leverage for dashboard/theming.
2. **`stampee-main` (MIT)** — the best loyalty *presentation* and RLS-policy reference; its domain logic must be ignored, but its stamp/reward UX is directly adaptable.
3. **`restaurant-management-system-main` (license UNVERIFIED)** — the closest independent confirmation of DineLoop's session → orders → bill model, integer paise, QR-token scoping and atomic orderer claim. Reference only.
4. **`qrcode.react-trunk` (ISC)** — the safest, most compatible drop-in library in the set if a client-side branded QR is required.
5. **`qr-restaurant-main` (MIT)** — the strongest kitchen-display and table/floor-plan UX reference for the tracking requirement.

Honourable mention: **`free-nextjs-admin-dashboard-main` (MIT)** for `auto` theme mode and sidebar/header composition; **`restaurant-ordering-saas-main` (MIT)** for the Supabase Realtime channel shape and report metrics.

### 12.5 Recommended implementation order

1. **Baseline & compliance** (lint, notices, test snapshot) — unblocks everything and costs least.
2. **Supabase runtime validation** (migrations + RLS + adapter) — every later feature depends on knowing what actually persists.
3. **Dashboard & theming** — visible, low-risk, and exercises the new token layer.
4. **Loyalty UX** — builds on the already-correct domain; high customer value.
5. **QR export** — small, isolated, and commercially useful for onboarding.
6. **Add-on recommendations** — needs telemetry and a scorer; do it after the menu/cart surfaces are stable.
7. **Order tracking** — realtime/poll and kitchen UX; depends on the runtime validation in step 2.
8. **Razorpay hardening** — highest risk; must be last among payment-adjacent work and gated by the test matrix.
9. **Bill & Review unification** — depends on payments and tracking being stable, because the receipt must reflect verified state.
10. **Pilot** — end-to-end acceptance with a real device.

**Stop condition for this analysis:** the two reports exist; no DineLoop source, database, or reference repository was modified; no dependency was installed; no code was copied.
