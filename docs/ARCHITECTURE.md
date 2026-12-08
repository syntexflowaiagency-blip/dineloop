# TableFlow — Architecture (Phase 1)

## 1. Architecture summary

TableFlow is a single Next.js application with role-based route groups and one shared data domain. Supabase is the intended backend (PostgreSQL, Auth, Storage, Realtime). Because no Supabase project is configured in this environment, the app ships with a clearly labelled **Local Demo Adapter** that persists to a server-side JSON file and refreshes clients by polling. Both adapters implement the same interface, so screens never depend on the storage mechanism.

```text
Browser (Customer / Admin / Kitchen / Waiter)
        │
        ├── Server Components: initial snapshot, tenant config
        ├── Client Components: interactions + subscription
        │
        ▼
Next.js Route Handlers (/api)
        │
        ├── Domain layer: state machines, totals, permissions, validation
        │
        ▼
DataAdapter interface
        ├── SupabaseAdapter  (Postgres + Realtime + Storage + Auth)  [when env configured]
        └── LocalDemoAdapter (server-side demo-store.json + polling) [fallback]
```

**No cross-device realtime is claimed in fallback mode.** The fallback is a development/demo continuity mechanism only. Supabase Realtime provides multi-device updates when configured.

## 2. Technology decisions

| Concern | Choice | Reason |
|---|---|---|
| Framework | Next.js App Router + TypeScript | Requested stack; one app for four interfaces |
| Styling | Tailwind CSS + shadcn/ui | Requested stack; consistent accessible primitives |
| Icons | Lucide | Requested stack; matches design system |
| Charts | Recharts | Requested stack |
| QR | `qrcode` library | Generate table QR codes as data URLs / downloadable PNG |
| Backend | Supabase Postgres, Auth, Storage, Realtime | Requested stack; tenant isolation via RLS |
| Demo fallback | Server-side JSON store + polling | No Supabase credentials available; clean adapter boundary |
| Payments | Simulated only | MVP requirement; no gateway integration |
| Tests | Node test runner / Playwright where available | Verify workflow without heavy tooling |

No framework from the reference repositories was introduced.

## 3. Application structure (planned)

```text
app/
  page.tsx                         Demo entry / role selector
  menu/[restaurantSlug]/page.tsx   Customer menu
  cart/page.tsx                    Customer cart
  orders/[orderId]/page.tsx        Order tracking
  bill/[orderId]/page.tsx          Bill + mock payment
  feedback/[orderId]/page.tsx      Feedback
  admin/                           Management dashboard route group
  setup/page.tsx                   One-deployment café setup wizard
  kitchen/page.tsx                 Kitchen display (dark theme)
  service/page.tsx                 Waiter dashboard
  api/                             Route handlers (mutations, state, QR, reset)
components/
  ui/                              shadcn/ui primitives
  layout/                          AdminShell, CustomerShell, KitchenShell, ServiceShell
  shared/                          StatusBadge, Money, DataTable, EmptyState
  customer/ kitchen/ service/ admin/
lib/
  domain/                          Pure workflow + money + permission rules
  data/                            DataAdapter, supabase-adapter, local-adapter
  setup/                           Deterministic colour extraction + CSV parser
  supabase/                        Browser/server clients
  utils/                           money, dates, ids, constants
supabase/migrations/               SQL schema + RLS policies
docs/                              Phase 0 and Phase 1 documents
```

## 4. Layers and boundaries

### 4.1 Presentation

- Server Components fetch initial tenant/menu data via the adapter.
- Client Components own interactive state (cart draft, selected options, filters, dialogs).
- Components never calculate authoritative totals: they display totals returned by the domain layer.
- `SnapshotProvider` writes the saved restaurant theme to CSS variables on `<html>`; Tailwind colours resolve through those variables. Logo analysis happens in the browser on a downscaled canvas and never uploads the source image.

### 4.2 Route handlers / API boundary

All writes pass through one validated mutation endpoint plus two read/utility endpoints:

- `POST /api/mutations` — accepts a discriminated `Mutation` payload: `RESET`, `UPDATE_RESTAURANT_PROFILE`, `UPDATE_BRANDING`, `IMPORT_MENU`, `SET_TABLE_COUNT`, `PLACE_ORDER`, `TRANSITION_ORDER`, `SET_DELAY`, `RECORD_PAYMENT`, `CREATE_ASSISTANCE`, `TRANSITION_ASSISTANCE`, `CREATE_FEEDBACK`, `UPSERT_MENU_ITEM`, `DELETE_MENU_ITEM`, `UPSERT_CATEGORY`, `UPSERT_GROUP`, `UPSERT_TABLE`, `DELETE_TABLE`, `CLOSE_SESSION`, `UPDATE_SETTINGS`, `UPSERT_STAFF`, `UPSERT_CUSTOMER`. The adapter resolves `restaurant_id` from its own restaurant scope (never from a client-supplied free field), calls a pure domain reducer, and returns the full updated snapshot or a structured error.
- `GET /api/state` — snapshot for initial render, fallback polling and realtime refresh confirmation.
- `GET /api/tables/[id]/qr` — generated QR PNG for the table check-in URL.

