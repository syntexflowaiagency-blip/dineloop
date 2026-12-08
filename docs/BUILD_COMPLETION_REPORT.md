# TableFlow — Build Completion Report

**Date:** 2026-12-02
**Scope:** Close the code-level items in `docs/FINAL_REPOSITORY_VERIFICATION.md`: staff authentication, server-derived authorization, tenant/API data boundaries, Supabase policy hardening, two UX fixes, and regression coverage.
**Status:** All scoped code changes are implemented. `npm run typecheck`, `npm test` (36/36) and `npm run build` (33 routes) pass. No external infrastructure was configured, no live payment or device testing was performed, and nothing was deployed.

---

## 1. Implemented features

| Area | What now exists |
|---|---|
| Staff sign-in | `/login` page plus `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`. Requirement: a seeded staff account and password. |
| Password storage | Salted **scrypt** hashes only (`scrypt$<salt>$<hash>`). Plaintext passwords are never stored, returned, logged or embedded in client code. |
| Server-managed sessions | HMAC-SHA256 signed, `HttpOnly`, `SameSite=Lax` cookie (`tf_session`, 8-hour TTL, `Secure` in production) backed by a server-side session registry that is checked on every request. |
| Session lifecycle | Sessions expire, can be revoked by logout, and are rejected if the token signature is wrong, the payload is expired, the session id is unknown/revoked, or the staff account is disabled. |
| Server-derived identity | Every authenticated request re-reads the staff record: role and `restaurantId` always come from the server, never from the cookie payload or the request body. |
| Role-based access control | Central permission table for the whole mutation surface, plus staff-only API guards. Roles: `owner`, `manager`, `kitchen` (the legacy `waiter` type is retained only for schema/regression compatibility). |
| Route protection | Admin (`/admin/*`), Kitchen (`/kitchen`) and Café setup (`/setup`) render behind a `StaffGate` that checks the session; the APIs they call enforce the same rules independently. |
| Scoped reads | `GET /api/state` returns the full tenant snapshot only to a verified staff session. Guests receive a table/guest-token-scoped view. |
| Guest Wi-Fi boundary | Wi-Fi credentials are no longer part of any tenant snapshot; `/api/wifi?table=N` serves them only for a valid, active table when Wi-Fi is enabled. |
| QR API protection | `/api/tables/qr` and `/api/tables/[id]/qr` require an owner or manager session. |
| Supabase hardening | `supabase/migrations/0002_lock_down_app_states.sql` removes anonymous `app_states` access (not applied anywhere). |
| UX fixes | Explicit table picker when `?table=` is absent; admin order modal follows `?order=` changes. |
| Regression suite | 36 API/integration tests, including 9 new authentication/API-security tests; the existing MVP flows were migrated to the authenticated boundary rather than removed. |

---

## 2. Modified files

### Created
| File | Purpose |
|---|---|
| `lib/auth/password.ts` | scrypt hash/verify helpers. |
| `lib/auth/accounts.ts` | Server-only staff account store (`data/staff-accounts.json`, seeded with hashed demo passwords). |
| `lib/auth/session-store.ts` | Durable session registry (create / validate / revoke). |
| `lib/auth/session.ts` | Signed session token, cookie helpers, session resolution. |
| `lib/auth/permissions.ts` | Mutation → permission table and `authorizeMutation()`. |
| `lib/auth/index.ts` | `getStaffSession`, `requireStaff`, `demoAuthEnabled`. |
| `lib/server/scope.ts` | Guest/customer data boundary and `sanitizeSnapshotForViewer()`. |
| `app/api/auth/login/route.ts` | Credential verification, rate limited, issues the session cookie. |
| `app/api/auth/logout/route.ts` | Revokes the server session and clears the cookie. |
| `app/api/auth/session/route.ts` | Describes the current staff session (no secrets). |
| `app/api/auth/demo-login/route.ts` | Development-only demo sign-in; refuses in production, against Supabase, or with `TF_DEMO_AUTH=off`. |
| `app/api/wifi/route.ts` | Table-scoped guest Wi-Fi credentials. |
| `app/login/page.tsx` | Staff sign-in screen (with demo account hints only when demo mode is on). |
| `components/auth/staff-gate.tsx` | Client-side staff route gate. |
| `app/admin/layout.tsx` (rewritten) | Wraps admin screens in `StaffGate`. |
| `app/kitchen/layout.tsx` | Kitchen gate (owner/manager/kitchen). |
| `app/setup/layout.tsx` | Café setup gate (owner/manager). |
| `supabase/migrations/0002_lock_down_app_states.sql` | Removes anonymous snapshot access. |
| `docs/BUILD_COMPLETION_REPORT.md` | This report. |

