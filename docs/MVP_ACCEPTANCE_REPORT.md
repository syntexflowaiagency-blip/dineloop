# TableFlow — MVP Acceptance Report

**Date:** 30 November 2026  
**Build:** TableFlow v0.1.0 · Next.js 15.5.29 · TypeScript · React 19  
**Verdict:** ✅ **MVP COMPLETE — USER TEST PASSED**

---

## 1. Executive summary

TableFlow has been delivered as a working restaurant table-service prototype covering all four required interfaces against one shared data model. The project owner confirmed after hands-on use: *"it works really well just as i wanted its a success the mvp is success."*

| Gate | Result |
|---|---|
| Repository research before design | ✅ Complete |
| Licence audit before reuse | ✅ Complete |
| Architecture / data / routes / workflow docs before code | ✅ Complete |
| All four interfaces implemented | ✅ Complete |
| Core order loop verified end to end | ✅ Complete |
| Automated typecheck and production build | ✅ Passed |
| Automated API end-to-end tests | ✅ 9 / 9 passed |
| **User acceptance test** | ✅ **PASSED (confirmed by project owner)** |
| Production security / real payments | ⚠️ Explicitly out of scope — documented, not claimed |

---

## 2. Features delivered

### 2.1 Customer (QR diner experience)

| Feature | Status |
|---|---|
| Table-specific menu entry via `?table=N`; table badge and dine-in context | ✅ |
| Restaurant branding, tagline and logo mark | ✅ |
| Category navigation including "All" filter; live search | ✅ |
| Featured items section | ✅ |
| Item detail modal with required/optional customization groups | ✅ |
| Single-select and multi-select groups with selection limits | ✅ |
| Live item price including option modifiers | ✅ |
| Quantity controls and special instructions | ✅ |
| Cart with add, quantity change, edit customization, remove | ✅ |
| Server-calculated subtotal, tax, service charge and total | ✅ |
| Place order without account, login or phone number | ✅ |
| Order confirmation with live status timeline | ✅ |
| Delayed-order flag shown to guest | ✅ |
| Assistance panel: waiter, water, cutlery, bill, other + optional note | ✅ |
| Itemised bill with optional tip (preset % or custom amount) | ✅ |
| Simulated UPI success and failure with separate payment record | ✅ |
| 1–5 star feedback with optional note and skip | ✅ |
| Mobile sticky cart bar; desktop floating cart action | ✅ |

### 2.2 Kitchen display

| Feature | Status |
|---|---|
| Dedicated dark high-contrast theme (no admin/customer navigation) | ✅ |
| Active/new/preparing/ready/completed filters with counts | ✅ |
| Order cards with table, order number, time and elapsed timers | ✅ |
| Modifiers and special instructions surfaced prominently | ✅ |
| Start preparation → mark ready transitions | ✅ |
| Ready hand-off state for service | ✅ |
| Delayed marker and optional sound alert toggle | ✅ |
| Automatic refresh from shared snapshot | ✅ |

### 2.3 Waiter / service

| Feature | Status |
|---|---|
| Ready-to-serve queue with table labels and wait timers | ✅ |
| Mark as served transition | ✅ |
| Active table overview with derived statuses | ✅ |
| Assistance queue with acknowledge → resolve lifecycle | ✅ |
| Live KPI cards (ready orders, open requests, occupied tables) | ✅ |
| Optional sound alert toggle | ✅ |

### 2.4 Admin / management

| Area | Features | Status |
|---|---|---|
| Overview | KPI cards, orders-by-status chart, payment mix, live orders, recorded revenue chart | ✅ |
| Orders | Full order table, status/table search, filters, detail dialog, bill and customer-view links, allowed transitions and cancellation | ✅ |
| Tables | Grid with derived status legend, add/edit/delete, availability, QR preview and PNG download, open-session view and close | ✅ |
| Menu | Item CRUD, availability toggle, search, categories, reusable customization groups and options, featured flag, prep time, tax override field | ✅ |
| Customers | Optional profiles, visits/points, explicit consent states, add/edit, consent guidance | ✅ |
| Feedback | Average rating, rating distribution, rating filters, anonymous notes linked to orders | ✅ |
| Analytics | Range filter, orders/revenue by day, popular items, prep time from real timestamps, payment status mix, data notes | ✅ |
| Staff | Staff list, add/edit role, active/disabled status | ✅ |
| Settings | Tax and service charge (bps), tipping/loyalty/feedback/sound toggles, workflow constraints explained | ✅ |

