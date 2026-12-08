# TableFlow — Update 2

**Date:** 30 November 2026  
**Build:** TableFlow v0.1.0 · Next.js 15.5.29  
**Status:** ✅ Implemented and automatically verified  
**Hands-on owner review:** ⏳ Pending

This document lists every change added after the original MVP acceptance and the Phase 9 café setup toolkit. The original MVP verdict remains **PASSED**; this update does not change that sign-off.

---

## 1. Customer-facing order tracking

The customer can now follow an order after placing it instead of relying on staff to report progress.

| Change | Detail |
|---|---|
| Dedicated tracking page | `/orders/[orderId]?table=N` now shows ticket number, table, placed time, live status, payment status and a full itemised bill summary. |
| Confirmation entry point | Placing an order from `/cart` routes to the tracking page with `placed=1`, showing a green “Order placed!” confirmation. |
| Menu entry point | The guest menu shows a **Track order** button whenever the table has an active/previous non-cancelled order. |
| Status timeline | Five-step timeline: **Order received → Preparing → Ready → Served → Finished**, with the active step highlighted. Cancellation is shown separately. |
| Preparation ETA | Each order stores an immutable `estimatedMinutes` value calculated from the slowest dish’s prep time plus a small quantity buffer. Default minimum is 10 minutes; maximum is 45 minutes. |
| Live countdown | The tracking page refreshes every 30 seconds and shows remaining minutes, ready-by time, elapsed time and a progress bar. Ready/served/closed orders replace the countdown with a completion message. |
| Delayed handling | A manager/kitchen delay flag produces a “Running a little late” message while keeping the real order status unchanged. |
| Richer order items | Each tracked item shows its food image, quantity, chosen options and special instructions, plus per-dish kitchen time where known. |
| Self-service actions | Bill, feedback and back-to-menu links keep the table query intact; assistance can be requested from the tracking page. |

Key files: `app/orders/[orderId]/page.tsx`, `app/cart/page.tsx`, `app/menu/[restaurantSlug]/page.tsx`, `lib/domain/eta.ts`, `lib/domain/types.ts`, `lib/domain/seed.ts`, `lib/domain/reducer.ts`, `lib/data/adapter.ts`.

---

## 2. Food images and more useful menu cards

| Change | Detail |
|---|---|
| Real food imagery | Five locally authored SVG dish illustrations replace reusable text placeholders: pizza, pasta, dessert, cold drinks and garlic bread/snacks. They are licence-safe, offline and served from `public/menu/`. |
| All seeded dishes mapped | All 12 Olive Kitchen menu items now resolve to a dish image; imported dishes fall back to the snacks illustration. |
| Stronger menu cards | Cards show the dish photo, full description, prep-time chip, “Popular” badge, live availability, price and an explicit **Add** button. Hover/focus states are clearer and images scale gently. |
| Richer detail modal | The item modal uses a larger image and shows the preparation estimate beside the price before the customer adds it. |
| CSV image support | The setup CSV template has a new **Image URL** column. Local paths (`/menu/...`), `http(s)` links and PNG/JPEG/WebP data URLs are accepted; unsafe schemes are rejected with a row-level error. The setup preview shows a thumbnail, category, price, prep time and option count. |

Key files: `public/menu/*.svg`, `lib/domain/seed.ts`, `app/menu/[restaurantSlug]/page.tsx`, `components/customer/item-modal.tsx`, `lib/setup/csv.ts`, `app/setup/page.tsx`.

---

## 3. Per-dish quantity cap

| Change | Detail |
|---|---|
| Server-side cap | `MAX_QUANTITY_PER_ITEM = 10` is enforced in the domain layer for `PLACE_ORDER`. It sums all cart lines for the same menu item, so 6 + 5 of the same dish with different options is rejected as 11. |
| Validation error | Exceeding the cap returns HTTP 400 `VALIDATION_ERROR` with the message “You can order up to 10 of any one item.” |
| Cart UI | The plus button is disabled at 10 and a “Max 10 per item” note appears. |
| Item modal UI | The quantity selector stops at 10 and displays the limit. |
| Stored cart clamp | The local cart provider clamps quantities on add, edit, replace and restore from `localStorage`, including across customization variants. |

Key files: `lib/domain/rules.ts`, `lib/domain/reducer.ts`, `components/providers/cart-provider.tsx`, `components/customer/item-modal.tsx`, `app/cart/page.tsx`.

---

## 4. One palette with light and dark appearance

The earlier logo-derived theme extraction is removed. Colour no longer changes per café.

| Change | Detail |
|---|---|
| Fixed brand palette | `FIXED_THEME` is the only palette. `UPDATE_BRANDING` ignores any custom theme passed by a client and stores the fixed values. Old stored themes are normalised back to the fixed palette on load. |
| Setup simplified | `/setup` steps are now **Café details → Logo → Menu upload → Go live**. Logo colour analysis, swatches and hex pickers are gone. |
| Logo still supported | PNG/JPEG/WebP logos are resized locally to a 256px PNG data URL and stored with the setup; SVGs remain rejected. |
| Light/dark toggle | A persisted toggle appears on the demo home page, the demo banner (customer/setup flows) and the admin shell. Dark mode uses the same high-contrast surface colours as the kitchen display. |
| Persistence | Preference is stored in `localStorage` under `tf_theme` and applied to `<html data-theme>` before hydration to prevent a light-mode flash. |
| Semantic tokens | Tailwind colours map to CSS variables for primary, surface, card, accent, ink, line and muted. Hard-coded neutral backgrounds were replaced so cards, inputs and badges adapt in both modes. |
| Kitchen preserved | The dedicated kitchen dark theme remains intentionally dark in both modes. |

Key files: `lib/setup/colors.ts`, `lib/data/adapter.ts`, `lib/domain/reducer.ts`, `app/setup/page.tsx`, `app/globals.css`, `tailwind.config.ts`, `app/layout.tsx`, `components/providers/snapshot-provider.tsx`, `components/layout/theme-toggle.tsx`, `components/layout/demo-banner.tsx`, `components/layout/admin-shell.tsx`.

---

## 5. Validation performed

| Check | Result |
|---|---|
| `npm run typecheck` | ✅ Passed, zero errors |
| `npm run build` | ✅ Passed; 17/17 pages generated |
| `node --test tests/*.test.mjs` (`npm test` script) | ✅ 17/17 end-to-end API tests passed |

New/updated automated cases cover:

- local food SVG assets are served;
- seed menu items use local images and seed orders carry valid ETAs;
- placed orders store a deterministic `estimatedMinutes`;
- the 10-portion cap rejects both a single oversized line and split lines for one dish;
- branding keeps the fixed palette even when a custom theme is submitted;
- CSV image URLs are imported and unsafe URLs rejected;
- imported-menu orders still calculate server-side totals and receive a valid ETA.

No Supabase credentials were available, so relational persistence, verified RLS and cross-device realtime are still design/production work. Payments remain simulated and role switching remains demo-only. Waiter table-side ordering remains on hold.

---

## 6. What did not change

- Enforced workflow: `New → Preparing → Ready → Served → Closed`; cancellation is separate.
- Payment status remains independent of order status; all money stays in integer paise.
- Restaurant IDs remain on tenant-owned entities and local fallback still polls `/api/state` every 1.8 s.
- Demo role cookie is not authentication; reset still restores The Olive Kitchen seed.
- No reference repository code was copied or executed.
