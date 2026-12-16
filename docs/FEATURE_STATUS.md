# TableFlow — Sprint Feature Status

Status vocabulary (exact values used): `Existing and working`, `Existing but incomplete`, `Missing`, `Planned`, `Implemented`, `Tested`.
`Tested` is only used after an automated or documented manual check has actually run. `Implemented` means the code path and UI exist and typecheck/build pass, but no dedicated automated assertion covers it yet.

Legend: a feature may carry two markers, e.g. `Implemented / Tested`.

## 1. Core MVP (preserve)

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Guest ordering without account | Existing and working | Existing and working / Tested | Still no login; optional anonymous guest token only. |
| Server-side cart pricing + totals | Existing and working | Existing and working / Tested | Integer paise; tax overrides honoured. |
| Order lifecycle + role permissions | Existing and working | Existing and working / Tested | New→Preparing→Ready→Served→Received→Closed; Received is guest-confirmed, Served→Closed remains a staff fallback when the guest does not respond; cancel separate. |
| Table session creation/reuse/close | Existing and working | Existing and working / Tested | Parallel guests on one table reuse one session (new test). |
| Customization validation | Existing and working | Existing and working / Tested | Required/single/multiple/min/max. |
| Per-item 10-portion cap | Existing and working | Existing and working / Tested | Domain + cart UI. |
| Feedback one-per-order | Existing and working | Existing and working / Tested | Extended with optional review link + notification. |
| Demo reset | Existing and working | Existing and working / Tested | Multiple regression cases. |
| Local/Supabase adapter boundary | Existing and working | Existing and working | Supabase runtime unverified (no credentials). |
| Manual delay flag + customer banner | Existing but incomplete | Implemented / Tested | Kept; elapsed-time detection added. |
| Mock `upi_demo` payment | Existing but incomplete | Removed from UI / Disabled at API | Customer UI removed from `/bill/[orderId]`; `RECORD_PAYMENT` is rejected on `/api/mutations` (`403 PAYMENT_VERIFICATION_REQUIRED`). Settlement only through verified payment routes. |

## 2. Customer retention

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Wi-Fi settings (SSID/password/instructions/visibility) | Missing | Implemented / Tested | Sanitizer clamps values and rejects unsafe links; admin form grouped in settings. |
| Wi-Fi copy SSID/password + optional shortcut | Missing | Implemented | Customer panel hidden entirely when disabled. |
| Loyalty configuration (threshold + reward description) | Existing but incomplete | Implemented / Tested | Threshold clamped to 2–20; reward text stored. |
| Optional customer identification | Missing | Implemented / Tested | `IDENTIFY_LOYALTY` links an anonymous browser token to a `CustomerRecord`; never required to order. |
| Loyalty progress display | Missing | Implemented | Menu card + tracking page; no account required. |
| Staff/admin reward redemption + records + duplicate guard | Missing | Implemented / Tested | Redemption ledger; repeated redemption of the same visit is rejected. |
| Featured dish / popular label | Existing and working | Existing and working | Already on menu cards. |
| Today's special / manual recommendations / add-on suggestions | Missing | Implemented / Tested | Settings sanitizer validates IDs against the menu; add-ons are non-blocking. |
| Feedback 1–5 stars / optional note / thank-you | Existing and working | Existing and working / Tested | Retained. |
| Restaurant-configured review link | Missing | Implemented / Tested | Only `http(s)` links survive; shown only for ratings ≥ 4 with neutral wording. |
| Order more to same table session | Existing but incomplete | Implemented | Explicit CTA; reuses the open session. |

## 3. Owner convenience

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Per-item availability toggle | Existing and working | Existing and working / Tested | Retained. |
| Bulk menu availability | Missing | Implemented / Tested | Select rows or all; unavailable items cannot be ordered. |
| Duplicate menu item | Missing | Implemented / Tested | New ID, same tenant, copy starts unavailable. |
| Quick operational pause | Missing | Implemented / Tested | Non-destructive `orderingPaused` toggle on `/admin`, `/admin/menu`, and `/admin/settings` plus bulk item availability controls. |
| Improved order search | Existing but incomplete | Implemented | Searches order number, table label, item names, notes, and payment/receipt refs, plus status/delayed/unpaid filters. |
| Better empty states | Existing but incomplete | Implemented | Actionable empty states on the touched screens. |
| Clear bill totals | Existing and working | Existing and working / Tested | Session bill is calculated on the server. |
| Settings organization | Existing but incomplete | Implemented | Grouped cards: profile, Wi-Fi, loyalty, specials, operations, payments, feedback. |

