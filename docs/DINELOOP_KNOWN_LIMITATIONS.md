# DineLoop — Known Limitations

**Date:** 2026-12-10
**Scope:** the current working tree after the recovery execution. Supersedes the older `docs/KNOWN_LIMITATIONS.md` dates where they conflict.

This document records what is **not** production-ready, what could not be verified in this environment, and what remains outside the tested scope. Status words follow the checklist vocabulary: **COMPLETE AND TESTED**, **IMPLEMENTED BUT NOT LIVE-VERIFIED**, **PARTIALLY COMPLETE**, **BLOCKED**, **NOT IMPLEMENTED**.

---

## 1. Persistence, Supabase and migrations

- **Supabase is unverified at runtime — BLOCKED.** No `NEXT_PUBLIC_SUPABASE_URL`, anon key, service-role key or `supabase/config.toml` exists in this environment. All automated tests ran through `LocalDemoAdapter` (`data/demo-store.json`).
- **No migration has been applied to a live project.** `0001`–`0006` are committed source only. `0006_recommendations_and_refunds.sql` was added for Phase 5/7 schema parity and deliberately **not applied**.
- **Normalized tables are a target schema, not the runtime path.** The adapter reads/writes a single JSONB snapshot row (`app_states`) with optimistic version checking. Relational constraints, foreign keys and RLS in the migrations are therefore not exercised by the app.
- **RLS isolation is unproven — BLOCKED.** Policies exist in `0002`/`0004`/`0006`, but no test asserts cross-tenant denial against a live database.
- **Local JSON adapter is single-process.** `LocalDemoAdapter` serializes writes with an in-process promise queue. It is not safe for multiple Node instances or serverless deployment.
- **E2E is non-hermetic.** `tests/e2e/dineloop.spec.mjs` mutates the business type, fulfilment modes, orders and feedback; `afterAll` sends `RESET`. A failed run can leave state behind, so order numbers and prior feedback differ between runs.
- **`app_states` is one JSONB blob per restaurant.** Concurrent writers are only protected by version checks; there is no row-level relational concurrency model in the running adapter.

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

- **File-backed identity and sessions.** Staff accounts and server sessions are JSON files. This is adequate for a single-instance local demo, not for horizontal scaling. Supabase Auth or a shared session store is required before that.
- **No middleware gate.** Admin, kitchen and setup pages render behind a client `StaffGate`, and every API independently verifies the session. An unauthenticated visitor can still download the admin page bundle (but receives no data and cannot mutate).
- **`SESSION_SECRET` is required in production.** Session creation fails closed with `503 AUTH_CONFIG` when it is missing.
- **Login rate limiting is in-process** (10 attempts per IP+username per 10 minutes), reset on restart and not shared between instances.
- **Demo login is development-only.** `/api/auth/demo-login` is disabled in production builds, when Supabase is active, or when `TF_DEMO_AUTH=off`.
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

- **Refresh is polling by default.** The new `RefreshStrategy` abstraction supports realtime Supabase channels, but the verified configuration is a 1.8 s poll. When Supabase realtime is unavailable (or `app_states` is not in the publication), polling is the fallback.
- **Polling pauses while the tab is hidden.** This reduces load; a background tab catches up on the next visible tick.
- **No offline queue.** If the network drops, mutations fail with an error toast and must be retried manually.
- **Kitchen board is not a full KDS.** There are filters, ages, overdue flags, sounds and request badges, but no station routing, prep-time scheduling, ticket printing or bump-bar hardware integration.
- **No floor-plan view.** Tables show occupancy/session state; there is no draggable floor plan.
- **Mobile density is improved but not device-tested.** Tracking and kitchen layouts are responsive in browser viewports; no real phone/tablet sign-off was performed.

## 8. QR and physical pilot

- **No physical QR scan — BLOCKED.** No reachable public URL, no printer and no device were available. QR links fall back to `localhost` unless `PUBLIC_APP_URL` is set, and the UI warns.
- **No print-to-PDF sign-off.** The printable table-card sheet exists, but card legibility, page breaks and scanner tolerance were not verified on paper.
- **No real-device pilot — BLOCKED/NOT IMPLEMENTED.** See `DINELOOP_FINAL_IMPLEMENTATION_REPORT.md` for the Phase 9 status.

## 9. Product and operations

- **Bakery/café differences are configuration-only.** Business type and fulfilment modes are stored/validated; the lifecycle remains table-oriented. Preorder pickup scheduling is supported, but there is no production bakery capacity planner.
- **Discounts are modelled but always zero.** `discountPaise` exists in bill previews and is returned as `0`.
- **No multi-tenant onboarding flow in tests.** Tenant isolation is enforced by restaurant id in the domain and migrations, but only one demo restaurant is exercised at runtime.
- **Lint warnings are accepted at the recorded ceiling.** The build passes with 0 errors and 6 warnings; new warnings should be treated as regressions.
- **Repository hygiene.** All work is uncommitted on top of the initial commit `9ffbe12`, and `reference-repos/` plus `test-results/` are local research/artefacts. There is no commit boundary to bisect regressions.

## 10. Explicitly unverified claims

The following were **not** performed in this environment and must not be claimed as complete:

1. A migration applied to any Supabase project.
2. A Razorpay test-mode checkout, webhook delivery or refund against the gateway.
3. A scan of a printed QR by a physical phone.
4. A print or thermal-printer test of the PDF/table cards.
5. A load, soak, penetration or accessibility audit.
6. A multi-instance/serverless concurrency test.
7. A real-device mobile pilot or go/no-go sign-off.
