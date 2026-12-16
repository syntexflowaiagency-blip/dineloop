# DineLoop MVP Readiness Audit

**Audit date:** 2026-12-14
**Scope:** Current repository source and configuration, documented test evidence, non-secret local environment metadata, and safe project cleanup.
**Decision:** **Not yet verified as ready for a deployed MVP.** Much of the customer, kitchen and admin workflow is implemented, but Cloudflare, Supabase and Razorpay live state could not be inspected. Treat the deployed environment as **test-only** until the P0 checks below are completed.

## 1. Scope and safety

- No application logic, database migrations, production settings, secrets, database records or DNS were changed.
- Secret values were not read or printed. Local environment-variable names were checked only.
- The production Worker could not be queried, so its URL, deployment version, bindings, variables, secret names and logs are **unknown**, not confirmed absent.
- Supabase project access and migration history could not be queried. No migration or database operation was attempted.
- The browser tab supplied with the workspace resolved to a Chrome error page; the local port 3000 probe also failed. This is not a test of the deployed app.
- The local `data/*.json` files were preserved. The pre-existing untracked `docs/REFERENCE_REPO_AUDIT.md` was preserved and not included in this audit's Git changes; no unrelated untracked file was removed.

## 2. Executive findings

### P0 — Deployment, database and payment go/no-go gates

1. **Live deployment state is unverified.** `wrangler whoami`, deployment listing and secret-name listing were blocked because no Cloudflare API token/login was available. No deployed URL was present in the repository configuration. Runtime logs and Cloudflare dashboard settings were not accessible.
2. **Live Supabase state is unverified.** `supabase projects list` was blocked because no Supabase access token was available; there is no `supabase/config.toml` or local `.env.local`. Do not assume migrations, Auth, RLS or tenant isolation are active remotely.
3. **Check the active payment provider before accepting real orders.** The seed default is `local_simulator` (`lib/domain/seed.ts`). If the deployed tenant still uses it, a guest can call the public simulator endpoint for their own payment intent and request a server-generated simulated success; the simulator also has a built-in fallback signing secret. This is suitable only for isolated testing, not proof or receipt of money. The deployed setting was not inspected. Use Razorpay test mode for gateway testing, or disable digital payment until configured.
4. **Verify migration sequence and security before storing real data.** Migration `0001_initial.sql` creates demo anonymous snapshot policies. `0002_lock_down_app_states.sql` removes them and restricts the snapshot table; `0008_staff_auth_sessions.sql` adds the staff session registry and shared login limiter. Their remote application status is unknown. Compare the remote migration history before applying anything.

These are **verification blockers**, not evidence that the remote deployment is currently misconfigured.

### P1 — Core deployed workflows needing live setup or proof

- Supabase-backed persistence and staff sign-in are implemented, but real database/Auth round trips and session revocation have not been verified.
- Razorpay sandbox order creation, Checkout verification and webhook verification are implemented, but no credentials or real test-mode flow were available. Refunds are ledger-only and do not call Razorpay.
- A stable public HTTPS origin must be confirmed before printing QR codes. `PUBLIC_APP_URL` is optional in code (the request origin is the fallback), but a changing preview URL can invalidate printed codes.
- Supabase staff identities must be provisioned and linked to an active `staff.auth_user_id` row outside the DineLoop staff editor. The app does not create or invite Auth users.

### P2 — Important incomplete or unverified capabilities

- The dedicated legacy `/service` waiter screen was removed. Admin has assistance and serving queues, but there is no dedicated waiter-assisted order-entry interface. The `waiter` role remains in types/compatibility paths.
- There is no Supabase Storage or R2 upload pipeline. Logo uploads use data URLs and menu images may be externally hosted; this is not durable object storage and can increase snapshot size.
- No email, SMS or WhatsApp delivery provider is implemented. Notifications are in-app/polling only; outbound messaging is not required by the current code path.
- Multiple simultaneous orders are represented in the kitchen workflow, but no live multi-instance/load/concurrency test was performed.
- Table sessions, cash attestation and ledger changes are implemented. There is no cash-drawer reconciliation, external gateway refund, split/partial settlement or automated refund reversal for loyalty.
- Supabase Realtime support exists as a helper, but the inspected `SnapshotProvider` currently selects polling (`createPollingRefreshStrategy`, 1.8 s default). Do not rely on Supabase Realtime without separately confirming the deployed client path.

