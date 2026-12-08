# TableFlow — Business & Sales Readiness Assessment

**Date:** 2026-12-02  
**Product:** TableFlow (QR Table Ordering, Kitchen Display, Operations & Retention Platform)

---

## 1. Commercial Positioning & Target Customer

### 1.1 Ideal Customer Profile (ICP)
- **Primary:** Independent cafés, casual dining restaurants, specialty coffee shops, bakeries, and bistros in India with **6 to 40 tables** and dine-in table service or counter-to-table service.
- **Secondary:** Small multi-outlet café chains (2–5 locations) looking to reduce counter bottlenecks and commission-heavy aggregator dependence without buying expensive enterprise POS hardware.
- **Poor fit (currently):** Fine-dining venues needing complex course firing/split checks across 8 guests, high-volume QSRs requiring hardware fiscal printers & KDS bump bars, or delivery-first cloud kitchens.

### 1.2 Restaurant Problems TableFlow Solves
1. **Slow table turns & counter queues:** Guests scan a table QR and order/reorder directly instead of waiting for staff to take orders or bring menus.
2. **Order errors & missed modifiers:** Required/optional customization groups and special notes flow straight from the guest's phone to the dark-mode Kitchen Display.
3. **Unstructured guest requests:** Water, cutlery, bill, and staff assistance requests go into an escalated Admin queue instead of guests waving across the room.
4. **Zero post-visit retention:** Built-in guest Wi-Fi sharing, zero-account visit-based loyalty, and private feedback + optional public review routing turn walk-ins into repeat diners.

### 1.3 Main Value Proposition & Differentiators
- **Value Proposition:** *"Zero-app QR ordering, kitchen coordination, and guest retention for independent cafés and restaurants — set up in under 15 minutes on existing phones and tablets."*
- **Strongest Differentiators:**
  1. **Zero-friction guest flow:** No app install, no mandatory login or OTP wall to order; guests can still earn visit loyalty anonymously via device token or optional name link.
  2. **Unified 3-screen simplicity:** Customer mobile web, focused dark Kitchen Display, and one Admin hub (including live floor requests, QR sheet printing, menu CSV bulk import, and insights).
  3. **Built-in retention toolkit:** Wi-Fi credentials panel, Today's Special + add-on upsells, visit rewards, and high-rating review prompt.
  4. **Server-enforced billing & session grouping:** Guests can "Order more" in one open table session and settle the combined session bill cleanly.

### 1.4 Suggested Pricing Model (Pilot → Commercial)
- **Pilot Program (30–60 days):** Free or ₹999/month refundable setup deposit for 3–5 design-partner cafés in exchange for weekly feedback and testimonial rights.
- **Starter Plan (Single Venue, up to 20 tables):** ₹1,499 – ₹1,999 / month (or ₹14,990 / year) — unlimited QR orders, Kitchen Display, Admin ops, Wi-Fi & visit loyalty. Payment gateway fees passed through at Razorpay standard rates.
- **Growth Plan (Up to 60 tables / Multi-staff):** ₹2,999 / month — adds staff role accounts, relational cloud analytics export, and priority onboarding.

---

## 2. Readiness Classification (Honest Assessment)

> **Critical Rule:** Never confuse passing automated API tests or a polished UI with production or commercial readiness.

| Readiness Level | Status | Evidence & Blockers |
|---|---|---|
| **Demo-ready** | **ACHIEVED** | Cohesive 3-interface product (Customer, Kitchen, Admin), `/setup` wizard, bulk QR toolkit with printable sheet, 27/27 automated API tests passing, `typecheck` & production `build` passing. Ideal for live laptop/screen-share sales demos using `LocalDemoAdapter` + `local_simulator`. |
| **Pilot-ready** *(Controlled single-venue supervised pilot)* | **CONDITIONALLY READY (with blockers)** | Core workflows, non-destructive ordering pause, Razorpay Standard Checkout client/server wiring, loyalty, and print QR sheets are implemented. **Remaining pilot blockers:** (1) Configure real `rzp_test_` (or live) gateway credentials & verify live checkout + webhook over HTTPS; (2) Configure Supabase project & verify `SupabaseAdapter` optimistic locking across devices; (3) Replace/gate demo role switching (`tf_demo_role`) behind at least a shared venue passcode/Supabase Auth so customers cannot hit Admin APIs; (4) Complete the physical phone + printer checklist. |
| **Production-ready** | **NOT YET ACHIEVED** | Blocked by: lack of real staff authentication & server-side RBAC (currently `POST /api/mutations` trusts `body.role`), unverified Supabase relational migration (`0001_initial.sql` not applied; `SupabaseAdapter` uses `app_states` JSONB blob with demo anon RLS policies), unverified live Razorpay checkout/webhook round-trip, and no automated browser E2E or physical-device testing. |
| **Commercially scalable** *(Self-serve multi-tenant SaaS)* | **NOT YET ACHIEVED** | Blocked by: single-tenant `DEMO_RESTAURANT_ID` adapter design, `/menu/[restaurantSlug]` not resolving multi-tenant slugs dynamically, no self-serve tenant provisioning/billing, no automated cron worker for delay/escalation independent of polling, and no media CDN upload pipeline (currently base64 data URLs). |

