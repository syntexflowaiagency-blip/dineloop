# TableFlow — Repository Research (Phase 0)

## Scope and method

The brief expected a `/references` folder. It is **not present**. The project root contains five ZIP archives instead:

- `TastyIgniter-4.x.zip`
- `ordering-management-system-main.zip`
- `cafe-app-main.zip`
- `maid-cafe-master.zip`
- `imeals-master.zip`

`nutrixpos/pos` is **missing** — no archive or folder was found, so no findings are claimed for it.

Archives were extracted read-only to the approved temp directory for targeted inspection. No repository scripts, installers, migrations, or servers were executed. No code was copied into TableFlow. This report is based on README, license files, manifests, folder structure, schema/migration files, order services/models, role definitions, broadcasting configuration, and selected kitchen/waiter UI files.

---

## 1. TastyIgniter 4.x

| Field | Finding |
|---|---|
| Repository name | TastyIgniter 4.x (archive `TastyIgniter-4.x.zip`) |
| Framework | Laravel 13 / PHP 8.3+, `tastyigniter/core ^4.4`, Bootstrap 5 per README, Webpack Mix |
| Languages | PHP, JavaScript |
| Architecture | Laravel application skeleton with service providers, config files, console kernel, and an `extensions/` directory intended for modular add-ons |
| Folder structure | `app/`, `bootstrap/`, `config/`, `database/`, `extensions/`, `resources/`, `routes/`, `storage/`, `tests/`, `themes/`, `public/` |
| Database design | This archive contains **only core Laravel migrations**: users, password resets, failed jobs, personal access tokens. No menu, order, table, or restaurant migrations are included |
| Order workflow | Not implemented in the supplied archive. README describes online ordering and table reservations as product capabilities, but the domain code/extensions are absent |
| Relevant features | Authentication, Sanctum config, broadcasting config, queues, filesystems, mail, extension-oriented structure |
| Realtime mechanisms | `config/broadcasting.php` and `routes/channels.php` exist; no concrete channel/event implementation found |
| Relevant source files | `composer.json`, `README.md`, `routes/api.php`, `routes/channels.php`, `config/database.php`, `config/broadcasting.php`, `app/Providers/EventServiceProvider.php`, `database/migrations/*` |
| Architectural patterns | Extension architecture, config-driven behavior, service providers, conventional Laravel layering |
| Licensing | MIT (`LICENSE.md`, Copyright Samuel Adepoyigi) |
| Dependencies worth studying | `tastyigniter/core`, Laravel Sanctum, broadcasting config — conceptually only |
| Useful for TableFlow | Separation of tenant/restaurant configuration and extensibility; config-driven settings model; clean route/provider boundaries |
| Do not use | Do not adopt Laravel/PHP, do not import the skeleton, do not assume restaurant domain features exist in this archive |
| Risks | Archive is incomplete; conclusions about full TastyIgniter capabilities cannot be drawn from it |
| Recommendation | **Research only.** Use the extension/config boundary idea conceptually; implement independently in Next.js |

---

## 2. phojie/ordering-management-system

| Field | Finding |
|---|---|
| Repository name | `ordering-management-system-main` |
| Framework | Laravel (PHP), Inertia.js, Vue 3, TypeScript, Tailwind, Spatie permissions, PostgreSQL, Ziggy |
| Languages | PHP, TypeScript/Vue, Blade |
| Architecture | Controllers → service interfaces/implementations → Eloquent models; form requests, API resources, events, broadcasting, Pinia-style Vue stores |
| Folder structure | `app/Http/Controllers/{Admin,Customer,Components,Auth}`, `app/Services`, `app/Models`, `app/Events`, `app/Broadcasting`, `database/migrations`, `database/seeders`, `resources/js/pages`, `resources/js/components`, `resources/js/store`, `routes/{admin,customer,public,components}` |
| Database design | Orders: UUID id, integer `order_number`, customer address fields, `status` default `pending`, float `taxes_amount`/`shipping_amount`/`total_amount`, `user_id`, `delivered_at`. Related tables: `order_variants`, `carts`, `categories`, `products`, `variants`, permission tables |
| Order workflow | README lists New, Under process, Out to deliver, Delivered, Cancelled. `OrderService::update()` wraps status update in a DB transaction, propagates status to order variants, adjusts stock on cancellation, then broadcasts `OrderStatusUpdated` and `PendingOrdersNumber` |
| Relevant features | Dynamic roles/permissions, admin dashboard KPI cards and charts, order filtering/sorting via Spatie QueryBuilder, CRUD for categories/products/users/roles, customer cart/checkout, realtime notifications |
| Realtime mechanisms | Laravel events implement `ShouldBroadcast`; public channel `orders.{userId}`; event name `order.status.updated`; `OrderChannel::join()` currently returns `false`, so authorization is incomplete |
| Relevant source files | `app/Services/OrderService.php`, `app/Models/Order.php`, `database/migrations/2023_01_02_104033_create_orders_table.php`, `app/Events/OrderStatusUpdated.php`, `app/Broadcasting/OrderChannel.php`, `routes/channels.php`, `database/seeders/RoleSeeder.php`, `resources/js/store/order.ts`, `resources/js/components/Admin/Orders/AdminOrdersTable.vue` |
| Architectural patterns | Service layer with interfaces, whitelisted filters/sorts, event-driven status updates, resource serialization, role seeding |
| Licensing | MIT (`LICENSE`, Copyright "Advance Restaurance Management System", 2022) |
| Dependencies worth studying | Spatie QueryBuilder, Spatie Permission, Laravel broadcasting events — as patterns only |
| Useful for TableFlow | Service boundary for status transitions, filter whitelists, KPI dashboard structure, event naming for order status changes, explicit role seeds |
| Do not use | Delivery statuses, GCash payment, mandatory address/phone checkout, float money, public broadcast channel with disabled authorization, Laravel/Vue code |
| Risks | No tenant ownership field on orders; channel authorization is disabled; money stored as floats; code license permits reuse but architecture/stack do not fit |
| Recommendation | **Research only.** Reimplement a typed state machine, server-side totals, and tenant-scoped channels in our stack |

