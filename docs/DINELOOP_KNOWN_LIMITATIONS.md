# DineLoop — Known Limitations

**Date:** 2026-12-13 (Cloudflare deployment preparation)
**Scope:** the current working tree after the Cloudflare deployment work. Supersedes the older `docs/KNOWN_LIMITATIONS.md` dates where they conflict.

This document records what is **not** production-ready, what could not be verified in this environment, and what remains outside the tested scope. Status words follow the checklist vocabulary: **COMPLETE AND TESTED**, **IMPLEMENTED BUT NOT LIVE-VERIFIED**, **PARTIALLY COMPLETE**, **BLOCKED**, **NOT IMPLEMENTED**.

---

## 1. Persistence, Supabase and migrations

- **Live Supabase verification is BLOCKED.** No authorised project URL, anon key, service-role key, database URL or `supabase/config.toml` is available. The Supabase adapter has mocked PostgREST and contract tests, but no live database round-trip was performed.
- **Migration status is unverified.** Migrations `0001`–`0007` are present as source, but without project access this environment cannot determine which (if any) are applied remotely. Do not treat source-level RLS checks as evidence that staging policies are active.
- **The JSONB snapshot remains the runtime write path.** `SupabaseAdapter` scopes `app_states` reads and compare-and-swap updates to `SUPABASE_RESTAURANT_ID`; the normalized relational tables remain a target schema and are not exercised by normal application writes.
- **Live RLS and tenant isolation are unproven — BLOCKED.** Automated checks assert the lock-down migration contract and tenant scoping in the adapter. A two-restaurant isolation scenario was also exercised in Workerd against a temporary local mock PostgREST/Auth backend (tenant B saw only its own state and its own QR token; tenant A credentials were rejected in tenant B). This is mock-level evidence only. A two-restaurant test against authorised Supabase staging is still required to prove live RLS and grants.
- **Local JSON adapter is single-process.** `LocalDemoAdapter` serializes writes with an in-process promise queue. It is not safe for multiple Node instances or serverless deployment.
- **E2E is non-hermetic.** `tests/e2e/dineloop.spec.mjs` mutates the business type, fulfilment modes, orders and feedback; `afterAll` sends `RESET`. A failed run can leave state behind, so order numbers and prior feedback differ between runs.
- **`app_states` is one JSONB blob per restaurant.** Concurrent writes use version-checked compare-and-swap, retry conflicts up to five times with jitter, and return 409 after exhaustion. This has deterministic unit/mock coverage but has not been load-tested against Supabase.
- **One server instance is configured for one restaurant.** The adapter is tenant-scoped and staff sessions must match that configured restaurant. There is no multi-tenant onboarding or dynamic tenant routing in one app instance.

## 2. Payments and refunds

- **No real Razorpay test-mode matrix — BLOCKED.** There are no `rzp_test_` keys and no webhook secret in this environment. Checkout, webhook signature verification and verification reads were exercised only through the local signed simulator and unit/API tests.
- **Live keys are refused by design.** `razorpayConfig()` requires `PAYMENTS_ALLOW_LIVE=true` **and** a webhook secret before a `rzp_live_` key is accepted. This is now covered by tests, but no live-key deployment was attempted.
- **Refunds are ledger-only.** `POST /api/payments/refund` records a `REFUND_PAYMENT` entry and updates the intent/payment/order totals. It intentionally does **not** call the Razorpay refunds API. An operator must reconcile the gateway manually; the ledger and gateway can diverge.
- **No dead-letter/replay queue.** Duplicate webhooks are prevented by `processedEventIds`, but a permanently failed event is not stored for replay.
- **No partial/split-item settlement.** A table session is settled as a whole through the payable-orders list. Per-item splitting, partial payments and multi-tender payment are not implemented.
- **Cash is staff-attested.** `CONFIRM_CASH_PAYMENT` records a receipt after physical collection. There is no cash drawer, shift reconciliation or gateway reconciliation for cash.
- **No real gateway failure matrix.** Timeouts, network drops, webhook retries and amount mismatches are simulated at the domain/API level, not against Razorpay.
- **Refund does not reverse loyalty.** A refunded paid order keeps its loyalty stamp/reward; there is no compensating adjustment.