## 4. QR toolkit

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Single-table QR PNG + download | Existing and working | Existing and working / Tested | Existing route retained. |
| Generate all table QR codes | Missing | Implemented / Tested | `/api/tables/qr` returns URL + PNG data URL per table. |
| Individual QR download | Existing and working | Existing and working | `?download=1`. |
| Print-ready combined sheet | Missing | Implemented | Browser print sheet from the toolkit dialog. |
| Table labels | Existing but incomplete | Implemented | Labels shown in the grid and CSV link export. No ZIP archive (no new dependency). |
| Test QR destination | Missing | Implemented | Toolkit shows the resolved URL and copy action plus a written test-scan step. No camera scanner built. |
| Avoid manual URL copying | Missing | Implemented / Tested | URLs come from the server; the owner never types them. |

## 5. Notifications

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Kitchen new-order sound | Existing and working | Existing and working | Best-effort; sound is not the sole signal. |
| Service ready-order sound | Existing and working | Existing and working | Best-effort. |
| Customer tracking surface | Existing and working | Existing and working / Tested | Confirmation/status/delay/payment/requests, plus served confirmation (Yes / Not yet) and the read-only session bill preview. |
| Central event-driven notification system | Missing | Implemented / Tested | 11 event types, role recipients, stable dedupe keys. |
| Notification centre (unread/list/read/nav) | Missing | Implemented / Tested | Shared `NotificationBell` on admin and kitchen; per-role read state; routes to `/admin#requests` and `/admin/orders`. |
| Sound preference + priority | Existing but incomplete | Implemented | Kitchen sound toggle retained; priorities drive badge styling. |
| Customer notification copy on tracking | Existing but incomplete | Implemented | Payment and delay copy states what is confirmed vs pending. |
| Browser push | Missing | Planned (out of sprint scope) | Explicitly deferred; no partial push implementation. |

## 6. Automations

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Manual delay flag | Existing and working | Existing and working / Tested | Preserved. |
| Elapsed time vs ETA + grace period | Missing | Implemented / Tested | Flags `order.delayed`; order status is never changed by the timer. |
| Assistance overdue escalation | Missing | Implemented | Sets `escalatedAt` and styling after the configured threshold; Admin Guest assistance queue highlights it. |
| Loyalty progression on validated event | Missing | Implemented / Tested | One visit per closed session; duplicate guard. |
| Verified payment → records + receipt + notification | Missing | Implemented / Tested | Webhook/simulator pipeline only; no redirect trust. |

## 7. Payment integration (sandbox)

| Feature | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Gateway abstraction | Missing | Implemented / Tested | `PaymentGateway` interface with Razorpay sandbox + local simulator. |
| Razorpay sandbox order creation | Missing | Implemented / Tested | Server-side, env-gated; refuses non-`rzp_test_` keys. Real credentials were not available, so the network call is unverified. |
| UPI-capable checkout config | Missing | Implemented | Sandbox order in INR; UPI availability depends on the Razorpay test account. |
| Signed webhook + signature verification | Missing | Implemented / Tested | HMAC-SHA256 + timing-safe compare; invalid signature returns 401. |
| Success / failure / pending / retry | Missing | Implemented / Tested | All states exercised through the signed local simulator. |
| Duplicate prevention + idempotent events | Missing | Implemented / Tested | Event ID ledger + intent state; duplicate delivery creates one payment. |
| Server-side amount validation | Existing but incomplete | Implemented / Tested | Mismatched gateway amount is rejected. |
| Receipt + payment records | Existing but incomplete | Implemented / Tested | Receipt number and `gateway_sandbox` method recorded only after verification. |
| Session-level bill | Missing | Implemented / Tested | `/api/sessions/[id]/bill` is the source of truth. |
| Concurrency safety | Existing but incomplete | Implemented / Tested (local) | Local adapter serializes writes; parallel intents yield one winner. Supabase adapter adds optimistic `version` locking (unverified at runtime without credentials). |
| No secrets in client / no redirect trust | Missing | Implemented / Tested | Server-only env; browser redirects never settle a payment. |

## 8. UX audit