### P3 — Polish and operational follow-up

- Physical QR scanning, print layout, mobile-device workflows, PDF printing and accessibility/load testing remain unverified.
- Documentation is inconsistent: older architecture/limitation reports describe demo-role auth or no auth, while current source includes staff sessions; README describes Realtime/Storage that were not observed in the active runtime path. Use this report and the 2026-12-13 environment setup as the current status references.
- `npm run lint` currently passes with six existing warnings: two internal-navigation warnings and four image-optimization warnings.

## 3. Cloudflare deployment audit

### Source/configuration findings

[`wrangler.jsonc`](./wrangler.jsonc) configures Worker `dineloop`, OpenNext entry `.open-next/worker.js`, static assets binding `ASSETS`, `nodejs_compat`, `global_fetch_strictly_public`, and observability. It declares `DATA_ADAPTER=supabase`, `TF_DEMO_AUTH=off`, and `keep_vars=true`. No R2, D1 or Durable Object binding is configured; the app does not require these in the current design.

The local source tree has `.env.example` and `.dev.vars.example`, but no `.env.local` or `.dev.vars`; no relevant local process variables were present. This says nothing about Cloudflare runtime variables.

### Live inspection results

| Check | Result |
|---|---|
| Wrangler identity | Blocked: no `CLOUDFLARE_API_TOKEN` / authenticated Wrangler session |
| Deployment list for `dineloop` | Blocked by the same access requirement |
| Cloudflare secret names | Blocked; no remote names were returned |
| Worker environment variables/bindings | Not inspected remotely |
| Worker URL, custom domain, deployment/version | Unknown; not present in the checked-in config |
| Runtime/observability logs | Not inspected; no Cloudflare Logs read access |
| Shared browser page / local port 3000 | Chrome error page; localhost HTTP probe failed |

`observability.enabled=true` is a source-level setting, not proof that logs are available or error-free. Do not treat a successful local build or Workerd preview as proof of deployment.

### Local-to-Cloudflare differences to account for

- Local development defaults to file-backed `LocalDemoAdapter`, local staff records and local sessions. Cloudflare must use Supabase; Workers do not provide the app's writable local `data/` filesystem.
- `NEXT_PUBLIC_*` values are build-time values in a Next.js build; server-only keys are runtime secrets. Configure them in the appropriate Workers Builds or Worker settings, not in Git.
- `DATA_ADAPTER=supabase` and `TF_DEMO_AUTH=off` are in the checked-in config. Confirm that deployment build/runtime settings do not override them.
- Public QR URL resolution falls back to the request origin if no public URL variable is set. Confirm that origin is the permanent HTTPS hostname before printing QR material.

## 4. Supabase, Auth, RLS and tenant audit

### Code-level state

- `SupabaseAdapter` reads/writes one JSONB `app_states` snapshot per configured restaurant and uses version compare-and-swap retries. Normal app writes do not use the normalized relational tables as the main data path.
- Production configuration fails closed when the Supabase URL or server service-role key is missing.
- Staff sign-in uses Supabase Auth email/password, then derives role and tenant from an active `staff` row linked to the Auth user. Session records and shared login-rate limiting rely on migration `0008`.
- Staff API mutations derive role from the verified server session; a request-body role or restaurant ID is not trusted. Guest responses are scoped/sanitized in the inspected API code.
- The adapter uses a service-role key, which bypasses database RLS; tenant scoping in the adapter and API is therefore a critical application boundary. Live cross-tenant enforcement has not been demonstrated.
- Migration source `0002` removes the anonymous `app_states` read/write policies introduced by `0001`. Verify `0002` is applied before exposing real data.

### Remote status

`supabase projects list` returned an access-token-required error. The remote project, database availability, migration history, RLS policies, Auth provider settings, user links, session registry, rate-limit RPC and tenant rows could not be checked. Migrations `0001`–`0008` exist locally; none are claimed as applied remotely.

Before any migration action, compare remote history with all eight checked-in migrations. Do not apply a migration blindly or edit an already-applied migration.

## 5. External integrations

