# DineLoop — MVP Backlog

Date: 2026-12-14
Branch: `mvp/supabase-live`

Items discovered or deliberately deferred while taking DineLoop live on Supabase
and Cloudflare. Everything here is **out of the current MVP cut**; nothing in
this list blocks serving a single café with cash payments.

## 1. Payments

- **Cash only.** `restaurant.settings.payments` ships as
  `{ provider: 'none', cashEnabled: true, upiEnabled: false }`.
  `CREATE_PAYMENT_INTENT` is wired but intentionally returns `409` with provider
  `none`. The cash path (`REQUEST_CASH_PAYMENT` → `CONFIRM_CASH_PAYMENT`) is the
  only live settlement route.
- **Razorpay is out of scope for this cut.** No keys were provided and no order,
  checkout, verify or webhook code path was exercised against Razorpay.
- **No split bills / partial payments.** A table session is settled as a whole.
- **No refunds or reconciliation console.** Refund state exists on the model but
  there is no admin queue for unmatched payments.
- **No invoices, GST breakup or printed receipts.** The bill page is a summary.

## 2. Concurrency & data layer

- **Optimistic writes retry up to 24 rounds.** `SupabaseAdapter.apply` uses
  `retryOptimisticUpdate(..., 24)`. A 16-request simultaneous `PLACE_ORDER`
  burst was verified against the live project with `accepted=16, conflict=0`.
  Larger bursts on a very slow link can still surface `409 CONFLICT`; the guest
  UI shows a retry affordance rather than losing the order. Implication: every
  accepted write rewrites the whole `app_states` JSONB row.
- **One snapshot row per restaurant.** The adapter reads and writes the full
  JSONB document; relational tables exist but are not yet the source of truth.
  This is fine for a single café and does not scale to many concurrent venues on
  one row without moving to per-entity tables.
- **Whole-snapshot write cost.** Each mutation serialises the entire tenant
  document (menus, orders, customers). Watch row size as order history grows;
  pruning/archival is not implemented.
- **Test residue in the login limiter.** The data-path test deliberately trips
  the lockout, which leaves up to 10 hashed limiter rows
  (`HMAC(SESSION_SECRET, ip \0 email)`). They contain no plaintext identity and
  expire through the 10-minute window, but they are not swept by the test.

## 3. Authentication & accounts

- **Single tenant per deployment.** `SUPABASE_RESTAURANT_ID` pins the whole
  server process to one restaurant. Multiple venues require separate Cloudflare
  Workers (or a routing layer that selects the tenant before the adapter loads).
- **Staff accounts are provisioned, not self-served.** Public signup is disabled
  at the Auth project level (`auth.enable_signup=false`, minimum password
  length 12). Owner/manager/kitchen users are created by
  `scripts/provision-restaurant.mjs` through the Auth Admin API; there is no
  invite email flow yet.
- **No password reset email delivery.** Auth SMTP is not configured, so
  "forgot password" is not available to staff. Rotation is done operationally
  via `provision-restaurant.mjs --rotate-passwords`.
- **No staff account management UI.** Adding or deactivating a staff member means
  re-running the provisioning script and updating `staff.account_status`.
- **Guest identity is a browser token.** Clearing storage or switching phones
  starts a new guest token until staff link it to a loyalty record.

## 4. Infrastructure

- **`workers.dev` only.** The deployment is verified on the generated
  `*.workers.dev` hostname; no custom domain, DNS or TLS setup was done.
- **Tokyo region.** Project `hyytbrlonmreoqxaovew` is in `ap-northeast-1`, not
  `ap-south-1`. Acceptable for verification, but an India-region project should
  be recreated before a production café goes live to cut database latency.
- **Free-tier project pausing.** An idle Supabase free project can pause; the
  deployment has no wake-up or alerting around that. `/api/health` returns `503`
  when the database is unreachable so an external uptime check can catch it.
- **No monitoring beyond `/api/health`.** No log drain, error tracker, metrics
  dashboard or alert routing.
- **No backup/restore drill.** Daily Supabase backups are whatever the plan
  provides; no restore has been rehearsed.
- **No CI pipeline.** Typecheck, lint, unit tests, Playwright e2e, the OpenNext
  build and `wrangler deploy --dry-run` are run manually (documented in
  `docs/MVP_STATUS.md`).

## 5. Product surface

- **No physical QR pilot.** QR tokens and URLs are generated per table (43-char
  base64url, unique, 15 tables verified) and the print sheet/PNG/CSV exports
  work, but no printed label has been scanned on a real phone on café Wi-Fi.
- **No kitchen printer / KOT device.** Kitchen tickets are on-screen only.
- **Notifications are snapshot-derived.** Staff notifications live inside the
  tenant document and are refreshed by polling; there is no push channel.
- **No image uploads.** Menu items use URLs from the starter menu; there is no
  upload pipeline or image optimisation step.
- **No multi-language menu or tax configuration.**
