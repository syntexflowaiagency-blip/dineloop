# TableFlow — Café Setup Guide

## What this is

The setup toolkit configures **one deployed instance** of TableFlow for one café or restaurant. It is deliberately not a public “many cafés sign up” system. The workflow replaces the seeded Olive Kitchen identity, logo, tables and menu with the café’s own data. Colours are not part of setup: every café uses the same fixed palette, and light/dark is a user preference available from the top bar.

Open **`/setup`** from the demo home page or the **Café setup** item in the admin navigation. Demo role is switched to `owner` while the wizard is open; this is not authentication.

## Recommended setup order

1. **Café details** — name, menu URL slug, tagline, logo letters, contact details, address, tax/GSTIN and table count.
2. **Logo** — upload a PNG/JPEG/WebP logo. No colours are extracted or edited.
3. **Menu upload** — download the CSV template, fill it, upload or paste it, preview validation results, then import.
4. **Go live** — open the guest menu, admin, kitchen and service links; export a setup backup file.

Every step saves through `POST /api/mutations` into the shared snapshot. With Supabase configured, the snapshot is stored in `app_states`; otherwise it is stored in `data/demo-store.json` and clients poll every 1.8 s.

---

## 1. Café details

- **Café name** appears on the guest menu, admin header, kitchen display and service screen.
- **Menu URL name** becomes the customer path: `/menu/<slug>?table=N&k=<table-token>`. Use lowercase letters, numbers and hyphens. The QR toolkit generates the current tokenized link for each table; print new QR codes after changing or regenerating a table QR.
- **Logo letters** are the fallback mark when no image logo is uploaded.
- **Table count** generates `T1…Tn` and a unique QR token for each table. Reducing the count is blocked if a removed table has an open session or an active order.
- **Reset demo data** on the home page restores the original Olive Kitchen seed. Do this before experimenting if you want a clean state.

## 2. Logo only — fixed palette

Update 2 deliberately removed logo colour analysis and colour pickers. Setup no longer changes the interface palette.

- The uploaded image is resized locally onto a 256×256 white canvas.
- The 256px PNG data URL is stored in the snapshot. SVGs are rejected.
- `FIXED_THEME` is saved for every café, even if a client submits a custom theme; old stored themes are normalised back to it on load.
- The fixed palette drives buttons, chips, focus rings and QR ink through CSS variables (`--tf-primary`, `--tf-primary-dark`, `--tf-accent`).

Appearance is separate from branding:

- Use the **Light / Dark** button in the top bar to switch the whole interface.
- The preference is stored as `tf_theme` in `localStorage` and applied before page hydration.
- Dark surfaces match the kitchen display’s high-contrast look; the kitchen itself stays dark in both modes.

## 3. Menu CSV format

Download **Menu template CSV** in step 3. Header:

```csv
Category,Item,Description,Price,Available,Featured,Prep minutes,Options,Image URL
```

| Column | Rules |
|---|---|
| `Category` | Required. Same value groups items into one menu category. |
| `Item` | Required. Used for display and for matching existing items on re-import. |
| `Description` | Optional. Quote it if it contains commas. |
| `Price` | Required positive rupee amount, e.g. `140` or `249.50`. Stored as integer paise. |
| `Available` | `yes/no`, `true/false`, `1/0`, `on/off`. Blank means available. |
| `Featured` | Same flags. Blank means not featured. |
| `Prep minutes` | Whole number or blank. |
| `Options` | Optional customization groups; format below. |
| `Image URL` | Optional dish photo. Local paths (`/menu/drinks.svg`), `http(s)` links and PNG/JPEG/WebP data URLs are allowed; unsafe schemes are rejected. Blank uses a built-in dish illustration. |

### Options cell format

```text
Group name [single, required]: Option=0; Option=20 | Group name [multiple]: Option=0
```

- `[single]` / `[multiple]` controls selection type. Blank defaults to single.
- `[required]` forces one selection. Blank means optional.
- Option prices are rupee modifiers and may be negative.
- Separate multiple groups with `|` and options with `;`.
- Maximum 8 groups per item and 20 options per group.

Example template row:

```csv
Mains,Classic Burger,"Beef or paneer patty, house sauce",280,yes,yes,16,"Size [single, optional]: Regular=0; Large=40 | Add-ons [multiple]: Cheese=30; Bacon=50",/menu/pizza.svg
```

### Import modes

- **Replace** (default for a new café): the menu is rebuilt from the CSV. Menu items already referenced by historical orders are retained as inactive archive rows so order history still renders.
- **Merge**: keeps the existing menu and adds or updates rows by item name.

Validation stops the import on any row error and shows `row N: message`. Warnings (for example duplicate item names) are shown but do not block the import. Server-side parsing is authoritative; the browser preview uses the same parser.

## 4. Export and backup

**Export setup** downloads a JSON file containing the restaurant profile, logo, fixed theme, tables, categories, groups, menu items, settings and the last menu CSV text. It is a backup/migration aid for a deployment, not a multi-tenant import system.

## Limits and production notes

- This is still a demo: role switching is not authentication and payments are simulated.
- Logo, fixed theme and CSV content are stored in the same snapshot as demo orders. Add Supabase Auth, RLS-verified staff membership and Supabase Storage for production asset uploads.
- One dish is capped at 10 portions per order, enforced server-side and mirrored in the cart and item modal.
- The local JSON adapter is a single-deployment store. It does not implement per-café accounts or isolation.
- Replacing a menu preserves historical item/group IDs referenced by orders; a future relational migration can move these to immutable order snapshots only.
- No reference repository code was used for this toolkit.