| Integration | Implemented in source | Configured here / remotely | Test evidence | Status |
|---|---|---|---|---|
| Supabase Postgres | Yes: scoped JSONB snapshot adapter | Local credentials absent; remote unknown | Mock/PostgREST contract and Workerd evidence are documented, not live | **Implemented; live verification blocked** |
| Supabase Auth / staff sessions | Yes: Supabase password auth, linked staff rows, signed cookie, DB session registry | Requires runtime keys, linked users and migration 0008; remote unknown | Mocked contract tests documented; not live | **Implemented; live verification blocked** |
| RLS / tenant isolation | Migration policy source and adapter tenant scope present | Remote migration/policy state unknown | Source/contract and two-tenant mock evidence only | **Not live-verified** |
| Razorpay sandbox | Yes: server-side order creation, checkout signature verification, raw-body webhook verification | No local test credentials; remote unknown | Local simulator and mocked/contract evidence documented; no Razorpay network flow | **Implemented; gateway test blocked** |
| Razorpay refunds | Partial: authorized route records DineLoop ledger refund | No gateway refund call/configuration | No remote refund test | **Incomplete: manual gateway reconciliation required** |
| QR generation | Yes: PNG/SVG and bulk toolkit; per-table QR token support | Public origin not confirmed remotely | API coverage documented; no physical scan | **Implemented; physical/deployment verification blocked** |
| Email/SMS/WhatsApp | No provider/send code found in app, components or `lib` | No credentials/config required by current code | Not applicable | **Not implemented; not an MVP blocker unless outbound delivery is required** |
| Image/file storage | No upload integration found; data URLs/external image URLs used | No Supabase Storage/R2 binding | No storage test | **No durable storage integration** |
| Cloudflare observability | Configured in source | Remote access unavailable | No production logs inspected | **Configured in source; live state unknown** |

## 6. Workflow readiness

Evidence in this section separates current source from prior local test records. The latest retained test report is dated 2026-12-10; it is not a live Cloudflare/Supabase result.

| Workflow | Source status | Evidence / live gap |
|---|---|---|
| Customer QR/menu, browse and customizations | Implemented | Menu, item options and QR routes exist; deployed origin and physical scans unverified |
| Cart and place order | Implemented | Server-side validation/pricing and guest token scope; local API test history, not rerun here |
| Track preparing/ready/served/received | Implemented | Order state flow and customer tracking exist; polling path; live Worker not checked |
| Request staff assistance | Implemented | Customer request and Admin queue exist; no dedicated waiter app |
| View bill and pay | Implemented for sandbox/simulator | Simulator can falsely represent settlement if enabled; Razorpay test flow not run |
| Receipt and feedback | Implemented | Printable/PDF receipt and feedback paths exist; real printer/print rendering unverified |
| Loyalty stamps/rewards | Implemented | Snapshot-backed card and redemption paths; no external messaging and no refund reversal |
| Kitchen multiple-order board | Implemented | KDS supports multiple active tickets and status transitions; no live concurrency/load test |
| Admin sign-in and protected operations | Implemented in code | Worker middleware/API guards plus Supabase Auth provider; production configuration and live session revocation unknown |
| Menu/categories/prices/availability | Implemented | Admin mutation paths exist; no live DB test |
| Tables, QR and sessions | Implemented | Session lifecycle and QR token source present; stable public URL and physical scan not checked |
| Billing, cash and digital payments | Partial | Cash is staff-attested; gateway sandbox needs credentials; refund is ledger-only |
| Staff and permissions | Partial | Staff records/roles editable; Supabase Auth account creation/linking is a separate manual step |
| Customers, loyalty, feedback and analytics | Implemented in app snapshot | No external CRM/analytics service; no live data verification |
| Waiter-assisted order entry | Missing dedicated interface | Legacy `/service` was removed; admin can handle floor requests but there is no waiter order-entry surface |

## 7. Credential and configuration checklist

Do not paste credential values into chat or commit them. Configure them directly in Cloudflare/Supabase dashboards or an authorized local CLI environment. The remote presence of each item is **unknown** until the read-only inspection access is granted.