---

## 3. sepy-dev/cafe-app (archive `cafe-app-main`)

| Field | Finding |
|---|---|
| Repository name | `cafe-app-main` (README: "Cafe Management System") |
| Framework | FastAPI + Uvicorn, SQLAlchemy, SQLite, Pydantic, PySide6 desktop UI, Jinja templates + vanilla JS web UI; JWT + bcrypt |
| Languages | Python, JavaScript, HTML/CSS |
| Architecture | Layered: `domain/entities`, `domain/value_objects`, `domain/repository`, `application/services`, `Infrastructure/database`, `ui`, `web` |
| Folder structure | `application/`, `domain/`, `Infrastructure/`, `ui/`, `web/`, `Config/` |
| Database design | Users; products (name, price, category, is_active); orders (`table_number`, `status`, `discount`, `created_at`); order_items (`product_name`, `unit_price`, `quantity`). README documents integer prices |
| Order workflow | `OrderStatus` has only `OPEN` and `CLOSED`. Items can be added/removed/quantity-changed only while OPEN; close rejects an empty order. `OrderService.close_and_save()` reuses an existing open order for the same table, otherwise saves a new one. Web API exposes `PATCH /api/orders/{id}/status` with an unconstrained string status |
| Relevant features | Table assignment, kitchen display mode, receipt printing, backups, sales reports, role-based access (admin/cashier/kitchen), web API |
| Realtime mechanisms | README claims real-time updates; no WebSocket/SSE code was found in the inspected `web/api.py`. Likely client polling, but this was not verified |
| Relevant source files | `README.md`, `application/order_service.py`, `domain/entities/order.py`, `domain/entities/enums.py`, `domain/value_objects/money.py`, `web/api.py`, `Infrastructure/database/models/order_model.py` |
| Architectural patterns | Domain rules inside entities, integer `Money` value object, repository abstraction, application service orchestration |
| Licensing | README says "custom-built application... All rights reserved"; no repository LICENSE file found |
| Dependencies worth studying | SQLAlchemy repository pattern, Pydantic request models, `qrcode[pil]` concept for QR generation |
| Useful for TableFlow | Clean domain/service/infrastructure separation; integer money; entity-level guards; reuse of open order per table; dashboard stats endpoint shape |
| Do not use | PySide6 desktop UI, JWT implementation, unconstrained status API, Farsi error strings, single-tenant schema, default `admin/admin123` credentials |
| Risks | Proprietary/all-rights-reserved notice; no license grant; status API bypasses the domain state machine; default credentials |
| Recommendation | **Research only.** Keep the layering/money ideas; write all code independently |

---

## 4. agnes-it/maid-cafe

| Field | Finding |
|---|---|
| Repository name | `maid-cafe-master` |
| Framework | Django admin (Python), Flutter client (`maid/`), React/Preact PWA (`kitchen/`), REST API via axios |
| Languages | Python, Dart, JavaScript |
| Architecture | Three cooperating apps: Admin = CRUD/config (not realtime), Maid = realtime waiter operations, Kitchen = realtime preparation view |
| Folder structure | `admin/cafe/` (models + migrations), `maid/lib/` (auth, order/request BLoC), `kitchen/src/` (api, components, polling helper) |
| Database design | `Table(number,label)`, `Menu(item,description,MoneyField,available)`, `Order(client,table,paid,start_at,end_at)`, `Request(maid,client,table,order,start_at,end_at,menus M2M through RequestMenu, finish, additional_info)`; migrations 0001–0017 show iterative evolution including `bill_table`, `bill_maid`, `order_end_at`, request menus |
| Order workflow | Waiter ("maid") creates an Order for a table, assembles request menus with amounts, and sends it to kitchen. Kitchen consumes "bills" (requests) and calls `finishBill()` with `finish: true` and `end_bill` timestamp; feedback returns to waiter. `paid` is separate from order lifecycle |
| Relevant features | Waiter table/order flow, kitchen card grid, request additional info, request line items, bill finishing, server-time endpoint |
| Realtime mechanisms | README describes realtime apps; inspected kitchen code uses adaptive polling: 5s default, backoff up to 4x when results are unchanged (`kitchen/src/lib/polling.js`) |
| Relevant source files | `admin/cafe/models.py`, `admin/cafe/migrations/*`, `kitchen/src/api/index.js`, `kitchen/src/lib/polling.js`, `kitchen/src/components/Home.js`, `maid/lib/pages/order/bloc/order.bloc.dart`, `maid/lib/pages/request/models/request.dart`, root `README.md` |
| Architectural patterns | Role-specific applications, request entity separate from order, explicit finish timestamps, BLoC state pattern on waiter client, adaptive polling |
| Licensing | No repository-level license found. Only third-party vendor licenses under `admin/static` / `admin/bower_components` |
| Dependencies worth studying | Adaptive polling backoff, `MoneyField` concept, request/order separation |
| Useful for TableFlow | Clear kitchen↔waiter handoff; separate payment flag; table-bound request with optional note; low-cost freshness strategy if backend is unavailable |
| Do not use | Flutter/Django code, BRL-specific money field, missing-license code, old Preact/Webpack setup |
| Risks | No license grant; old stack; no tenant isolation; "realtime" is polling, not push |
| Recommendation | **Research only.** Reimplement the handoff as `New → Preparing → Ready → Served` events in our own domain layer |