### Edited
| File | Change |
|---|---|
| `app/api/mutations/route.ts` | Derives role from the session, discards client `role`/`restaurantId`, rejects `RECORD_PAYMENT` and the server-only payment mutations, scopes guest responses. |
| `app/api/state/route.ts` | Full snapshot for staff only; scoped snapshot for guests. |
| `app/api/tables/qr/route.ts`, `app/api/tables/[id]/qr/route.ts` | Require owner/manager session. |
| `components/providers/snapshot-provider.tsx` | Sends `?table=` + `x-guest-token`, reads `/api/auth/session`, exposes `staff`, `signOut`. |
| `components/layout/admin-shell.tsx` | Signed-in role badge and **Sign out**. |
| `components/layout/demo-banner.tsx` | Copy now states that staff screens require a session. |
| `components/customer/wifi-panel.tsx` | Loads credentials from `/api/wifi?table=`. |
| `app/menu/[restaurantSlug]/page.tsx` | No silent default table; picker writes `?table=` into the URL. |
| `app/admin/orders/page.tsx` | `detailId` follows the `?order=` query; View/close keep the URL in sync. |
| `app/page.tsx` | Staff entry cards go through sign-in; live totals only for staff; reset requires staff. |
| `lib/domain/rules.ts` | Managers may also start preparation / mark ready (needed once the kitchen screen runs on a real session). |
| `.env.example`, `.gitignore` | Document `SESSION_SECRET`/staff passwords/demo flag; ignore credential and session stores. |
| `tests/api.test.mjs` | Authenticates as staff where required; all MVP regression tests retained; 9 new security tests. |
| `docs/FEATURE_STATUS.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/TEST_RESULTS.md`, `docs/FINAL_IMPLEMENTATION_REPORT.md` | Reconciled with this sprint. |

---

## 3. Authentication architecture

```
Browser  ──POST /api/auth/login {username,password}──▶  route handler
                                                         │ authenticate() → scrypt verify
                                                         │ createSessionRecord() → data/auth-sessions.json
                                                         ▼
                                            Set-Cookie: tf_session=<signed payload>; HttpOnly; SameSite=Lax
Browser  ──any request (cookie)──▶  getStaffSession(request)
                                      ├─ HMAC-SHA256 signature check
                                      ├─ exp check
                                      ├─ session registry: exists? revoked? expired?
                                      └─ staff account: exists? active?
                                   → { staffId, name, role, restaurantId }
```

- **Provider-agnostic seam:** `authenticate()` and `findAccountById()` in `lib/auth/accounts.ts` are the only identity-provider calls. Replacing them with Supabase Auth (or another IdP) leaves `authorizeMutation`, `requireStaff` and the data scoping unchanged.
- **Why a session registry:** a signed cookie alone cannot be revoked. Logout marks the session record revoked, so a copied cookie stops working immediately.
- **Production guard:** `SESSION_SECRET` (≥16 chars) is required when `NODE_ENV === 'production'`; without it session creation/validation fails with `503 AUTH_CONFIG` instead of using a public fallback.
- **Demo experience preserved:** `LocalDemoAdapter` + development + `TF_DEMO_AUTH != off` enables `/api/auth/demo-login`, which the landing page uses for one-click Admin/Kitchen access. It is not an authentication fallback for pilots: it is disabled in production builds and when Supabase is the active adapter.
- **Seeded accounts (local development only):** `owner / demo-owner-pass`, `manager / demo-manager-pass`, `kitchen / demo-kitchen-pass`, overridable via `TF_SEED_*_PASSWORD` before first start. They must be changed/disabled before any shared deployment.

---

## 4. Authorization rules