## 3. Authentication, authorization and security

- **Supabase staff authentication is IMPLEMENTED BUT NOT LIVE-VERIFIED.** Supabase mode verifies email/password with Supabase Auth, then loads the active staff role and restaurant scope from the server-side `staff` row. Staff identities must be owner-provisioned and linked through `staff.auth_user_id`; the application does not create or invite users.
- **Migration `0008_staff_auth_sessions.sql` is not applied or live-verified.** It adds the Auth link, private server-side session registry, and shared rate-limit RPC. Live Auth, session persistence, database permissions and shared limiting remain BLOCKED without authorized Supabase project access.
- **Local auth remains file-backed by design.** Local accounts and sessions use JSON files and are intended for development/tests on one instance, not horizontal production scaling.
- **Middleware protects `/admin`, `/kitchen` and `/setup` with a signed, expiring cookie check.** API routes additionally validate the active server-side session and role. Middleware itself does not query session revocation state; a revoked cookie may pass the page gate until its signed expiry, but protected APIs reject it.
- **`SESSION_SECRET` is required in production.** Session creation fails closed with `503 AUTH_CONFIG` when it is missing. Use the same high-entropy secret across instances.
- **Supabase login rate limiting is database-backed in code** (atomic maximum of 10 attempts per IP/email per rolling 10 minutes); the local adapter retains an in-process limiter for development. Supabase behavior is covered by mocks, not a live database.
- **Demo login is development-only.** `/api/auth/demo-login` is disabled in production, when Supabase is active, or when `TF_DEMO_AUTH=off`.
- **Guest access is table/token-scoped, not account-based.** A guest with `?table=N` can read that table's open-session orders. Order/session-bound writes are bound to the browser guest token, but a tokenless legacy row or a diner who never placed an order can still read table orders. Production should add authenticated diner accounts.
- **Guest token is browser-local.** Clearing storage or switching phones starts a new token until staff link it.
- **No penetration or load test.** Authorization, IDOR and tenant-scope checks are asserted by the API suite; a professional security review and load testing were not performed.
- **Rate limiting and abuse controls are minimal.** There is no WAF, captcha or per-guest order throttle.

## 4. Receipts, GST and invoices

- **PDF export is server-generated but not print-certified.** The new PDF route is deterministic and covered by a content test, but no physical printer, thermal roll or PDF/A certification was verified.
- **GST breakup is settings-driven, not tax-jurisdiction-certified.** The invoice splits the authoritative `taxPaise` into CGST/SGST (half each) or IGST based on restaurant settings. Per-item tax-rate allocation uses the current settings/menu rates; historical orders whose rates changed after placement can show a breakup that differs from a full statutory reconciliation.
- **Invoice numbers are deterministic, not a persisted counter.** They are derived from the restaurant, financial year and the lowest order number in the bill (`INV/<FY>/<sequence>`). This is unique and sequential for the current single-writer model but is not a database sequence; a future multi-writer database should issue and store them atomically.
- **Invoice data is not stored as an immutable document.** The PDF is rendered on demand from the snapshot. There is no archived invoice row with a frozen line-item snapshot.
- **No credit notes.** Refunds do not generate a separate GST credit note.
- **The rupee symbol is rendered as `Rs` inside the PDF** to avoid font/encoding dependencies; screen receipts still use `₹`.

## 5. Feedback, reviews and notifications