### 2.5 Cross-cutting

| Feature | Status |
|---|---|
| Single demo entry page with role selector and adapter status | ✅ |
| Persistent demo banner on all interfaces; reset demo data action | ✅ |
| Shared domain rules for all four interfaces | ✅ |
| Local JSON adapter with 1.8 s polling fallback | ✅ |
| Supabase adapter with env-gated activation and Realtime subscription | ✅ |
| Server-side money calculation in integer paise; no client-trusted totals | ✅ |
| `restaurant_id` on every tenant-owned entity | ✅ |
| Structured domain errors mapped to HTTP status codes | ✅ |
| Warm Modern Hospitality palette, Manrope, Lucide, 4 px spacing scale | ✅ |
| Focus rings, 44 px touch targets, reduced-motion support, semantic dialogs | ✅ |
| Responsive layouts across mobile/tablet/desktop | ✅ |

---

## 3. Workflow compliance

| Requirement | Implementation | Result |
|---|---|---|
| `New → Preparing → Ready → Served → Closed` only | `assertTransition` + reducer; timestamps written per step | ✅ |
| Cancellation separate from main flow | `cancel` allowed only from `new`/`preparing` | ✅ |
| No arbitrary status strings | DB CHECK constraints + TypeScript unions | ✅ |
| Payment statuses independent of order status | `PaymentStatus` separate field and separate `payments` rows | ✅ |
| Served + Unpaid and Paid + Preparing both valid | No coupling in domain rules | ✅ |
| Failed payment never becomes Paid | Tested explicitly | ✅ |
| Table sessions support multiple orders | Orders reference one open `session_id` | ✅ |
| QR scan does not occupy table | Status derived from open session + active orders | ✅ |
| Table status derived, not stored as authoritative | `deriveTableStatus()` used in admin and service | ✅ |
| Assistance `Pending → Acknowledged → Resolved` | Enforced in reducer | ✅ |
| No account/phone required to order | Customer mutations use no identity | ✅ |
| Consent separated from phone collection | `consent_status` distinct field, explicit choice | ✅ |

---

## 4. Validation evidence

### 4.1 Automated checks

| Command | Result |
|---|---|
| `npm run typecheck` | ✅ Passed, zero errors |
| `npm run build` | ✅ Passed, 16/16 pages generated, no prerender errors |
| `npm test` | ✅ 9/9 passed, 0 failed |

### 4.2 End-to-end test cases (all passed)

| # | Test | Verified behaviour |
|---|---|---|
| 1 | Seed integrity | The Olive Kitchen, 16 tables, 12 items, 4 orders; `restaurant_id` on tables, orders and payments |
| 2 | Customized order | Penne + Medium + Extra cheese × 2 → subtotal ₹420, tax ₹21, total ₹441; options and notes persisted |
| 3 | Required option rejected | Missing spice level returns `VALIDATION_ERROR` (HTTP 400) |
| 4 | Status workflow | Customer denied start (403); kitchen start → preparing; skip to served rejected (409); ready → served → closed with all timestamps |
| 5 | Payment success | Tip ₹10 recomputed server-side; status Paid; payment row `succeeded`; duplicate payment rejected (409) |
| 6 | Payment failure | Status `failed`; order remains `preparing`; no Paid claim |
| 7 | Assistance | Pending → acknowledged → resolved; repeat resolve rejected (409) |
| 8 | Feedback | Rating stored once per order; duplicate rejected (409) |
| 9 | Admin + QR + reset | Availability toggle and table add reflected in snapshot; QR returns `image/png`; reset restores 16 tables / 4 orders / seed availability |

### 4.3 User acceptance

| Check | Result |
|---|---|
| Hands-on review by project owner | ✅ Confirmed success — "works really well just as i wanted" |
| MVP declared successful | ✅ Confirmed by project owner |
| Manual visual/interaction acceptance | ✅ **PASSED** |

The automated suite covers domain and API behaviour; the owner's hands-on review covers interface usability and the overall experience. Both are recorded as passing.

---

## 5. Architecture delivered

```text
Browser (Customer / Admin / Kitchen / Waiter)
        │  Server-rendered initial pages + client interaction
        ▼
Route handlers
  GET  /api/state          snapshot for render + polling
  POST /api/mutations      typed, validated domain mutations
  GET  /api/tables/:id/qr  QR PNG
        ▼
Pure domain layer (state machines, money, permissions, validation)
        ▼
DataAdapter
  ├── LocalDemoAdapter    data/demo-store.json + 1.8 s polling
  └── SupabaseAdapter     app_states JSONB + Realtime (env-gated)
```

