# TableFlow — Routes (Phase 1)

## Application routes

| Route | Interface | Purpose | Key query params |
|---|---|---|---|
| `/` | Demo entry | Restaurant branding, role selector, adapter status, demo reset | `role` |
| `/menu/[restaurantSlug]` | Customer | Menu, categories, search, Wi-Fi details, today's special, loyalty card, cart entry, assistance entry | `table`, `item` (deep-link to item modal) |
| `/cart` | Customer | Cart review, quantity/edit/remove (max 10 per dish), add-on suggestions, proceed to order | `table` |
| `/orders/[orderId]` | Customer | Confirmation, status timeline, preparation ETA/countdown, items, order-more, bill and assistance | `table`, `placed` |
| `/bill/[orderId]` | Customer | Session bill, tip, sandbox payment intent/simulator, receipt; legacy mock UPI under a collapsible section | `table` |
| `/feedback/[orderId]` | Customer | 1–5 rating, optional note, skip | `table` |
| `/admin` | Admin | Overview: KPI cards, guest assistance queue, ready/serving queue, live orders, sales chart | — |
| `/admin/orders` | Admin | Order table, filters, delay toggle, order/payment detail, bill, cancel | `status`, `order` |
| `/admin/tables` | Admin | Table grid, add/edit/delete, QR token regeneration, single QR download, bulk QR toolkit/print/export, session bill view | `table` |
| `/admin/menu` | Admin | Categories CRUD, items, ordering pause, bulk availability, duplicate, customization builder | `tab=items|groups|categories`, `search` |
| `/admin/customers` | Admin | Optional customer profiles, consent status, loyalty redemption & activity history | `search` |
| `/admin/feedback` | Admin | Rating distribution, reviews, filters | `rating` |
| `/admin/analytics` | Admin | Daily orders/revenue, popular items, prep time, payment methods | `range` |
| `/admin/staff` | Admin | Staff list, add, edit role, disable | — |
| `/admin/settings` | Admin | Profile, tax, service charge, Wi-Fi, loyalty, specials, ordering pause, payments | `tab` |
| `/setup` | Admin / owner | Café setup wizard: details, table count, logo, CSV menu import with dish images, setup export; fixed palette only | — |
| `/kitchen` | Kitchen | Dark display: active orders, filters, timers, target ETA, order notes, start/mark ready | `status` |

All staff routes show a persistent "Demo environment" indicator and a light/dark toggle. Role switching does not create a real session. The legacy `/service` (Waiter) route has been removed and its capabilities relocated to `/admin`.

## API routes

The write surface was consolidated into one typed endpoint during implementation. All domain operations are discriminated mutations handled by the same reducer and adapter.

| Route | Method | Purpose |
|---|---|---|
| `/api/state` | GET | Full snapshot for staff; guest table/session data requires the matching `?table=N&k=...` token; includes `version` |
| `/api/mutations` | POST | Apply any typed `Mutation` (see below) and return a role-scoped snapshot; table orders require the QR token |
| `/api/tables/[id]/qr` | GET | Generate a QR PNG carrying the table check-in URL (`?download=1` forces attachment) |
| `/api/tables/qr` | GET | All active/inactive table menu URLs (`?table=N&k=...`) plus PNG data URLs for the QR toolkit |
| `/api/sessions/[id]/bill` | GET | Server-calculated session bill; guests must present the matching table token |
| `/api/payments/intent` | POST | Create a server-priced sandbox payment intent; rejects stale/duplicate amounts |
| `/api/payments/simulate` | POST | Local simulator shortcut that signs a gateway-shaped event and runs the verified webhook pipeline |
| `/api/payments/webhook` | POST | Signature-verified gateway event (Razorpay raw-body signature); the only settlement path |
| `/api/payments/verify` | POST | Checkout callback verification and, for Razorpay, re-reads the payment entity server-side |

`POST /api/mutations` accepts: `RESET`, `UPDATE_RESTAURANT_PROFILE`, `UPDATE_BRANDING`, `IMPORT_MENU`, `SET_TABLE_COUNT`, `PLACE_ORDER`, `TRANSITION_ORDER`, `SET_DELAY`, `RECORD_PAYMENT`, `CREATE_ASSISTANCE`, `TRANSITION_ASSISTANCE`, `CREATE_FEEDBACK`, `UPSERT_MENU_ITEM`, `DELETE_MENU_ITEM`, `SET_MENU_AVAILABILITY`, `DUPLICATE_MENU_ITEM`, `UPSERT_CATEGORY`, `UPSERT_GROUP`, `UPSERT_TABLE`, `DELETE_TABLE`, `CLOSE_SESSION`, `UPDATE_SETTINGS`, `UPSERT_STAFF`, `UPSERT_CUSTOMER`, `MARK_NOTIFICATION_READ`, `IDENTIFY_LOYALTY`, `REDEEM_LOYALTY_REWARD`. For example, demo reset is `{ "type": "RESET" }` rather than a separate route.

`CREATE_PAYMENT_INTENT` and `APPLY_PAYMENT_EVENT` are server-only mutations and are rejected by the generic `/api/mutations` endpoint with `403 FORBIDDEN_DEMO_ACTION`; they are applied only from the verified payment routes.

Café setup mutations are owner/manager-only in the demo permission matrix. `IMPORT_MENU` uses the same CSV parser for browser preview and server validation, and returns row-level details in `error.details.errors` when validation fails.

## URL conventions

- Table numbers are numeric (`7`); display labels are `T7`.
- Customer menu URL: `/menu/olive-kitchen?table=7&k=<table-token>`; open the menu by scanning the current table QR code.
- Item detail uses a modal deep-link: `?item=<menuItemId>`; no separate item route is rendered.
- Order IDs in URLs are database UUIDs; order numbers (`#104`) are shown in the UI.
- API responses use JSON; domain errors include `{ error: { code, message } }`.

## Navigation rules

- Customer flows keep `table` in the query across cart/order/bill/feedback.
- Admin and kitchen use a persistent demo role cookie to drive role-aware affordances.
- Kitchen layout never renders customer/admin navigation.
- Customer table data and orders require the current QR token; a missing, stale or mismatched token must be resolved by scanning/reprinting the current QR code.