| Screen | Status at audit | Final sprint status | Notes |
|---|---|---|---|
| Onboarding `/setup` | Existing and working | Existing and working | Minor copy only. |
| Admin dashboard | Existing and working | Existing and working | Notification entry point added to the shell. |
| Menu management | Existing but incomplete | Implemented | Bulk actions, duplicate, pause. |
| Tables / QR | Existing but incomplete | Implemented | QR toolkit dialog, print, export, labels, test-scan copy. |
| Orders | Existing but incomplete | Implemented | Item-name search, delayed/paying badges. |
| Settings | Existing but incomplete | Implemented | Grouped sections. |
| Customer menu | Existing but incomplete | Implemented | Wi-Fi, specials, loyalty, add-ons. |
| Cart | Existing and working | Existing and working | Non-blocking recommendation strip. |
| Tracking | Existing and working | Implemented / Tested | Served confirmation (Received / Not yet), read-only session bill preview with request-bill action, order-more, receipt/view-bill, feedback link, loyalty card, multi-order session switcher, polite delay copy. |
| Bill | Existing but incomplete | Implemented / Tested | Razorpay sandbox Standard Checkout + simulator, session totals, printable receipt; legacy demo payment UI removed. |
| Feedback | Existing but incomplete | Implemented | Optional review link + neutral copy. |
| Kitchen | Existing and working | Implemented | Delay badge, target ETA, order notes, `soundAlertsDefault`, notification bell. |
| Service (Waiter) | Existing but incomplete | Removed & Relocated to Admin | `/service` removed (`404`); ready-order handoff & assistance queue moved to `/admin`. |

## 9. Testing and reporting

| Item | Status | Notes |
|---|---|---|
| Baseline typecheck | Tested | Pass. |
| Baseline automated suite (17 tests) | Tested | Pass before sprint; retained. |
| New domain/API tests | Tested | Suite now has 46 tests, all passing (see `docs/TEST_RESULTS.md`). |
| Typecheck / build / suite at sprint close | Tested | Results in `docs/TEST_RESULTS.md`. |
| Multi-person concurrent simulation | Tested | API-driven parallel guests, parallel intents, duplicate webhook delivery. |
| Real-device QR/scan test | Planned | No physical devices in this environment; checklist written, not executed. |
| Final report / test results / limitations | Tested | `docs/BACKLOG.md`, `docs/MVP_STATUS.md`, `docs/TEST_RESULTS.md`, `docs/DINELOOP_KNOWN_LIMITATIONS.md`. |

## 10. Staff authentication & API security (build completion sprint)

| Feature | Status | Notes |
|---|---|---|
| Staff sign-in / sign-out | Implemented / Tested | `/login`, `/api/auth/login`, `/api/auth/logout`; scrypt password hashes; HttpOnly signed cookie. |
| Server-managed sessions | Implemented / Tested | HMAC-signed token + server-side session registry; 8-hour TTL; logout revokes; forged/expired/unknown sessions rejected. |
| Server-derived role & restaurant | Implemented / Tested | Role and `restaurantId` re-read from the staff account on every request; client-supplied values discarded. |
| RBAC (owner / manager / kitchen) | Implemented / Tested | Central permission table; 401 unauthenticated, 403 under-privileged; manager may run kitchen transitions. |
| Admin / Kitchen / Setup route protection | Implemented | `StaffGate` on each section; API enforcement is the security boundary. |
| Guest-scoped `/api/state` | Implemented / Tested | No staff, other customers, notifications, payment ledgers or Wi-Fi password in guest snapshots. |
| Table-scoped guest reads | Implemented / Tested | `?table=` + `x-guest-token`; guest tokens stripped from responses. |
| Table-scoped Wi-Fi endpoint | Implemented / Tested | `/api/wifi?table=N` requires an active table; credentials never in the bulk snapshot. |
| QR API protection | Implemented / Tested | Both QR routes require owner/manager session. |
| `RECORD_PAYMENT` disabled | Implemented / Tested | Rejected with `403 PAYMENT_VERIFICATION_REQUIRED`; settlement only through verified routes. |
| Explicit table selection | Implemented | `/menu/[restaurantSlug]` always shows the picker when `?table=` is absent; selection writes the query. |
| Admin order notification navigation | Implemented | Modal follows `?order=`; View/close keep the URL in sync. |
| Supabase `app_states` lockdown | Implemented, not applied | `0002_lock_down_app_states.sql`; no live project touched. |
| Multi-instance identity store | Missing | File-backed accounts/sessions; Supabase Auth is the next step. |