| Mutation / resource | Guest (`customer` pinned) | Kitchen | Manager | Owner |
|---|---|---|---|---|
| `PLACE_ORDER`, `CREATE_ASSISTANCE`, `CREATE_FEEDBACK`, `IDENTIFY_LOYALTY` | ✅ | ✅ (pinned to customer) | ✅ (pinned to customer) | ✅ (pinned to customer) |
| `TRANSITION_ORDER` | ❌ 401 | ✅ start/ready only (domain 403 otherwise) | ✅ serve/close/cancel + start/ready | ✅ |
| `MARK_NOTIFICATION_READ` | ❌ 401 | ✅ | ✅ | ✅ |
| Menu, category, group, table, settings, branding, profile, import, staff, customer, loyalty redemption, delay, close session | ❌ 401 | ❌ 403 | ✅ | ✅ |
| `RESET` | ❌ 401 | ❌ 403 | ❌ 403 | ✅ |
| `RECORD_PAYMENT` | ❌ 403 `PAYMENT_VERIFICATION_REQUIRED` | ❌ 403 | ❌ 403 | ❌ 403 |
| `CREATE_PAYMENT_INTENT` / `APPLY_PAYMENT_EVENT` / `CANCEL_PAYMENT_INTENT` on `/api/mutations` | ❌ 403 | ❌ 403 | ❌ 403 | ❌ 403 (server routes only) |
| `GET /api/state` | scoped snapshot | full | full | full |
| `/api/tables/qr`, `/api/tables/[id]/qr` | ❌ 401 | ❌ 403 | ✅ | ✅ |
| `/admin/*`, `/kitchen`, `/setup` pages | redirect to `/login` | kitchen only for `/kitchen` | admin + kitchen + setup | all |

Unauthenticated staff actions return **401**; authenticated but under-privileged actions return **403**; invalid order transitions still return **409** (the domain layer checks transition validity before role, so ordering of failures is preserved).

---

## 5. API security changes

- **Role/tenant are never trusted from the client.** `/api/mutations` rewrites `role` from the verified session (guests are pinned to `customer`) and drops any top-level `restaurantId` and all entity-level `restaurantId` values that the reducer would otherwise accept (the reducer already re-stamps `snapshot.restaurant.id`).
- **Payment settlement path is closed.** `RECORD_PAYMENT` is rejected with `PAYMENT_VERIFICATION_REQUIRED`; the payment intent lifecycle remains server-route-only (`/api/payments/intent|verify|webhook|simulate|cancel`).
- **`GET /api/state` boundary.** Guests receive:
  - restaurant profile and sanitized settings (Wi-Fi password blank, no payment internals),
  - active tables only (QR token blank),
  - active categories, menu items and customization groups,
  - sessions/orders for the presented table (`?table=N`) or their own guest token, with `guestToken` stripped,
  - payments/intents for those sessions only (no `processedEventIds` ledger),
  - their own loyalty activity and a phone-less customer record,
  - no staff, no other customers, no notifications.
- **Response body scoping applies to mutations too**, so a guest never receives a full snapshot back after placing an order or requesting assistance.
- **Error messages** are generic (`UNAUTHENTICATED`, `FORBIDDEN`, `PAYMENT_VERIFICATION_REQUIRED`, `INVALID_CREDENTIALS`) and never echo secrets or records.
- **Login rate limiting:** 10 attempts per IP+username per 10 minutes → `429`.
- **Secret hygiene:** `SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_*` and `PAYMENT_SIMULATOR_SECRET` remain server-only; no `NEXT_PUBLIC_*` secret was added.

---

## 6. Supabase migration details

`supabase/migrations/0002_lock_down_app_states.sql` (new, additive; `0001_initial.sql` is untouched):

1. `drop policy if exists "demo anon read snapshot"` and `"demo anon write snapshot"` on `public.app_states`.
2. `alter table ... enable row level security` and `force row level security`.
3. `revoke all on public.app_states from anon, authenticated`.
4. `grant select, insert, update, delete on public.app_states to service_role` (server adapter keeps working).
5. Removes `app_states` from the `supabase_realtime` publication (browser clients must read through the app API).
6. Documents the intended access model and manual verification queries in comments.

**This migration has not been applied to any Supabase project.** The local adapter was used for every check in this sprint.

> Consequence to plan for: with Realtime removed, browser live updates fall back to the existing polling path unless a new authenticated server-side stream is added. See §8.

---

## 7. Test results

| Command | Result |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **Pass**, 0 errors |
| `npm test` (`node --test tests/*.test.mjs`, local `next dev`) | **Pass — 36/36**, 0 failures, 0 skipped |
| `npm run build` (`next build`) | **Pass**, 33 routes compiled (adds `/login`, `/api/auth/*`, `/api/wifi`) |

New authentication/authorization tests:

