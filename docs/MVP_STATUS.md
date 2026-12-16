# DineLoop MVP — Live Status

Date: 2026-12-14
Branch: `mvp/supabase-live`
Supabase project: `hyytbrlonmreoqxaovew` (region `ap-northeast-1`)
Deployment: https://dineloop.syntexflow-aiagency.workers.dev

DineLoop is running end to end on real infrastructure: Supabase Postgres/Auth
for data and staff identity, a Cloudflare Worker for the app, cash-only
payments, and one provisioned café ("Quill Dining", 15 tables).

## 1. What is live

| Piece | State |
| --- | --- |
| Database schema | Migrations `0001`–`0010` applied and recorded (`supabase migration list --remote`) |
| Demo tenant | `rest_olive_kitchen` deleted by `0009`; only `rest_quill_dining` remains |
| Café tenant | `rest_quill_dining` / slug `quill-dining`, 15 tokened tables, 11 menu items, 5 categories |
| Payments | Cash only (`provider: none`, `cashEnabled: true`, `upiEnabled: false`) |
| Staff | owner / manager / kitchen Auth users, linked `staff` rows, `account_status = active` |
| Public signup | Disabled at the project level (`auth.enable_signup=false`, min password length 12) |
| App | Worker `dineloop` on `workers.dev`, `/api/health` returns `{ ok: true, adapter: "supabase" }` |

Credentials live only in `.local/staff-credentials.txt` (gitignored). Project
secrets live in `.env.local` (gitignored) and Cloudflare Worker secrets. No
secret value is committed or documented.

## 2. Security verification

- `node scripts/verify-supabase.mjs` — anonymous requests against
  `app_states` (SELECT/INSERT/UPDATE/DELETE), `staff`, `staff_auth_sessions`,
  `staff_login_rate_limits` and the `consume_staff_login_attempt` RPC all return
  `401`. **PASS**
- `app_states` has RLS enabled **and forced**; `anon`/`authenticated` hold no
  table or function privileges on any `public` table after `0010`.
  `staff_login_rate_limits` is reachable only through the security-definer RPC.
- Public signup is rejected by Auth (`HTTP 422`) during the data-path test.
- Supabase security advisor: no critical or warning findings. One info-level
  finding ("RLS enabled, no policy") covers tables intentionally reachable only
  by the service role.
- `supabase db lint --remote` reports no schema errors.

## 3. Verification runs

All of the following were executed against the real project and are green.

### Hermetic suite (demo adapter, no network)

| Check | Result |
| --- | --- |
| `npm run typecheck` | clean |
| `npm run lint` | 0 errors (existing warnings only: `<img>`, `window.location.href`) |
| `npm test` | 105 / 105 pass |
| `npm run test:e2e` | 3 / 3 pass (guest → kitchen → serve → cash → review, pickup workflow, responsive 375–1920px) |
| `npm run cf:build` | OpenNext worker built |
| `wrangler deploy --dry-run` | 148 assets, worker bundle accepted |

### Data-path test (`node scripts/test-supabase.mjs`)

Runs against two throwaway tenants on the live database, then deletes them.
Latest run: **20 / 20 PASS**, including:

- 16 simultaneous `PLACE_ORDER` writes: `accepted=16, conflict=0, stored=16`,
  unique order numbers, no lost updates.
- Wrong/missing QR token → `404`; correct token → one-table guest scope with no
  QR tokens, staff rows or Wi-Fi password in the payload.
- Kitchen can start/ready but gets `403` on serve and settings.
- Manager/owner transitions, guest receipt, close, cash request → confirm,
  loyalty visit, feedback.
- Logout and server-side session revocation both invalidate the cookie.
- Login lockout: 10×`401`, 11th `429`.
- Cross-tenant payload `restaurantId` is discarded; tenant B snapshot untouched.
- Cleanup verified: zero `test_run_%` tenants/staff/snapshots and zero test Auth
  users remain, and the café snapshot fingerprint is unchanged.

### Live smoke test (`node scripts/smoke.mjs`)

13 / 13 PASS against the deployed Worker: health, owner sign-in, guest QR
snapshot, order, kitchen start/ready, owner serve, guest receipt, close, cash
confirm, feedback, loyalty stamp, QR URLs on the `workers.dev` origin (no
localhost), marker-scoped cleanup, staff sign-out. The café snapshot reports
`orders=0, payments=0, customers=0, feedback=0, loyalty=0` after the run.

## 4. Migrations applied

| # | File | Purpose |
| --- | --- | --- |
| 0001 | `initial.sql` | Core schema, seed demo tenant, RLS policies |
| 0002 | `lock_down_app_states.sql` | Force RLS, revoke browser access, drop Realtime membership |
| 0003 | `order_received_lifecycle.sql` | Received → closed lifecycle |
| 0004 | `integrated_lifecycle.sql` | Sessions, payments, loyalty, feedback tables |
| 0005 | `mvp_fulfilment_and_loyalty_orders.sql` | Fulfilment modes and loyalty orders |
| 0006 | `recommendations_and_refunds.sql` | Recommendations and refund fields |
| 0007 | `table_qr_tokens.sql` | 43-char per-table QR tokens |
| 0008 | `staff_auth_sessions.sql` | Server-side sessions, shared login limiter RPC |
| 0009 | `remove_demo_tenant.sql` | Deletes `rest_olive_kitchen`, reasserts lockdown |
| 0010 | `service_role_grants.sql` | Service-role table grants; keeps client roles locked out |

## 5. Operational scripts

| Script | Purpose |
| --- | --- |
| `scripts/verify-supabase.mjs` | Anonymous privilege probe (expects 401 everywhere) |
| `scripts/provision-restaurant.mjs` | Idempotent café + snapshot + staff + Auth users; `--dry-run`, `--rotate-passwords` |
| `scripts/import-menu.mjs` | Merge `data/starter-menu.json` into the tenant snapshot; `--dry-run` |
| `scripts/test-supabase.mjs` | Full real-database data-path suite on throwaway tenants |
| `scripts/smoke.mjs` | Deployed end-to-end smoke + marker-scoped cleanup |

## 6. Deploy configuration

- Worker vars (public): `DATA_ADAPTER=supabase`, `TF_DEMO_AUTH=off`,
  `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_RESTAURANT_ID=rest_quill_dining`,
  `PUBLIC_APP_URL=https://dineloop.syntexflow-aiagency.workers.dev`.
- Worker secrets (set via `wrangler secret put`, never committed):
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_AUTH_ANON_KEY`, `SESSION_SECRET`.
- Redeploy: `npm run deploy`. Health check:
  `curl https://dineloop.syntexflow-aiagency.workers.dev/api/health`.

## 7. Known limitations

See `docs/BACKLOG.md`. The short version: cash-only payments, one tenant per
deployment, `workers.dev` hostname, Tokyo region, whole-snapshot optimistic
writes (24 retries), no CI, no monitoring beyond `/api/health`, no physical QR
pilot, and no Auth SMTP for password-reset emails.