Centralising writes keeps state-machine and money rules in one place and makes both adapters behave identically. The original per-entity route list was consolidated into this typed mutation boundary during implementation.

### 4.3 Domain layer

Pure TypeScript functions:

- `transitionOrder(order, action, actorRole)` — allowed transitions only.
- `calculateBill(order, settings, tip)` — integer paise, server-side.
- `deriveTableStatus(session, orders, payments)` — available/occupied/payment_pending.
- `can(role, action)` — demo permission matrix.
- `validateCart(draft, menu, restaurant)` — availability, required groups, selection limits.

Domain errors are typed (`DomainError`, `InvalidTransition`, `ValidationError`, `ForbiddenDemoAction`) and mapped to HTTP status codes.

### 4.4 Data adapter

```ts
interface DataAdapter {
  getSnapshot(restaurantId: string): Promise<Snapshot>;
  subscribe(restaurantId: string, cb: (s: Snapshot) => void): () => void;
  createOrder(input: CreateOrderInput): Promise<Order>;
  transitionOrder(id: string, action: OrderAction, role: Role): Promise<Order>;
  recordPayment(input: PaymentInput): Promise<Payment>;
  // ...menu, table, assistance, feedback, reset
}
```

Supabase adapter uses scoped queries and `postgres_changes` subscriptions on `restaurant_id`. Local adapter reads/writes `data/demo-store.json` and notifies via an in-process emitter; clients poll `/api/state` for updates.

## 5. Shared data flow

1. Customer places an order through `/api/orders`; domain computes subtotal/tax/service charge/total.
2. Adapter persists order + items + options atomically.
3. Kitchen, service, admin, and customer clients receive the change (Realtime or polling refresh).
4. Kitchen transition writes timestamps (`started_preparing_at`, `ready_at`).
5. Waiter/manager transition writes `served_at`.
6. Guest confirmation writes `received_at` and `served_response = 'received'` (`SERVED → RECEIVED`); "Not yet" keeps `served` and raises an assistance alert.
7. Manager/owner closes from `received` or `served` (no-response fallback).
8. Bill/payment writes a separate Payment row; order status is untouched by payment except closing rules.
9. Feedback writes a row referencing the order; admin reads it.

## 6. Tenant isolation

- Every restaurant-owned table has `restaurant_id` (except child tables that inherit through a parent; both are included where useful for RLS).
- Supabase RLS policies scope all reads/writes to the active restaurant.
- Demo mode uses a fixed seed restaurant (`olive-kitchen`) and a demo anon policy limited to that tenant.
- Production mode requires authenticated staff JWTs containing `restaurant_id` and role claims; this is a documented future step, not a claim of current production security.
- The service-role key is never exposed to the browser.

## 7. Authentication and demo roles

- No login flow in MVP. `/` role selector sets a demo role in a cookie (`tf_demo_role`) and opens the relevant route.
- Role switching is explicitly labelled demonstration only.
- Domain functions receive the demo role and enforce the permission matrix so screens behave consistently.
- Supabase Auth is configured in schema/docs for future production use, but no customer account is required to order.

## 8. Error handling

- Domain errors return `{ error: { code, message } }` with appropriate status (400 validation, 409 invalid transition, 403 demo permission, 404 missing).
- UI shows inline errors and keeps drafts intact.
- Adapter failures fall back to a visible error state; no silent fake success.
- Payment failures are explicit simulated outcomes and never mutate payment status to Paid.

## 9. Design system implementation

- Tailwind theme tokens map to the PRD colors: forest `#153C35`, ivory `#F6F3EC`, sage `#D6E8DD`, amber `#E9B872`, ink `#252825`, clay `#E8D7CF`, terracotta `#B85C48`, muted `#747770`, border `#E7E5DF`, success `#27845A`, warning `#C68A31`.
- Manrope via `next/font/google` with local fallback.
- Kitchen route uses its own dark token set: bg `#171B19`, card `#232927`, text `#F5F5F0`, secondary `#A7B0A9`, new `#D6A04A`, preparing `#4B9B81`, ready `#6CB88B`, error `#C96B5B`.
- 4px spacing scale; 12–16px card radii; subtle borders; no gradients/glassmorphism.
- Status colors are shared from one map across all four interfaces.
- Accessibility: visible focus rings, 44px minimum touch targets, semantic dialogs, keyboard navigation, `prefers-reduced-motion`.

## 10. Backend configuration states

| State | Behavior | Label shown to user |
|---|---|---|
| Supabase env vars present | Postgres persistence + Realtime + Storage | "Demo environment — Supabase connected" |
| Supabase env vars absent | Server-side JSON demo store + polling | "Demo environment — local data (no cross-device sync)" |
| Reset action | Seeds the selected adapter | "Demo data restored" |

Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only, optional), `NEXT_PUBLIC_DEMO_MODE`.

## 11. Security considerations for this phase

- No real payments, no customer phone collection, no marketing messaging.
- Optional phone/consent fields are separate and unused by default.
- Customer feedback does not require identity.
- Kitchen cannot see customer contact fields.
- Role switching is not authentication.
- RLS and auth are designed but must be audited before production use.