---

## 5. nutrixpos/pos

| Field | Finding |
|---|---|
| Repository name | Not available |
| Finding | No folder or archive named `nutrixpos`, `pos`, or similar was found in the project root |
| Framework / languages / architecture / database / workflow / features / realtime / files / patterns / licensing | **Not inspected — no source available. No findings claimed.** |
| Risks | Missing reference; offline-first/GPL concerns from the brief cannot be verified against source |
| Recommendation | Treat as unavailable. Do not infer architecture or licensing. If supplied later, perform a separate targeted audit before any reuse |

---

## 6. iMeals (`imeals-master`)

| Field | Finding |
|---|---|
| Repository name | `imeals-master` (README: `evias/iMeals`) |
| Framework | Parse.com CloudCode (Node.js), Express-style controllers, EJS views, jQuery 1.11/Bootstrap front end |
| Languages | JavaScript, HTML/CSS |
| Architecture | `cloud/` (app, main, controllers, views) plus `public/` static assets; cloud functions registered via `Parse.Cloud.define` |
| Folder structure | `cloud/controllers/{admin,api,default,requestPlugins}`, `cloud/views/{admin,front}`, `public/{css,js,images,fonts}` |
| Database design | No local schema: `cloud/models.js` exports an empty object; data would live in remote Parse classes. Not enough source to reconstruct entity relationships |
| Order workflow | README describes food delivery and restaurant management. Delivery functionality is explicitly out of TableFlow scope and was not adopted |
| Relevant features | Front menu/homepage, signup/login, admin dashboard, employee/guest admin views, API controller |
| Realtime mechanisms | Parse platform offered push/live queries, but no concrete realtime implementation was found in inspected files |
| Relevant source files | `README.md`, `LICENSE.txt`, `cloud/main.js`, `cloud/app.js`, `cloud/controllers/api.js`, `cloud/models.js`, `cloud/views/admin/dashboard.ejs`, `cloud/views/front/homepage.ejs` |
| Architectural patterns | Thin cloud functions, controller modules, server-rendered admin views |
| Licensing | Apache License 2.0, Copyright 2015 Grégory Saive; source files carry license headers |
| Dependencies worth studying | None for implementation; license-header practice is noted |
| Useful for TableFlow | Functional scope reference for menu/customer/admin areas; example of Apache attribution obligations |
| Do not use | Parse.com hosting (obsolete), jQuery/Bootstrap assets, delivery features, the API middleware stub `if (true) next()` which performs no authentication |
| Risks | Obsolete platform/dependencies, insecure stub, no local schema evidence |
| Recommendation | **Research only.** Use functional scope as a checklist; implement independently |

---

## Cross-repository synthesis

Patterns worth carrying into TableFlow:

1. **Service/domain boundary for order transitions** — do not let UI components write status strings directly (cafe-app, phojie).
2. **Separate operational status from payment** — maid-cafe's `paid` flag and the TableFlow PRD agree.
3. **Integer money** — cafe-app uses integer amounts; avoid float totals (contrast with phojie).
4. **Request/assistance entity separate from Order** — maid-cafe models this explicitly.
5. **Role-specific interfaces over one giant staff UI** — maid-cafe splits admin/waiter/kitchen.
6. **Freshness strategy** — Supabase Realtime when configured; documented local fallback otherwise. Adaptive polling (maid-cafe) is a fallback pattern, not an MVP feature.
7. **Whitelisted filters and server-computed totals** — phojie's filter whitelist is useful; totals must never trust the client.

Patterns explicitly rejected: delivery workflows, desktop/ Flutter stacks, float money, unconstrained status updates, disabled channel authorization, mandatory phone/address collection, framework transplantation, and any code reuse from unlicensed archives.

No source code from these repositories was copied into TableFlow. All implementation will be independently written from the PRD and these architectural lessons.