- **Feedback replies are staff-facing only.** Owners/managers can add or update a reply and flag a review; the guest-facing tracking/bill pages do not show the reply. There is no email/SMS notification of a reply.
- **No Google review integration.** The app never claims a review was posted to Google; the external review link is a deep link only.
- **No push notifications.** Staff use polling plus a best-effort WebAudio alert. Guests see ready/served prompts derived from order state, not delivered messages.
- **No per-guest inbox.** A guest snapshot contains no notifications; reopening the page re-derives prompts.
- **Served/ready prompts do not auto-escalate.** An unanswered ready or served order stays in that state indefinitely by design; staff must act.

## 6. Recommendations (Phase 5)

- **Deterministic, not ML/AI.** Scoring is curated > manual > category > co-occurrence > featured, capped at four. It is explicitly not claimed as AI.
- **Telemetry is best-effort.** Impression/accept events are non-blocking on the client and recorded in the snapshot; there is no analytics warehouse or aggregation job.
- **Pairings live in the JSONB snapshot.** `0006` describes the normalized table but is unapplied.
- **No online learning or co-occurrence mining job.** Seeded/derived co-occurrence pairs exist, but no periodic miner recalculates them.

## 7. Kitchen, tracking and refresh

- **Refresh uses polling.** Browser code does not subscribe to `app_states` through Realtime; this avoids exposing raw snapshot changes to browser roles. The polling interval is 1.8 seconds.
- **Polling pauses while the tab is hidden.** This reduces load; a background tab catches up on the next visible tick.
- **No offline queue.** If the network drops, mutations fail with an error toast and must be retried manually.
- **Kitchen board is not a full KDS.** There are filters, ages, overdue flags, sounds and request badges, but no station routing, prep-time scheduling, ticket printing or bump-bar hardware integration.
- **No floor-plan view.** Tables show occupancy/session state; there is no draggable floor plan.
- **Mobile density is improved but not device-tested.** Tracking and kitchen layouts are responsive in browser viewports; no real phone/tablet sign-off was performed.

## 8. QR and physical pilot

- **No physical QR scan — BLOCKED.** No reachable public URL, no printer and no device were available. QR links fall back to `localhost` unless `PUBLIC_APP_URL` is set, and the UI warns.
- **No print-to-PDF sign-off.** The printable table-card sheet exists, but card legibility, page breaks and scanner tolerance were not verified on paper.
- **No real-device pilot — BLOCKED/NOT IMPLEMENTED.** See `docs/DINELOOP_FULL_PROJECT_AUDIT.md` for the current status.

## 9. Product and operations

- **Bakery/café differences are configuration-only.** Business type and fulfilment modes are stored/validated; the lifecycle remains table-oriented. Preorder pickup scheduling is supported, but there is no production bakery capacity planner.
- **Discounts are modelled but always zero.** `discountPaise` exists in bill previews and is returned as `0`.
- **No multi-tenant onboarding flow in tests.** Tenant isolation is enforced by restaurant id in the domain and migrations, but only one demo restaurant is exercised at runtime.
- **Lint warnings are accepted at the recorded ceiling.** The build passes with 0 errors and 6 warnings; new warnings should be treated as regressions.
## 10. Cloudflare deployment

