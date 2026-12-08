# TableFlow — Removed & Relocated Features

**Date:** 2026-12-02  
**Scope:** Removal of the separate Waiter interface (`/service`) and pilot-unsafe UI shortcuts, and relocation of all useful operational workflows into the unified **Customer / Kitchen / Admin** experience.

---

## 1. Removed UI Surfaces & Controls

| Removed Item | Previous Location | Reason for Removal |
|---|---|---|
| **Waiter Dashboard Route** | `app/service/page.tsx` (`/service`) | Simplified the product from four interfaces to three (**Customer**, **Kitchen**, **Admin**). Confirmed returning `404` via automated test. |
| **Waiter Role Card** | `app/page.tsx` (`roles` array) | Removed the 4th role selector card and updated landing copy from *"Four views"* to *"Three views"*. |
| **Service Launch Card** | `app/setup/page.tsx` (Step 4) | Removed the `/service` launch card from setup completion; replaced with the 3 primary routes. |
| **Waiter Role Cookie Restoration** | `components/providers/snapshot-provider.tsx` | Any saved `tf_demo_role=waiter` cookie is now automatically normalized to `manager` so users never get stuck in a deprecated role. |
| **Default Waiter Role in Staff Creation** | `app/admin/staff/page.tsx` | Removed `'waiter'` from the new-staff dropdown and changed default new staff role to `'manager'` (while still rendering `'Floor staff (legacy)'` if an existing record holds `'waiter'`). |
| **Legacy Demo Payment Section (Customer UI)** | `app/bill/[orderId]/page.tsx` | Removed the collapsible `"Legacy demo payment (regression)"` buttons (`RECORD_PAYMENT`) from the pilot-facing customer bill screen. |

---

## 2. Relocated Operational Capabilities

No operational capability was lost when `/service` was removed. Every floor-service workflow now lives inside **Admin**:

| Capability | Previous Location | New Location | Notes |
|---|---|---|---|
| **Guest Assistance Request Queue** | `/service` (`Assistance` tab) | `/admin` Overview (`Guest assistance queue`, `#requests`) | Shows all `pending` and `acknowledged` requests (Water, Bill, Cutlery, Staff assistance, Other) with waiting timers and `Escalated` highlight badges. |
| **Acknowledge & Resolve Requests** | `/service` | `/admin` Overview (`#requests`) | One-click **Acknowledge** (`pending → acknowledged`) and **Resolve** (`→ resolved`) buttons, plus a toggle to inspect recently resolved requests. |
| **Ready-to-Serve Order Queue** | `/service` (`Service queue` tab) | `/admin` Overview (`Ready & serving queue`) | Lists all `ready` orders with table label, items summary, and time since ready, with a one-click **Mark served** button. |
| **Close Order Action** | `/admin/orders` modal only | `/admin` Overview (`Ready & serving queue`) + `/admin/orders` | `served` orders appear directly beneath ready orders on `/admin` with payment status badges and a one-click **Close order** button (which triggers loyalty visit recording). |
| **Attention Badge in Navigation** | `/service` KPI cards | `components/layout/admin-shell.tsx` | The Admin sidebar shows a live terracotta count badge on **Overview** equal to `openRequests + readyOrders`. |
| **Sound Alert Toggle** | `/service` header | `/admin` Overview header | Initializes from `settings.soundAlertsDefault` and chimes when new requests or ready orders arrive. |
| **Notification Deep Links** | `lib/domain/operations.ts` → `/service` | `lib/domain/operations.ts` → `/admin#requests`, `/admin/orders`, `/admin/tables` | Assistance notifications now route to `/admin#requests`; payment and order notifications route to `/admin/orders?order=...`; feedback routes to `/admin/feedback`. |
| **Customer Assistance Wording** | `components/customer/assistance-panel.tsx` (`"Request waiter"`) | `components/customer/assistance-panel.tsx` (`"Call staff"`) | Updated guest-facing button label and description while keeping `requestType: 'waiter'` unchanged in domain/SQL. |

---

## 3. Order Lifecycle Review (`Served` and `Closed`)

We reviewed whether `Served` and `Closed` still make sense without a Waiter screen:
- **Decision: Preserved `New → Preparing → Ready → Served → Closed` (with separate `Cancelled`).**
- **Rationale:**
  1. Kitchen finishes at **Ready** (`start_preparation` → `mark_ready`).
  2. Counter/floor staff using Admin mark **Served** (`mark_served`) when food reaches the guest or table.
  3. **Closed** (`close`) marks the table's order complete and is the validated trigger for `recordLoyaltyVisit()` (`qualifyingEvent: 'order_closed'`).
  4. `deriveTableStatus()` relies on `status === 'served' && paymentStatus !== 'paid'` to surface `payment_pending` on the Tables board.
  5. `supabase/migrations/0001_initial.sql` and `/orders/[orderId]` 5-step customer timeline already align cleanly with these five stages.

---

## 4. Preserved Domain & Regression Compatibility

- `Role` and `StaffRole` in `lib/domain/types.ts` and `lib/domain/rules.ts` retain `'waiter'` as a legacy-compatible type/permission entry so existing seeded data or SQL constraints (`0001_initial.sql`) do not break.
- `RequestType` retains `'waiter'` under the hood while displaying `"Call staff"` / `"Staff assistance"` in the UI.
- `RECORD_PAYMENT` remains available on `POST /api/mutations` strictly so the 27-test API regression suite (`tests/api.test.mjs`) continues verifying legacy mock-payment invariants; it is no longer exposed in the customer `/bill/[orderId]` UI.