## 11. Customer journey & served lifecycle (2026-12-07)

| Feature | Status | Notes |
|---|---|---|
| `SERVED → RECEIVED` lifecycle | Implemented / Tested | `ORDER_FLOW` is `new → preparing → ready → served → received → closed`. The kitchen marks Ready; the guest can confirm service (`READY → SERVED`); only the guest can confirm Received; `RECEIVED` can only follow `SERVED`. |
| Ready service prompt | Implemented / Tested | When the kitchen marks an order `READY`, the menu and tracking page show “Order #N is ready — has it been served?”. “Yes, it's served” moves the order to `SERVED`; “Not yet” keeps it `READY` and raises one deduped Admin alert. |
| Received confirmation prompt | Implemented / Tested | After service, the tracking page asks “have you received it?” with “Yes, I've received it” / “Not yet”. Confirmation is idempotent; duplicate taps do not rewrite `receivedAt` or re-notify. |
| “Not yet” assistance paths | Implemented / Tested | A “Not yet” at Ready keeps the order `READY`; a “Not yet” at Served keeps it `SERVED`. Each creates one pending Admin alert, and confirming service/receipt resolves the guest alert. No timer advances the order. |
| No-response fallback | Implemented / Tested | A guest who never answers leaves the order `READY` (or `SERVED` after service); manager/owner can still serve/close it. Payment and session close are never blocked by the prompt. |
| Multi-order independence | Implemented / Tested | Confirming one order never changes sibling orders in the same table session. |
| Request bill + session preview | Implemented / Tested | `REQUEST_BILL` raises one open bill alert per table. `/api/sessions/[id]/bill` returns an itemized, authoritative preview (items, subtotal, tax, service, discounts, paid/unpaid). Preview and request never mark anything paid. |
| Tracking redesign | Implemented / Tested | Shared timeline (New → Preparing → Ready → Received → Finished; the separate Served row was removed), live ETA, ready service prompt, received confirmation, per-order totals, table-bill preview, assistance panel, loyalty card, multi-order switcher, mobile-first layout. |
| Relational schema for Received | Implemented, not applied | `supabase/migrations/0003_order_received_lifecycle.sql` adds `received`, `received_at`, `served_response`, `served_response_at`. Runtime still uses JSONB `app_states`. |

## 12. Integrated lifecycle extensions (2026-12-08)

| Feature | Status | Notes |
|---|---|---|
| Guest token bound to order mutations | Implemented / Tested | `assertGuestMutationScope` rejects confirm-served / not-served / confirm-received / not-received / feedback / bill / cash calls from a different browser token (`404`). Legacy tokenless demo rows remain accessible. |
| Cash at reception | Implemented / Tested | `REQUEST_CASH_PAYMENT` creates one pending cash record and `cash_pending`; staff-only `CONFIRM_CASH_PAYMENT` settles it idempotently. Order fulfilment status is unchanged. |
| Loyalty reward codes | Implemented / Tested | A reward with a unique `LF-XXXXXX` code and configurable expiry is issued when the card fills. Staff redeem by code, reward id, or legacy activity id; single-use and expiry are enforced server-side. |
| Loyalty qualification requires payment | Implemented / Tested | Closing an unpaid order records no stamp. A later verified payment on that closed order records the visit exactly once; duplicate webhook/simulator delivery does not add another. |
| Optional loyalty consent | Implemented | Enrollment accepts optional name/phone and explicit consent; guest snapshots never expose phone or consent. No marketing delivery exists. |
| Business type + fulfilment config | Implemented / Tested | Owner/manager `UPDATE_BUSINESS_PROFILE` with restaurant/café/bakery labels and canonical modes (restaurant `table`/`counter`, café adds `pickup`, bakery `counter`/`pickup`). Invalid combinations are rejected or normalised. Operational pickup/preorder workflows are **not** built. |
| Relational schema for extensions | Implemented, not applied | `supabase/migrations/0004_integrated_lifecycle.sql` adds business type/fulfilment, guest token/consent, cash payment fields, payment intents, loyalty rewards/stamps, notifications, and RLS baseline. |
| Lint command | Not configured | `npm run lint` invokes `next lint`, but the repository has no ESLint config or dependency; the command opens the interactive setup prompt. Typecheck and build are the static checks used. |