- **Cloudflare deployment is CONFIGURED BUT NOT DEPLOYED.** `@opennextjs/cloudflare` 1.21.0, Wrangler 4.173.1, `wrangler.jsonc` and `open-next.config.ts` are present. A local `cf:build`/Workerd preview is not evidence of a successful remote deployment, custom domain, DNS change or Workers Builds pipeline. No Cloudflare account was authenticated here. The local Workerd build and mock-backed smoke checks did pass (see `DINELOOP_ENVIRONMENT_SETUP.md` section 3.5).
- **`@cloudflare/next-on-pages` was rejected deliberately.** It would require `export const runtime = "edge"` on every dynamic route and is incompatible with the existing `node:crypto`, `Buffer` and Node route-handler code. The selected OpenNext adapter runs the full Next.js server on the Workers Node compatibility runtime.
- **`LocalDemoAdapter` does not work on Cloudflare.** It is file-backed (`node:fs`) and single-process. It remains available for `next dev` and tests, and is lazily imported only in local mode. The Worker production path uses `SupabaseAdapter` and fails closed without Supabase configuration.
- **Workerd preview was verified only against a mock backend.** `npm run preview` runs locally in Workerd with no writable `data/` directory. A temporary Supabase-compatible mock (PostgREST `app_states` compare-and-swap, `staff`/`staff_auth_sessions`, login-limiter RPC and Auth password grant) was used to run authentication, sessions, tenant isolation, QR endpoints, ordering, kitchen, billing and admin flows inside Workerd; all 32 checks passed. That mock is not Supabase: real PostgREST/Auth behaviour, RLS, migrations, quotas and latency remain unverified. A live Supabase-backed Workerd run is still required.
- **No cache bindings are configured.** The app is fully dynamic and does not use ISR, the Next data cache or on-demand revalidation, so there is no R2 bucket, Durable Object queue or D1 tag cache. If caching is introduced, add both the bindings in `wrangler.jsonc` and the overrides in `open-next.config.ts`.
- **`global_fetch_strictly_public` blocks private-network fetches.** The committed Worker configuration enables it, so server-side Supabase requests must reach a public HTTPS Supabase URL. The mock-backed Workerd verification used a temporary copy of the config with this flag removed to reach `http://127.0.0.1`; that copy is not committed and must not be used for deployment.
- **In-memory state is isolate-local.** The cached adapter promise, local login-attempt map and any in-process ordering assumptions do not survive isolate recycling and are not shared across instances. Production authentication, sessions and rate limiting use the Supabase-backed paths from migration `0008`.
- **Workers request limits were not load-tested.** Each mutation can perform several Supabase round-trips (read, optimistic compare-and-swap, retry). Cloudflare CPU/subrequest limits and cold-start behaviour have not been measured under production traffic.
- **Worker bundle size was not certified against plan limits.** `cf:build` output should be checked against the account plan's compressed Worker size before deployment.
- **Build-time versus runtime configuration is easy to misconfigure.** `NEXT_PUBLIC_*` values are inlined during `next build`, so Workers Builds must have them as build variables, while server secrets must be runtime secrets. `wrangler.jsonc` contains only non-secret defaults.
- **Secrets must never be committed.** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_AUTH_ANON_KEY`, `SESSION_SECRET` and payment secrets must be uploaded with `wrangler secret put` or the dashboard. A repository contract test checks `wrangler.jsonc` for accidental secret keys, but it cannot detect a secret pasted elsewhere.
- **Custom domain, TLS, DNS and QR stability are unverified.** `PUBLIC_APP_URL` must be set to the final HTTPS origin before QR codes are printed. Changing the hostname later invalidates previously printed QR codes.
- **No R2/DO/D1 operational runbook exists** because those services are not used yet. Adding them later requires deployment-time binding creation and migration/versioning procedures.

## 11. Explicitly unverified claims

The following were **not** performed in this environment and must not be claimed as complete:

1. A migration applied to any Supabase project.
2. A Razorpay test-mode checkout, webhook delivery or refund against the gateway.
3. A scan of a printed QR by a physical phone.
4. A print or thermal-printer test of the PDF/table cards.
5. A load, soak, penetration or accessibility audit.
6. A multi-instance/serverless concurrency test.
7. A real-device mobile pilot or go/no-go sign-off.
8. A remote Cloudflare Workers deployment, preview URL or Workers Builds pipeline.
9. A Supabase-backed end-to-end run inside Workerd against a real Supabase project (login, sessions, tenant isolation, ordering, kitchen, billing, admin). A mock-backed Workerd run was performed (see section 10) but does not prove live database behaviour.
10. Cloudflare DNS, custom domain, WAF, cache rules or production secret configuration.
11. Worker CPU/subrequest-limit, cold-start or bundle-size certification against the target Cloudflare plan.
12. Verification that `PUBLIC_APP_URL` QR links remain stable after a domain or deployment change.