Key files: `lib/domain/{types,rules,seed,reducer}.ts`, `lib/data/{adapter,index,local-adapter,supabase-adapter}.ts`, `components/providers/{snapshot-provider,cart-provider}.tsx`, `app/**`, `components/**`, `supabase/migrations/0001_initial.sql`.

---

## 6. Scope boundaries — explicitly not claimed

| Item | Status |
|---|---|
| Real payment gateway / money transfer | Not implemented; all payments simulated and labelled DEMO |
| Production authentication | Not implemented; role cookies are demonstration only |
| Verified RLS with real staff JWTs | Migration written but not applied; no Supabase credentials available |
| Cross-device realtime in local mode | Not claimed; polling is documented as the fallback |
| Supabase Storage upload flow | Designed in docs; not implemented without credentials |
| Delivery, reservations, inventory, native apps, POS integrations, WhatsApp marketing | Out of MVP scope |
| Reference repository code reuse | None; references were research-only |

These boundaries are deliberate and do not affect the MVP demo verdict.

---

## 7. How to run and verify

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
npm test           # starts a temporary dev server on port 3100
```

- Choose a role on `/`, then open the suggested route.
- Reset all demo data with **Reset demo data** on the home page.
- Customer deep link: `/menu/olive-kitchen?table=7`.

---

## 8. Sign-off

| Gate | Owner | Status |
|---|---|---|
| Research and licence review | Project owner | ✅ Accepted |
| Architecture and workflow design | Project owner | ✅ Accepted |
| MVP implementation | Project owner | ✅ Accepted |
| Automated verification | Engineering | ✅ Passed |
| **User test** | **Project owner** | ✅ **PASSED — MVP declared a success** |

**Final status: SHIPPED AS A SUCCESSFUL MVP DEMO.**

---

## 9. Addendum — Café setup toolkit (Phase 9)

After the original acceptance, a single-deployment setup toolkit was added at `/setup`. This addendum records the extra scope without changing the original MVP sign-off.

| Item | Status |
|---|---|
| Café profile, slug, contact details and table count | ✅ Implemented |
| Logo upload with local deterministic colour analysis and contrast-corrected theme | ✅ Implemented |
| CSV template, upload/paste, preview, row-level validation, replace/merge import | ✅ Implemented |
| Rebranding of home, customer menu, admin header and QR PNG | ✅ Implemented |
| Setup JSON export | ✅ Implemented |
| Waiter table-side ordering | ⏸️ On hold — separate plan requested |
| Public multi-café signup / tenant provisioning | ❌ Not in scope; one deployment is configured per install |
| `npm run typecheck` after Phase 9 | ✅ Passed |
| `npm run build` after Phase 9 | ✅ Passed; 17/17 pages generated |
| `npm test` after Phase 9 | ✅ 15/15 end-to-end tests passed |
| Phase 9 hands-on user test | ⏳ Pending owner review |

Full instructions are in [docs/CAFE_SETUP_GUIDE.md](docs/CAFE_SETUP_GUIDE.md). The original MVP user test remains **PASSED**; the new setup workflow is automatically verified awaiting the same hands-on confirmation.

---

## 10. Addendum — Update 2

After Phase 9, the following customer-experience and appearance changes were added. They extend the accepted MVP without altering its original sign-off.

| Item | Status |
|---|---|
| View your order: timeline, preparation ETA, live countdown/progress, delay flag, payment status | ✅ Implemented |
| Tracking entry from cart confirmation and latest table order on the menu | ✅ Implemented |
| Local food images and richer menu cards with prep time, popular badge and Add action | ✅ Implemented |
| CSV Image URL column with validation and setup preview | ✅ Implemented |
| Server-side 10-portion cap per dish, including split customization variants | ✅ Implemented |
| One fixed palette; logo colour analysis and colour pickers removed from setup | ✅ Implemented |
| Persisted light/dark mode with kitchen-like dark surfaces | ✅ Implemented |
| `npm run typecheck` after Update 2 | ✅ Passed |
| `npm run build` after Update 2 | ✅ Passed; 17/17 pages generated |
| `node --test tests/*.test.mjs` after Update 2 | ✅ 17/17 end-to-end tests passed |
| Update 2 hands-on user test | ⏳ Pending owner review |

The full change list, files touched and verification notes are in [docs/UPDATE_2.md](docs/UPDATE_2.md).