---

## 3. Onboarding Experience & Restaurant Demo Flow

### 3.1 Recommended Live Sales Demo Script (8 Minutes)
1. **Start on `/` (1 min):** Highlight the 3-screen simplicity (*Customer, Kitchen, Admin*). Click **Café setup** (`/setup`) or show how a café configures name, table count, logo, and CSV menu in minutes.
2. **Tables & QR Toolkit (`/admin/tables`, 1 min):** Open **QR toolkit** to show instant table URLs, PNG codes, CSV export, and the clean **Print sheet** view.
3. **Customer Experience (`/menu/olive-kitchen?table=7`, 2 min):** Show search, categories, Today's Special, dish customization modal, 10-portion cap, Wi-Fi copy panel, and Rewards progress. Place an order from `/cart` with a kitchen note.
4. **Kitchen Display (`/kitchen`, 1.5 min):** Show the dark high-contrast ticket arriving with modifiers, notes, and target prep time. Click **Start preparation** → **Mark ready**.
5. **Admin Operations (`/admin` & `/admin/orders`, 1.5 min):** Show the live **Ready & serving queue** and **Guest assistance queue** (trigger a water request from customer tracking `/orders/[id]`, acknowledge & resolve it in Admin, mark order served & close it to increment loyalty).
6. **Session Bill & Feedback (`/bill/[orderId]` & `/feedback/[orderId]`, 1 min):** Show multi-order session billing, tipping, sandbox checkout flow, printable receipt, and 5-star feedback with optional public review link.

### 3.2 Pilot Deployment Requirements (Before Putting QR Codes on Real Tables)
1. Deploy Next.js app behind HTTPS (required for Razorpay Checkout, webhooks, clipboard API, and Supabase Realtime).
2. Set environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID` (`rzp_test_...` for sandbox pilot), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_DEMO_MODE=false`.
3. Add **basic staff authentication** (P1 item #1) before exposing a public URL so diners on the restaurant's Wi-Fi cannot call `POST /api/mutations` with `role: 'manager'`.
4. Run the full **Physical Device & Printer Checklist** in `docs/FINAL_IMPLEMENTATION_REPORT.md` on iOS + Android phones and the café's actual printer/Wi-Fi.

---

## 4. Features Required Before Accepting Paying Customers (P1)

1. **Supabase Auth + Server-Derived Role & Tenant Authorization:** Verify JWT on `/api/mutations`, `/api/tables/*`, and `/api/sessions/*` instead of trusting `mutation.role` from the browser.
2. **Relational Persistence & Strict RLS:** Migrate `SupabaseAdapter` from `app_states` JSONB to normalized tables in `0001_initial.sql` (plus `payment_intents`, `notifications`, `loyalty_activity` tables) and drop demo `anon` policies.
3. **Live Gateway Verification & Reconciliation Screen:** Test real `rzp_test_` (and eventually live) keys end-to-end, handle webhook retries, and add an Admin reconciliation/refund view.
4. **Asset Storage Pipeline:** Move logo and dish images from base64/local SVGs to Supabase Storage / CDN.
5. **Multi-Tenant Slug Resolution:** Route `/menu/[restaurantSlug]` by database lookup on `slug`.

---

## 5. Recommended P2 Value-Increasing Features (For Future Approval)

*Not implemented in this scope — documented for roadmap review:*
1. **Split-Bill & Per-Guest Item Selection:** High demand for groups of 3+ sharing a table session.
2. **GST / Daily Settlement CSV & Accounting Export:** Saves owners 20–30 minutes at nightly close.
3. **WhatsApp Bill Receipt & Opt-in Loyalty Link:** Bridges browser `localStorage` loyalty across visits/devices using phone + explicit consent.
4. **Kitchen Thermal Receipt / KOT Print Integration:** Bridges digital KDS with cafés that still spike paper tickets on the pass.
5. **Menu Dayparting (Breakfast / Lunch / Dinner):** Auto-switches menu categories by time of day.
