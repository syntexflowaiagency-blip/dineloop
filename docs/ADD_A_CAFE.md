# Add a café (local-first runbook)

This is the repeatable operation for adding a paying café. **Nothing here deploys or writes to Supabase unless you explicitly pass `--apply` or `--push-secret`.** Both of those are remote actions you must run yourself.

## 1. Prepare files locally (no network)

```bash
node scripts/new-cafe.mjs \
  --slug quill-dining \
  --name "Quill Dining" \
  --type restaurant \
  --domain quill.example.com \
  --tables 15 \
  --owner-email owner@example.com
```

`--type` must be `restaurant`, `cafe` or `bakery`.

This writes:

| File | Contents |
|---|---|
| `cafes/quill-dining.jsonc` | Worker named `dineloop-quill-dining`, `SUPABASE_RESTAURANT_ID=rest_quill_dining`, `PUBLIC_APP_URL=https://quill.example.com`, custom-domain route `quill.example.com/*` |
| `.local/quill-dining-credentials.txt` | owner/manager/kitchen emails + generated passwords and the café's `SESSION_SECRET`. Gitignored, mode 600, **never printed** |
| `cafes/registry.json` | slug, name, domain, restaurant id, worker, secret-pushed flag, last health. No secrets |

Re-running the command is safe: it reuses the existing passwords and secret and does not duplicate the registry entry. Use `--rotate-passwords` to generate new ones.

Preview without writing anything:

```bash
node scripts/new-cafe.mjs --slug quill-dining --name "Quill Dining" --type restaurant \
  --domain quill.example.com --tables 15 --owner-email owner@example.com --dry-run
```

The script derives three distinct Supabase Auth identities from the owner email using `+` aliases (`owner+quill-dining@example.com`, `owner+quill-dining-manager@example.com`, `owner+quill-dining-kitchen@example.com`) because a Supabase auth user may only map to one staff row.

## 2. Provision Supabase (remote — you run it)

Requires `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.

```bash
node scripts/new-cafe.mjs --slug quill-dining --name "Quill Dining" --type restaurant \
  --domain quill.example.com --tables 15 --owner-email owner@example.com --apply
```

Creates (idempotently): the `restaurants` row, a neutral `app_states` snapshot with tokened tables and no demo data, the three staff rows linked to Supabase Auth users, and the café fulfilment modes. Existing snapshots are never overwritten.

## 3. Deploy and push the secret (remote — you run it)

```bash
# Build/deploy exactly as your normal release process requires.
npm run build

# Push only this café's SESSION_SECRET via stdin (never printed, never in a file committed to git).
node scripts/new-cafe.mjs --slug quill-dining --name "Quill Dining" --type restaurant \
  --domain quill.example.com --tables 15 --owner-email owner@example.com --push-secret
```

The Worker config already contains the custom-domain route and the correct `SUPABASE_RESTAURANT_ID`. Each café gets a different `SESSION_SECRET`, so a cookie from one café is cryptographically invalid on another.

## 4. Verify

```bash
# Local list (no network)
node scripts/list-cafes.mjs

# Optional live health probe for every café
node scripts/list-cafes.mjs --check-health

# 20 full order cycles per café; exits non-zero on any failure
node scripts/smoke-all.mjs --cycles 20

# One café only
node scripts/smoke-all.mjs --slug quill-dining --cycles 20
```

`smoke-all.mjs` calls `scripts/smoke.mjs` with `--base-url` from the café config and `--credentials .local/<slug>-credentials.txt`. Each cycle creates tagged records and removes them afterwards. Results are stored in `cafes/registry.json` as `lastHealth`.

## 5. Three pilot cafés

```bash
node scripts/new-cafe.mjs --slug olive-kitchen --name "Olive Kitchen" --type cafe \
  --domain olive.example.com --tables 12 --owner-email owner@example.com --apply

node scripts/new-cafe.mjs --slug quill-dining --name "Quill Dining" --type restaurant \
  --domain quill.example.com --tables 15 --owner-email owner@example.com --apply

node scripts/new-cafe.mjs --slug crumb-bakery --name "Crumb Bakery" --type bakery \
  --domain crumb.example.com --tables 6 --owner-email owner@example.com --apply
```

Then import each menu with `node scripts/import-menu.mjs` before the smoke run (the neutral snapshot has no menu items).

## Isolation contract

Two tenants are verified automatically by `tests/multi-cafe-isolation.test.mjs`:

- **Adapter layer:** each `SupabaseAdapter` reads and writes only its configured `restaurant_id`; a row whose snapshot claims another tenant is rejected with `TENANT_MISMATCH`; writing café A does not change café B's version or data.
- **HTTP layer:** café A's owner cannot sign in to café B; café A's session cookie cannot read or mutate café B; café A's QR token does not resolve on café B; guest snapshots never expose another café's customer phone/name; café B writes do not change café A.

Run with `npm test`. Report the real count after each change.

## Safety notes

- Never commit `.local/`, service-role keys or passwords. `.gitignore` already excludes them.
- Hand credentials to the owner over a separate secure channel and require a password change at first login.
- `--push-secret` is the only script step that invokes Cloudflare. It never prints the secret.
- If a remote step fails, fix the cause and re-run the same command; all operations are idempotent.