| Service | Exact value / setting | Obtain from | Configure in | Public or secret | Feature / safe verification |
|---|---|---|---|---|---|
| Cloudflare audit access | Read-only API token with Workers Scripts read and Workers Logs/Observability read permissions | Cloudflare Dashboard → My Profile → API Tokens | Authorized local Wrangler session or secure local `CLOUDFLARE_API_TOKEN`; **not** a Worker runtime secret | **Secret** | Enables deployment, secret-name and log inspection. Verify using `wrangler whoami`, `wrangler deployments list --name dineloop`, `wrangler secret list --name dineloop`, and a bounded error-log query; never print token or secret values. |
| Supabase CLI audit access | `SUPABASE_ACCESS_TOKEN` | Supabase account → Access Tokens | Secure local CLI environment only; **not** a Worker app secret | **Secret** | Enables project/migration metadata inspection. Verify with `supabase projects list` and migration history after selecting the authorized project. |
| Supabase project | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project Settings → API | Workers Builds build-time variable (also needed by server runtime) | **Public URL** | Server adapter/Auth endpoint. Verify hostname/project identity only; never expose keys. |
| Supabase staff Auth | `SUPABASE_AUTH_ANON_KEY` (Supabase publishable/legacy anon key) | Supabase Project Settings → API | Cloudflare Worker runtime variable; code consumes it server-side under this name | **Public/publishable key**, not service-role secret | Staff email/password sign-in. Verify a provisioned test user can sign in; do not put under a `NEXT_PUBLIC_*` name in this architecture. |
| Supabase persistence | `SUPABASE_SERVICE_ROLE_KEY` | Supabase Project Settings → API | Cloudflare Worker runtime secret | **Secret / privileged** | Server-only `app_states` access. Verify only by successful server health/read/write using a test tenant; never log or return the value. |
| Supabase tenant | `SUPABASE_RESTAURANT_ID` | Existing `public.restaurants` row / authorized project owner | Cloudflare Worker runtime variable | **Non-secret identifier** | Selects the single tenant snapshot. Verify the row and `app_states` tenant match; never select a real row without owner authorization. |
| Worker session signing | `SESSION_SECRET` (at least 32 random characters; same value across Worker instances/versions) | Generate with a trusted cryptographic generator/password manager | Cloudflare Worker runtime secret | **Secret** | Signs staff session cookies and rate-limit keys. Verify sign-in, session persistence/revocation and absence of `AUTH_CONFIG`; never log the secret. |
| Public QR origin | `PUBLIC_APP_URL` (stable `https://` origin) | The chosen Cloudflare `workers.dev` or custom-domain URL | Cloudflare Worker runtime variable | **Public URL** | QR links and printed codes. Safely verify a generated QR URL uses the intended host; do not print codes until stable. |
| Build demo mode | `NEXT_PUBLIC_DEMO_MODE=false` | Project deployment decision | Workers Builds build-time variable | **Public flag** | Hides demo labels; verify the deployed UI label. It is not an authorization control. |
| Razorpay Checkout | `RAZORPAY_KEY_ID` (`rzp_test_…`) | Razorpay Dashboard with Test Mode enabled → API Keys | Cloudflare Worker runtime variable | **Public test key ID** | Creates sandbox checkout; safe verify that the returned Checkout payload includes the test key ID, never a live key. |
| Razorpay server signing | `RAZORPAY_KEY_SECRET` | Razorpay Dashboard → Test Mode API Keys | Cloudflare Worker runtime secret | **Secret** | Creates/verifies Razorpay test payments. Verify via test order/checkout only; do not print. |
| Razorpay webhook | `RAZORPAY_WEBHOOK_SECRET` and webhook URL `https://<stable-host>/api/payments/webhook` | Razorpay Dashboard → Test Mode Webhooks | Secret in Cloudflare; URL/events in Razorpay dashboard | **Secret** (URL public) | Signed webhook settlement. Send a test event and verify signature rejection/acceptance without logging body secrets. |
| Simulator (test only) | `PAYMENT_SIMULATOR_SECRET` | Generate a distinct random value if simulator is intentionally used | Cloudflare Worker runtime secret for isolated test deployment only | **Secret** | Simulator event signatures. Even with this configured, simulated success is not a real payment; do not use simulator for real customers. |
| Payment mode | Set provider to Razorpay sandbox, or `none` until ready; keep `PAYMENTS_ALLOW_LIVE` unset/false | DineLoop Admin → Settings after authorized deployment check | DineLoop tenant settings / Worker runtime policy | **Non-secret configuration** | Prevents accidental simulator/live settlement. Verify the active provider in a test tenant; do not enable live keys during this MVP audit. |

No email, SMS, WhatsApp, R2 or storage credentials are listed as missing because no such service integration is present in the current code.

## 8. Prioritized issues

