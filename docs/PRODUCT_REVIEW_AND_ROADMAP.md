# TableFlow — Product Review & Improvement Roadmap

**Date:** 2026-12-02  
**Scope:** Owner & customer experience review, UI/UX evaluation, prioritized roadmap (P0 / P1 / P2), and commercial feature recommendations.

---

## 1. Product Experience Review

### 1.1 Restaurant Owner Perspective
| Capability | Current Status | Friction / Gap Found |
|---|---|---|
| Understand what TableFlow does | Good | Entry page explains flow well, but still references "Four views" and "Waiter/service". |
| Set up restaurant (`/setup`) | Good | Smooth 4-step wizard; Step 4 still links to `/service`. |
| Add/edit menu items (`/admin/menu`) | Partial | Works, but new items default to external `placehold.co` URL, and errors from `mutate` are hidden. |
| Configure categories & prices | **Incomplete** | Categories tab is read-only; cannot create, rename, reorder, or hide categories in Admin UI. |
| Add tables & generate/print QR | Partial | Single & bulk QR work, but `window.print()` prints sidebar/chrome instead of a clean QR sheet; delete fails silently on open sessions. |
| Configure Wi-Fi & loyalty | Good | Well-organized settings cards with validation and sanitization. |
| Redeem loyalty & view history | **Incomplete** | Admin can see `"N ready"` in `/admin/customers`, but has no button to redeem or view redemption logs. |
| Monitor kitchen & incoming orders | Partial | Good overview & orders table, but manual delay toggle (`SET_DELAY`) is missing in UI, and Payment/Intent records aren't shown in order detail. |
| Handle customer requests | **At risk on Waiter removal** | Currently isolated on `/service`; Admin has no Assistance Request queue or Acknowledge/Resolve controls. |
| Pause ordering | Partial | Only destructive "Pause all" on individual items (loses sold-out state). Needs non-destructive restaurant-level ordering pause. |

### 1.2 Customer Perspective
| Capability | Current Status | Friction / Gap Found |
|---|---|---|
| Scan table QR & view menu | Good | Fast mobile-first layout, search, categories, specials, food SVGs. Missing table picker if `?table=` is absent or invalid. |
| Customize & add to cart | Good | Clear modal, required/optional pills, 10-item cap. |
| Place order & order more | **Buggy for loyalty** | Works smoothly for ordering, but `/cart` omits `guestToken` in `PLACE_ORDER` so visits don't track! No order-level kitchen note box in cart. |
| Track order & ETA | Good | Clean 5-step timeline & countdown, but lacks loyalty card, session multi-order summary, and assistance confirmation banner. |
| Request assistance | Partial | Works well from menu; needs clearer "Call staff" wording (no Waiter tab) and confirmation on tracking page. |
| View bill & pay (Razorpay sandbox) | Partial | Standard Checkout is wired, but legacy `upi_demo` UI is still shown, `provider: 'none'` isn't handled, and abandoned `'created'` intents block retry. |
| Wi-Fi & loyalty discovery | Partial | Placed below the full menu list, easy to miss on mobile; adding compact top quick-links improves discoverability. |
| Feedback & review link | Good | Clean 1–5 rating, neutral review prompt for ≥ 4 stars, duplicate guard. |

---

## 2. UI/UX & Design Review

### Current Design Strengths
- Cohesive **"Warm Modern Hospitality"** palette (`forest` `#153C35`, `ivory` `#F6F3EC`, `sage` `#D6E8DD`, `amber` `#E9B872`) with seamless light/dark mode support.
- Dedicated high-contrast dark theme for `/kitchen` optimized for kitchen displays.
- Consistent 44px minimum touch targets, visible focus rings, and clean typography (`Manrope`).

### Design Weaknesses & Focused Refinements
1. **Fragmented operational mental model:** Four interfaces (`Customer`, `Admin`, `Kitchen`, `Waiter`) felt disconnected because Admin lacked floor request handling. Consolidating into **Customer / Kitchen / Admin** makes the product coherent.
2. **Silent failures in Admin CRUD:** Modals close or stay silent when API mutations return `409 Conflict` or `400 Validation`. Adding inline error banners and confirmation prompts for destructive actions makes Admin feel trustworthy.
3. **Print QR Sheet usability:** Missing `@media print` isolation makes the printable QR sheet unusable out of the box.
4. **Customer discoverability on mobile:** Moving Wi-Fi & Rewards quick triggers higher on the menu (while keeping full cards below) reduces scrolling friction.
5. **Receipt & payment clarity:** Elevating the paid confirmation into a clear printable receipt card builds trust during demos and pilots.

---

## 3. Prioritized Implementation Roadmap

### P0 — Required for a Convincing, Functional Restaurant Pilot (Implementing Now)
1. **Waiter interface removal & Admin operations unification:**
   - Remove `/service` route, Waiter card on `/`, `/service` link on `/setup`, and Waiter role cookie restoration.
   - Add **Live Floor Operations** (Pending/Escalated Assistance Requests with Acknowledge/Resolve + Ready-to-Serve queue with one-click Mark Served/Close) to Admin Overview (`/admin`) and notification routing (`notificationHref` → `/admin#requests`).
   - Update assistance button label from `"Request waiter"` to `"Call staff"` (preserving `requestType: 'waiter'` compatibility).
