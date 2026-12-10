# DineLoop — Environment Setup

**Last verified:** 2026-12-10
**Repository:** `C:\Users\MOTILAL PRASAD\Downloads\Dineloop` (package name `tableflow`)
**App type:** Next.js 15.5 App Router, React 19.1, TypeScript 5.9, Tailwind 3.4.

This document describes how the project was actually run and verified in this environment. Nothing here implies a live Supabase project, live Razorpay account or physical device was available.

---

## 1. Verified local toolchain

| Item | Value |
|---|---|
| OS | Windows (win32) |
| Shell | PowerShell 7 (`pwsh`) |
| Node.js | `v26.5.0` |
| Package manager | `npm` |
| Browser for E2E | Google Chrome, driven by Playwright (`channel: 'chrome'`, headless) |
| Local persistence | `data/demo-store.json` via `LocalDemoAdapter` |
| Local staff identity | `data/staff-accounts.json` |
| Local sessions | `data/auth-sessions.json` |

The repository has no `.env` file. With no Supabase or Razorpay variables set, the app automatically falls back to the local JSON adapter and local signed payment simulator. This is the configuration all automated tests used.

---

## 2. Install and run

```powershell
npm install
npm run dev            # http://localhost:3000
```

Production-style local run:

```powershell
npm run build
npm run start
```

Useful demo sign-ins (created on first start unless overridden by `TF_SEED_*_PASSWORD`):

| Staff | Username | Password |
|---|---|---|
| Owner | `owner` | `demo-owner-pass` |
| Manager | `manager` | `demo-manager-pass` |
| Kitchen | `kitchen` | `demo-kitchen-pass` |

These are demo credentials. Replace them before any shared or pilot deployment.

---

## 3. Environment variables

Copy `.env.example` to `.env` only when you need a non-default configuration. **Never commit `.env` and never paste secrets into a chat or issue.**

### 3.1 Persistence (optional)

| Variable | Purpose | Default when unset |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Local JSON adapter |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser/anon key | Local JSON adapter |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side writes; preferred for the prototype adapter | Local JSON adapter |

The runtime adapter stores the full restaurant snapshot as JSONB in `app_states` with optimistic version locking. The normalized tables in `supabase/migrations/*.sql` are a target schema, not the current read/write path.

### 3.2 Authentication

| Variable | Purpose | Behaviour when unset |
|---|---|---|
| `SESSION_SECRET` | Signs the HttpOnly staff session cookie (32+ random chars) | Session creation fails with `503 AUTH_CONFIG` in production; development has a local fallback |
| `TF_SEED_OWNER_PASSWORD` | Seed owner password | `demo-owner-pass` |
| `TF_SEED_MANAGER_PASSWORD` | Seed manager password | `demo-manager-pass` |
| `TF_SEED_KITCHEN_PASSWORD` | Seed kitchen password | `demo-kitchen-pass` |
| `TF_DEMO_AUTH` | `off` disables `/api/auth/demo-login` | Demo login enabled in development only |

### 3.3 Payments (sandbox only)

| Variable | Purpose | Behaviour when unset |
|---|---|---|
| `PAYMENT_SIMULATOR_SECRET` | HMAC secret for the local signed event simulator | Local simulator default is used by the demo |
| `RAZORPAY_KEY_ID` | **Test** key (`rzp_test_…`) | Sandbox checkout falls back to the local simulator |
| `RAZORPAY_KEY_SECRET` | Razorpay test secret | Same |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies `X-Razorpay-Signature` over the raw body | Razorpay configuration is refused; webhook verification fails closed |
| `PAYMENTS_ALLOW_LIVE` | Must be exactly `true` to allow `rzp_live_` keys | Live keys are refused |

The code refuses `rzp_live_` keys unless `PAYMENTS_ALLOW_LIVE=true` **and** a webhook secret is configured. This build was never given real test credentials, so no live gateway call was made.

### 3.4 Public URLs / QR

| Variable | Purpose | Behaviour when unset |
|---|---|---|
| `PUBLIC_APP_URL` | Base URL embedded in customer QR links | Falls back to the request origin |
| `NEXT_PUBLIC_APP_URL` | Alternative public base URL | Same |
| `NEXT_PUBLIC_MENU_BASE_URL` | Alternative menu base URL | Same |
| `NEXT_PUBLIC_DEMO_MODE` | Shows/hides demo labels | Demo labels shown |

When the resolved base URL is `localhost`/`127.0.0.1`, the admin QR toolkit shows a warning and reports `localhost: true`. A physical phone cannot scan a localhost link; set a reachable URL (for example an HTTPS tunnel) before a device pilot.

---

## 4. Database migrations

Migrations live in `supabase/migrations/`:

| File | Contents | Applied? |
|---|---|---|
| `0001_initial.sql` | Core restaurant/table/menu/order schema | **No** |
| `0002_lock_down_app_states.sql` | Locks down snapshot access | **No** |
| `0003_served_response.sql` | Served/received lifecycle columns | **No** |
| `0004_integrated_lifecycle.sql` | Fulfilment, guest tokens, cash, intents, loyalty, notifications | **No** |
| `0005_mvp_fulfilment_and_loyalty_orders.sql` | MVP fulfilment/loyalty order extensions | **No** |
| `0006_recommendations_and_refunds.sql` | Pairings, recommendation telemetry, refund ledger (Phase 5/7) | **No** |

None of these has been applied to a live database in this environment. `supabase/config.toml` does not exist and no staging credentials were supplied. Applying migrations is **BLOCKED** until a project is provided.

---

## 5. Test commands and their servers

| Command | What it does | Port / state |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit` | none |
| `npm run lint` | `eslint .` | none |
| `npm test` | `node --test tests/*.test.mjs` | Spawns `npm run dev` on **3100** and mutates `data/demo-store.json` |
| `npm run test:e2e` | `playwright test` | Spawns `npm run dev` on **3105** and mutates `data/demo-store.json` |

**Do not run `npm test` and `npm run test:e2e` at the same time.** Both mutate the same JSON store and both start servers. Run them sequentially.

The E2E suite is not hermetic: it changes the business type, fulfilment modes, orders and feedback. A `RESET` mutation runs in `afterAll`, but a failed run can leave state behind.

---

## 6. Production build expectations

`npm run build` was last observed to compile **37 routes** with no errors. Build output is intentionally not committed (`.next/`).

---

## 7. What is blocked in this environment

| Capability | Blocker |
|---|---|
| Supabase migrations / adapter round-trip / RLS proof | No project URL, keys or `supabase/config.toml` |
| Real Razorpay test-mode checkout | No `rzp_test_` credentials or webhook secret |
| Physical QR scan and printer/PDF sign-off | No reachable public URL and no device/printer |
| Load, penetration and multi-instance tests | Out of scope for the local demo |

See `DINELOOP_KNOWN_LIMITATIONS.md` for the full list and `DINELOOP_FINAL_TEST_REPORT.md` for the evidence.