| Priority | Finding | Type | Required resolution |
|---|---|---|---|
| P0 | Cloudflare deployment, runtime variables/secrets, URL and logs are unknown | Access / verification blocker | Perform authorized read-only Worker inspection; confirm deployment health and configuration |
| P0 | Supabase migration/RLS/Auth status is unknown; `0001` includes demo anon policies | Deployment/security blocker | Compare remote migration history; confirm hardened `0002` and staff-auth `0008`, then run authorized RLS/tenant tests |
| P0 | Seeded/default simulator could report a guest's payment as successful without a gateway transaction | Payment/config risk, conditional on active provider | Confirm deployed provider; use Razorpay test mode or disable payment for real traffic; treat simulator as test-only |
| P1 | No Razorpay test credentials or real gateway/webhook evidence | Missing credentials/test setup | Configure test keys and webhook, run end-to-end test matrix |
| P1 | Supabase staff identities require manual Auth-user provisioning and `staff.auth_user_id` linking | Workflow/setup gap | Provision and link test staff accounts; test roles and revocation |
| P1 | Single configured tenant; no self-service tenant routing/onboarding | Product scope limitation | Use one explicitly provisioned restaurant for MVP; multi-tenant onboarding is not available |
| P2 | No waiter-assisted order-entry UI | Feature gap | Decide whether Admin-assisted handling is acceptable or add a dedicated waiter workflow after report review |
| P2 | No durable image/file storage | Integration gap | Decide whether image uploads are required; if so, design Supabase Storage/R2 before collecting real uploads |
| P2 | Refund route updates only DineLoop's ledger | Payment operations gap | Refund through Razorpay separately and reconcile manually; implement gateway refunds only after approval |
| P2 | No outbound email/SMS/WhatsApp | Optional feature gap | Add a provider only if customer receipts/alerts require outbound delivery |
| P3 | QR scanning, print, real-device, load and accessibility checks not run | Acceptance evidence gap | Run controlled pilot checks after P0/P1 setup |
| P3 | Documentation has stale/conflicting claims and historic audit duplicates | Documentation cleanup | Treat this report plus current setup docs as authoritative; reconcile older docs after approval |

## 9. Recommended order after report review

1. Obtain a Cloudflare read-only token/session and the public Worker URL; inspect deployment, variable/secret **names**, bindings and bounded error logs without retrieving values.
2. Obtain authorized Supabase project access; inspect migration history, RLS/policies, Auth configuration and tenant rows read-only. Confirm `0002` and `0008`; compare all migrations before any change.
3. Confirm the active tenant payment provider. Keep simulator isolated to test data; set Razorpay sandbox or disable payment until configured.
4. Configure the required Supabase URL/keys, tenant ID, session secret and stable public origin in the correct Cloudflare build/runtime settings. Provision/link test staff Auth users.
5. Run staging verification: login/logout/revocation, guest and staff authorization, two-tenant isolation, table QR/order/session, kitchen transitions, billing, cash and feedback.
6. Configure Razorpay Test Mode and webhook; verify success, failure, dismissal, duplicate webhook, amount mismatch and refund reconciliation. Do not use live keys as part of this audit.
7. Test QR scans, multiple phones/staff screens, printing and connectivity against the stable deployed hostname.
8. Review the P2 feature gaps and decide whether waiter-assisted order entry, object storage or outbound messaging belongs in this MVP. No feature implementation is included in this report.

## 10. Tests and verification performed

### Freshly performed for this audit

| Check | Result |
|---|---|
| `npm run typecheck` | **Pass**, exit 0 |
| `npm run lint` | **Pass**, exit 0; 0 errors and 6 warnings |
| Non-mutating contract/unit subset (`auth-contracts`, `cloudflare-contracts`, `invoices`, `recommendations`, `refresh-strategy`, `supabase-contracts`) | **Pass**, 41/41; Node emitted module-type performance warnings |
| `npx wrangler whoami` / deployments / secret names | **Blocked**: no Cloudflare API token/login |
| `npx supabase projects list` | **Blocked**: Supabase access token required |
| Browser shared page / `127.0.0.1:3000` | **Unavailable**: Chrome error page / localhost probe failed |
| Git status before/after cleanup | Inspected; only intended tracked deletions and audit/document changes made; untracked reference audit preserved |

### Existing recorded evidence (not rerun)