2. **Complete remaining MVP features:**
   - Pass `guestToken` from `/cart` in `PLACE_ORDER` + add optional order-level note input.
   - Add **Category CRUD** (create/edit/toggle active/sortOrder) + local dish image presets in `/admin/menu`.
   - Add **non-destructive Ordering Pause** (`settings.operations.orderingPaused`) enforced in `PLACE_ORDER` and surfaced on `/menu`, `/cart`, `/admin`, and `/kitchen`.
   - Add **Admin Loyalty Redemption & Activity History** in `/admin/customers` (`REDEEM_LOYALTY_REWARD` UI) + render `LoyaltyCard` on `/orders/[orderId]`.
   - Add **Table Picker** when `?table=` is missing/invalid on `/menu` and `/cart`.
   - Wire **Manual Delay Toggle (`SET_DELAY`)**, **Payment/Intent details**, and **Confirmation prompts** in `/admin/orders`; add session bill summary on `/admin/tables`; fix inline error feedback across Admin forms.
   - Kitchen polish: initialize sound from `soundAlertsDefault`, display `order.notes`, and show ETA/overdue cues.
3. **Payment checkout hardening:**
   - Remove legacy `upi_demo` UI from pilot-facing `/bill/[orderId]` (retain API regression compatibility).
   - Handle `provider === 'none'` cleanly with "Request bill from staff" fallback.
   - Handle abandoned `'created'` intents (Resume or Cancel & restart) so customers are never stuck on `409`.
   - Fix session-level header payment badge and add a clean printable receipt card.
4. **Print QR sheet & technical reliability:**
   - Add `@media print` isolation for the QR toolkit print sheet.
   - Add optimistic version locking (`version` check + retry) to `SupabaseAdapter.apply()`.
   - Expand `tests/api.test.mjs` to cover all new P0 behaviors.

### P1 — Required Before Onboarding Paying Restaurants (Documented, Not Implemented Without Auth Scope)
1. **Real Staff Authentication & Role Enforcement:** Replace `tf_demo_role` cookie and client-supplied `mutation.role` with Supabase Auth (email/password or magic link + PIN/session) and server-derived staff role + `restaurant_id` from verified JWT/session.
2. **Relational Supabase Persistence & Strict RLS:** Migrate `SupabaseAdapter` from `app_states` JSONB blob to normalized relational queries on `supabase/migrations/0001_initial.sql` (adding `payment_intents`, `notifications`, `loyalty_activity` tables) and remove demo `anon` write policies.
3. **Real Image & Logo Storage:** Upload menu photos and logos to Supabase Storage / CDN rather than storing base64 data URLs in JSON.
4. **Live Razorpay Test-Key & Webhook Verification + Reconciliation UI:** End-to-end verification with real `rzp_test_` credentials, HTTPS webhook endpoint, and an Admin payment reconciliation/refund screen.
5. **Multi-Tenant Slug Routing & Onboarding:** Resolve `restaurantSlug` dynamically on `/menu/[restaurantSlug]` and support multiple restaurants in one deployment.
6. **Physical Device & Thermal Printer Validation:** Multi-phone iOS/Android QR scan, cellular/Wi-Fi drop recovery, and thermal/POS kitchen ticket printing option.

### P2 — Future Commercial Opportunities (Do Not Implement Without Approval)
1. **Split Bills & Partial Session Payments:** Allow a table of 4 to split by item or equal share.
2. **POS & Accounting Exports:** Tally/Zoho/GST invoice PDF & CSV daily settlement exports.
3. **WhatsApp / SMS Order & Receipt Alerts (Opt-in):** Consent-gated notifications for takeaway or bill receipts.
4. **Waitlist / Table Reservations & Combo Pricing:** Pre-meal queue management and meal deal bundles.
5. **Kitchen Prep Station Routing & Menu Dayparting:** Split bar vs hot-kitchen screens and breakfast/lunch/dinner schedules.

---

## 4. Changes Actually Implemented in This Review (2026-12-02)

All **P0** items in Section 3 have been implemented and verified against `LocalDemoAdapter`:
- **Waiter removal & Admin consolidation:** Removed `/service`, Waiter role card on `/`, Service launch card on `/setup`, and `waiter` cookie restoration; added **Guest assistance queue** (acknowledge/resolve/escalation) and **Ready & serving queue** (`Mark served`/`Close order`) to `/admin`, plus live attention count badge in `AdminShell` and updated `notificationHref` routing.
- **Customer MVP & retention completion:** Fixed `/cart` to pass `guestToken` in `PLACE_ORDER` + added optional order notes; added `LoyaltyCard` and multi-order session switcher to `/orders/[orderId]`; added table picker when `?table=` is missing/inactive; added Wi-Fi & Rewards quick-jump pills on `/menu`.
- **Admin & Kitchen completion:** Added Category CRUD (`UPSERT_CATEGORY`), non-destructive `orderingPaused` toggle, local SVG image presets, and delete confirmations in `/admin/menu`; added `REDEEM_LOYALTY_REWARD` button and activity ledger in `/admin/customers`; added manual `SET_DELAY` toggle, payment/intent details, cancel confirmation, and `Delayed`/`Unpaid` filters in `/admin/orders`; added open-session bill totals in `/admin/tables`; fixed empty-feedback `NaN` in `/admin/feedback`; initialized kitchen sound from `soundAlertsDefault` and rendered `order.notes` + target ETA in `/kitchen`.
- **Payment hardening & print/reliability:** Removed legacy `upi_demo` UI from `/bill/[orderId]`, handled `provider === 'none'`, added abandoned `'created'` intent recovery (`Resume` / `Cancel & restart`), fixed session-level payment badge, added printable receipt card, added `@media print` QR sheet isolation, added two-step reset confirmation on `/`, and added `version`-checked optimistic locking to `SupabaseAdapter.apply()`.
- **P1 & P2 items remain unimplemented** (documented above for approval prior to commercial onboarding).
