# DineLoop design system

**Last reviewed:** 2026-12-16  
**Scope:** app shell, auth, guest flow, admin, kitchen, landing page, brand assets.

This is the working reference for the current UI. When adding a screen, use the tokens and components below before introducing a one-off colour or size.

---

## 1. Brand foundation

The product identity is warm and editorial, but the operational UI stays quiet and legible.

- **Display / marketing:** Fraunces (`font-serif` / `font-display`) for headlines and large numbers.
- **Interface / data:** Manrope (`font-sans`) for labels, buttons, tables and forms.
- **Brand mark:** DineLoop mark from `components/brand/logo.tsx`; never recreate the square mark with CSS.
- **Guest pages:** the café logo is primary. DineLoop appears only as the small `Powered by DineLoop` footer.
- **Staff pages:** DineLoop mark appears in the header; the café name is the context line beneath it.

## 2. Token palette

All app colours are driven by CSS variables in `app/globals.css` and exposed through `tailwind.config.ts`.

| Token | Purpose | Light default | Dark default |
|---|---|---|---|
| `forest` | Primary actions, active nav, focus accents | `#1F2937` | `#334155` |
| `forestDark` | Primary hover / pressed depth | `#0F172A` | `#1E293B` |
| `forestText` | Text on accent surfaces | `#1F2937` | `#94A3B8` |
| `surface` | Page background | `#F8FAFC` | `#0F172A` |
| `card` | Raised panels | `#FFFFFF` | `#111827` |
| `line` | Borders and dividers | `#E2E8F0` | `#1F2937` |
| `ink` | Primary text | `#0F172A` | `#F1F5F9` |
| `muted` | Secondary text | `#64748B` | `#94A3B8` |
| `accent` | Soft fills, badges, selected rows | `#E2E8F0` | `#1E293B` |
| `terracotta` | Errors and urgent counters | `#B85C48` | `#B85C48` |
| `success` | Positive status | `#27845A` | `#27845A` |
| `amber` | Warning / delayed status | `#E9B872` | `#E9B872` |

Brand presets (`data-brand="restaurant|cafe|bakery"`) only swap tokens. They do not change layout or component behaviour.

### Contrast review (WCAG AA)

Measured against the relevant surface:

| Pair | Ratio | Result |
|---|---:|---|
| neutral ink / surface | 17.06:1 | Pass AAA |
| neutral muted / surface | 4.55:1 | Pass AA |
| white / neutral forest | 14.68:1 | Pass AAA |
| restaurant muted / surface | 5.41:1 | Pass AA |
| café muted / surface | 5.39:1 | Pass AA |
| bakery muted / surface | 5.39:1 | Pass AA |
| dark ink / surface | 16.30:1 | Pass AAA |
| dark muted / surface | 6.96:1 | Pass AA |
| terracotta / landing ivory | 4.97:1 | Pass AA |

The light brand `muted` tokens were darkened on 2026-12-16 so all three presets pass AA for normal text.

## 3. Shape, depth and motion

- Corner radius: `14px` for cards, `10px` for inputs; pills for status/chips.
- Buttons are at least `44px` tall (`min-h-11`) and use `active:scale-[0.98]`.
- Shadows: `shadow-card` for resting cards, `shadow-elevated` for hover/auth focus.
- Motion: 150–220 ms, ease-out. Respect `prefers-reduced-motion`.
- Focus: global 3px ring from `forestText`. Do not remove it.

## 4. Component rules

- Use `Button`, `Input`, `Label`, `Card`, `Badge`, `EmptyState`, and `StatusBadge` from `components/ui` / `components/shared`.
- Use `Logo` / `PoweredByDineLoop` from `components/brand/logo.tsx` for all DineLoop identity.
- Keep role badges, status pills and counters short; never rely on colour alone.
- Guest screens use simple language and large touch targets; staff screens may be denser.
- The kitchen is intentionally dark in both themes and uses the `kitchen.*` tokens for ticket states.

## 5. Landing page note

`app/page.tsx` keeps a dedicated warm marketing palette (`#F7F1E8`, `#2A1F1A`, `#B5421F`) because it is a static brand story, not the operational app shell. It is contrast-safe and intentionally separate from tenant theme tokens. Any new marketing section should reuse those literals rather than introduce a fourth accent.

## 6. Current UI work status

- Auth screen was rebuilt with a focused card, clearer hierarchy, larger inputs, placeholders, AA-safe helper text and a details-based test credential reveal.
- Local demo mode gets one-click Admin (owner), Manager and Kitchen sign-in buttons.
- Production/Supabase mode shows staff-email guidance only; no credentials are shipped in the client bundle.
- Sign-out now uses Next.js routing in admin and kitchen shells.
- Admin navigation marks the current page, exposes the signed-in staff member, and uses a clearer attention badge.
- Overview KPI cards use a quiet accent rule, icon chip and display numerals for faster scanning.
- Demo entry cards use display type, consistent heights and aligned calls to action.
- `muted` tokens in all light brand presets meet AA.

## 7. Screenshot coverage

`docs/design/` holds 375px and 1440px captures in light and dark for the sign-in, landing and admin overview screens. The demo entry screen is only available with a local demo store, so it was not captured against the current Supabase-backed development configuration.