1. Valid sign-in issues a session cookie; invalid credentials → 401; stored password is a salted scrypt hash.
2. Logout revokes the server session; the old cookie stops working (401).
3. Forged signature, expired token and unknown session id → 401.
4. Guests cannot run staff mutations; a kitchen session cannot run admin mutations (403); a manager presenting `role: owner` cannot reset (403).
5. Restaurant identity comes from the server session even when the payload names another tenant.
6. Guest snapshots contain no staff, customers, notifications or Wi-Fi password; QR APIs require staff.
7. A customer only receives data for the presented table or their own guest token (no phone, no consent).
8. `RECORD_PAYMENT` cannot settle an order through `/api/mutations`.
9. The demo-login shortcut refuses to authenticate outside local demo mode.

Existing MVP coverage was retained and adapted to authenticated calls (not deleted): QR menu/table selection, cart pricing, order lifecycle, kitchen transitions, assistance, feedback, loyalty, session billing, payment intent/verification/idempotency, ordering pause, QR generation, setup/import/reset.

---

## 8. Remaining infrastructure requirements

1. **Supabase project:** configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only).
2. **Apply migrations:** `0001_initial.sql`, then `0002_lock_down_app_states.sql`; verify `pg_policies` shows no anon/authenticated access to `app_states`.
3. **Session secret:** set `SESSION_SECRET` (≥32 random characters) for any production build.
4. **Staff accounts:** replace seeded passwords, disable unused accounts, decide whether to migrate `lib/auth/accounts.ts` to Supabase Auth before onboarding non-demo staff.
5. **Realtime:** with `app_states` removed from the publication, either accept polling or add an authenticated server-sent stream/route.
6. **Razorpay:** `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, HTTPS webhook URL, provider set to `razorpay_sandbox` in `/admin/settings`.
7. **HTTPS origin** for Secure cookies and Razorpay webhooks.
8. **Backups/retention** for `data/*.json` if the local adapter is used in a pilot (not recommended beyond a single-device demo).

---

## 9. Remaining known limitations

- **Identity store is file-backed.** Staff accounts and sessions live in `data/staff-accounts.json` and `data/auth-sessions.json`. That is fine for one Node process; a multi-instance deployment needs Supabase Auth or a shared session store.
- **No Supabase Auth integration yet.** The seam exists but has not been implemented or tested against a live project.
- **No server-side middleware.** Page protection is a client gate plus API enforcement. A visitor can request admin HTML/JS but cannot read tenant data or mutate anything without a session. A Next.js middleware/proxy check is recommended before a public pilot.
- **Multi-instance rate limiting:** the login limiter is in-process memory.
- **Guest table-scoped reads:** orders for the presented table are visible to anyone who presents that table number (the QR model). Guest tokens additionally scope their own orders. Deep links (`/orders/[id]`, `/bill/[id]`) rely on the `?table=` parameter or the remembered table cookie.
- **`app_states` is still one JSONB document per restaurant**; the relational schema is not yet used by the adapter.
- **Payments:** Razorpay live sandbox network flow, real modal, webhooks and refunds remain unverified; there is no reconciliation/refund screen; no split bills.
- **Devices:** physical QR scanning, printing, Wi-Fi and multi-device sync were not tested. No browser click-through of the new UI was performed in this sprint; verification was typecheck + API tests + production build.
- **Demo login** is intentionally available in development with the local adapter; it must stay off for pilots (`NODE_ENV=production` or `TF_DEMO_AUTH=off`).

---

## 10. Exact next steps before a real restaurant pilot

1. Provision Supabase; set the three environment variables; apply `0001` then `0002`; confirm `app_states` is unreachable with the anon key.
2. Set `SESSION_SECRET`; replace the three seeded staff passwords (`TF_SEED_*` or by editing the account store before first start); sign in once per role and confirm admin/kitchen access and 401/403 behaviour.
3. Decide the pilot identity plan: either migrate `lib/auth/accounts.ts` to Supabase Auth, or accept the single-process file store for a single-venue deployment.
4. Add Razorpay test keys + HTTPS webhook; run a real test-mode payment, dismissal, failure and webhook retry from the bill screen.
5. Run the physical-device checklist in `docs/FINAL_IMPLEMENTATION_REPORT.md` §6 (QR print/scan, two phones one table, kitchen/admin tablets, connectivity loss).
6. Verify live updates with the chosen realtime strategy (polling accepted, or authenticated stream added).
7. Click through the new sign-in, table picker and admin order-notification flows in a browser (not done in this sprint).
8. Only then point a public URL at the deployment and place QR stands on tables.