- [`docs/DINELOOP_FINAL_TEST_REPORT.md`](./docs/DINELOOP_FINAL_TEST_REPORT.md), dated 2026-12-10, records typecheck, lint (six warnings), `npm test` 82/82 and Playwright 3/3. This is local `LocalDemoAdapter` evidence, not live service evidence.
- [`DINELOOP_ENVIRONMENT_SETUP.md`](./DINELOOP_ENVIRONMENT_SETUP.md), dated 2026-12-13, records Workerd tests against a temporary mock Supabase backend (32 checks). This does not verify a real Supabase project or deployed Worker.
- `npm test` and `npm run test:e2e` were **not rerun** because the repository's own setup guide says both mutate `data/demo-store.json`; those local data files were preserved.
- No production build was run for this audit. No live Worker, Supabase, Razorpay, QR scan, real printer, load or penetration test is claimed.

## 11. Cleanup record

### Deleted

**Temporary tracked test logs** (their latest pass/fail summary is preserved in the 2026-12-10 test report):

- `e2e-bakery-2.log`
- `e2e-bakery-3.log`
- `e2e-full.log`
- `test-phase57.log`
- `test-rerun.log`

**Reference archives** (no imports/dependencies found in `app/`, `components/`, `lib/`, `tests/` or `supabase/`; this cleanup removes archives, not application code):

- `cafe-app-main.zip` — unlicensed, unrelated desktop/FastAPI project; no code reused.
- `EasyQRCodeJS-master.zip` — redundant QR renderer; DineLoop uses the existing `qrcode` dependency.
- `TastyIgniter-4.x.zip` — incomplete Laravel skeleton, unsuitable for this Next.js app.
- `VoucherVault-main.zip` — unrelated GPL-3.0 voucher project; no code reused.
- `imeals-master.zip` — Parse/jQuery-era project with no transferable runtime use identified.
- `maid-cafe-master.zip` — unlicensed multi-stack project; no code reused.
- `qrcode.react-trunk.zip` and `react-qr-code-master.zip` — redundant QR component references; no dependency or imports.
- `restaurant-management-system-main.zip` — unlicensed, incompatible stack; useful research observations remain documented, but no archive is needed by the app.
- `next-shadcn-dashboard-starter-main (1).zip` — byte-identical duplicate of the retained `next-shadcn-dashboard-starter-main.zip` (SHA-256 equality verified).

### Retained reference archives

All six are research-only and are **not** application dependencies or runtime imports:

| Archive | Why retained |
|---|---|
| `free-nextjs-admin-dashboard-main.zip` | MIT dashboard/navigation and theme patterns |
| `next-shadcn-dashboard-starter-main.zip` | MIT dashboard shell/theme pattern reference |
| `ordering-management-system-main.zip` | MIT order/table workflow and item-status patterns |
| `qr-restaurant-main.zip` | MIT kitchen board and floor-operation patterns |
| `restaurant-ordering-saas-main.zip` | MIT Supabase integration pattern reference |
| `stampee-main.zip` | MIT loyalty-card/reward patterns |

The 2026-12-12 reference audit report was pre-existing and untracked, so it was preserved but not included in the cleanup changes. This report supersedes its ZIP inventory. [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) was corrected to describe the reviewed archive set and current retention status.

### Preserved / not cleaned

- No application source, SQL migration, package dependency, environment file, local demo/session JSON, `test-results/`, build output or unrelated untracked file was deleted.
- The previously untracked `docs/REFERENCE_REPO_AUDIT.md` remains.
- Older documentation reports were retained because their unique historical contents were not all proven redundant. Their contradictions are called out above rather than silently deleting them.

## 12. Remaining blockers

1. No authorized read-only Cloudflare access or public deployment URL, so remote deployment/settings/logs are unknown.
2. No authorized Supabase project access, so migration status, RLS, Auth, sessions and tenant isolation are unknown.
3. No live Razorpay test credentials/webhook or real test event; deployed provider setting is unknown.
4. No owner-provisioned/linked Supabase staff test accounts were verified.
5. No physical QR, multi-device or print test was performed.

**First configure/verify:** Cloudflare read-only access + Worker URL, Supabase project access and migration/Auth status, correct tenant/session secrets, stable public URL, and a non-simulator payment configuration for any real customer workflow. **Only after that:** run live staging end-to-end tests, resolve the waiter/storage/refund gaps according to MVP scope, then perform device and pilot acceptance.
