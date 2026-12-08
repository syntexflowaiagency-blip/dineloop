# TableFlow — Two-Day MVP Completion Sprint Plan

Status: closed. The plan below was executed; final per-feature outcomes are in `docs/FEATURE_STATUS.md`, evidence in `docs/TEST_RESULTS.md`, and honest gaps in `docs/KNOWN_LIMITATIONS.md`.

Status vocabulary: `Existing and working`, `Existing but incomplete`, `Missing`, `Planned`, `Implemented`, `Tested`.
Per-feature status tracking lives in `docs/FEATURE_STATUS.md`.

## Day 1 — audit, domain, small features, operations, notifications

| Slot | Work | Exit condition |
|---|---|---|
| 1 | Full source audit + baseline checks | `docs/SPRINT_AUDIT.md`; typecheck + 17 tests pass (done) |
| 2 | Domain extension: Wi-Fi, loyalty settings/activity/redemptions, specials/recommendations, notifications, delay/assistance thresholds, payment intents/receipts | Types + reducer cases + rules; no UI yet |
| 3 | Settings organization + Wi-Fi/loyalty/specials admin forms | Owner can configure; role checks preserved |
| 4 | Customer retention UI: Wi-Fi panel, loyalty progress/optional id, specials/recommendations/add-ons, feedback review link/thanks, order-more CTA | Mobile-usable, no account requirement |
| 5 | Owner convenience: bulk availability, duplicate item, quick pause (via availability), improved order search, empty states, clear bill totals | Mutations + UI wired |
| 6 | Notification centre + operational events emitted from existing mutations | Unread count, list, mark read, deep links, sound preference, priority |
| 7 | Automations: elapsed-time delay detection, assistance escalation, validated visit progression, payment verified-event workflow | Domain rules + tests |
| 8 | Run typecheck + tests after each major block | Green or fixed before continuing |

## Day 2 — sandbox payments, QR toolkit, regression, real-world prep

| Slot | Work | Exit condition |
|---|---|---|
| 1 | Payment gateway abstraction + Razorpay sandbox adapter + local signed simulator | Env-gated, server-only secret, no client secret |
| 2 | Payment creation API, signed webhook, success/failure/pending/retry/idempotency, amount validation, receipt, session bill | Tests for every state; never trust redirect |
| 3 | QR toolkit: bulk PNG zip/print sheet, individual download, labels, test scan | Owner can generate/download/test without manual URL copying |
| 4 | UX audit fixes (high impact only), responsive pass | Current design system retained |
| 5 | Full regression: typecheck, build, automated suite, concurrent multi-person simulation | All pass; blockers fixed |
| 6 | Written real-device test checklist + environment prep | `docs/TEST_RESULTS.md` records what was actually run; device run marked pending if unavailable |
| 7 | Final docs | `FINAL_SPRINT_REPORT.md`, `TEST_RESULTS.md`, `KNOWN_LIMITATIONS.md` |

## Scope guardrails

- No full rewrite, no new framework, no unrelated features.
- Prefer extending `RestaurantSettings`, `Snapshot`, `Mutation`, and existing screens.
- Every new mutation must be validated in `lib/domain/reducer.ts` and exercised through `POST /api/mutations`.
- No real payment credentials; no secret in `NEXT_PUBLIC_*`; sandbox/simulator only.
- Loyalty stays simple: visit counter, threshold, reward text, staff redemption, ledger — no points platform.
- Browser push is explicitly out of scope; the tracking page and notification centre are the reliable surfaces.

## Dependency order

1. Types + rules + reducer (foundation for everything).
2. Tests for domain/API behaviour.
3. Admin configuration screens.
4. Customer surfaces.
5. Notification centre wired to emitted events.
6. QR toolkit.
7. Sandbox payment flow (depends on session bill + notification events).
8. Regression + documentation.

## Test strategy

- Extend `tests/api.test.mjs` (spawns dev server) for all new API/domain behaviour.
- Add focused unit tests with `node:test` where pure functions can be imported without TS transpilation cost; otherwise assert through the API.
- Concurrency simulation: parallel `PLACE_ORDER` calls against one table, parallel payment-intent creation, duplicate webhook delivery.
- Real-device testing: written checklist + note of environment limitation; no false claims.

## Completion definition (as requested)

- Existing MVP workflows still work; new P0 features work; typecheck/build/tests pass; sandbox payment tested; multi-person simulation conducted; real-device testing conducted where feasible; limitations documented.
- Anything not actually executed in this environment is reported as pending, not as passed.
