# Third-Party Notices

**Project:** DineLoop / `tableflow`
**Last reviewed:** 2026-12-14
**Scope:** the 15 unique reference projects reviewed during repository analysis, plus a statement about runtime npm dependencies. This is the reviewed-source inventory, not the current on-disk ZIP inventory; see [DINELOOP_MVP_READINESS_AUDIT.md](./DINELOOP_MVP_READINESS_AUDIT.md) for retention and deletion status.

## 1. Reuse decision

No source file, stylesheet, migration or asset from any reference archive is copied into this repository. The archives were read for product behaviour, layout concepts, licensing and risk analysis only. That includes the GPL-3.0 archive and every archive without a licence file, which are explicitly excluded from code reuse.

The runtime application is original DineLoop code. Its npm dependencies are installed from the public registry and are not vendored or modified here; each package keeps its own upstream licence in `node_modules/<package>/LICENSE`.

## 2. Reference archives

| # | Archive | Project | Licence | Code reused? | Decision |
|---|---|---|---|---|---|
| 1 | `cafe-app-main.zip` | cafe-app | **None (UNVERIFIED)** | No | Research only. Default copyright applies; no code may be reused. |
| 2 | `EasyQRCodeJS-master.zip` | EasyQRCodeJS | MIT | No | Pattern reference for QR output options. DineLoop uses its existing encoder. |
| 3 | `free-nextjs-admin-dashboard-main.zip` | TailAdmin Free Next.js | MIT | No | Layout/theme-toggle pattern reference only. |
| 4 | `imeals-master.zip` | imeals | Apache-2.0 | No | Reviewed; no transferable value. Apache NOTICE obligations would apply if code were adapted. |
| 5 | `maid-cafe-master.zip` | maid-cafe | **None (UNVERIFIED)** | No | Research only. No code may be reused. |
| 6 | `next-shadcn-dashboard-starter-main.zip` | Kiranism shadcn dashboard | MIT | No | Theme/palette and shell composition patterns informed DineLoop's own token layer. No files copied. |
| 7 | `ordering-management-system-main.zip` | ordering-management-system | MIT | No | Order/reporting UX reference only. |
| 8 | `qr-restaurant-main.zip` | qr-restaurant | MIT | No | Kitchen-display and floor-plan UX reference only. |
| 9 | `qrcode.react-trunk.zip` | qrcode.react | ISC (bundled `qrcodegen` MIT) | No | Evaluated as a possible client QR component; not installed. |
| 10 | `react-qr-code-master.zip` | react-qr-code | MIT | No | Evaluated as a possible client QR component; not installed. |
| 11 | `restaurant-management-system-main.zip` | restaurant-management-system | **None (UNVERIFIED)** | No | Research only. No code may be reused. |
| 12 | `restaurant-ordering-saas-main.zip` | restaurant-ordering-saas | MIT | No | Supabase channel shape and report-metric concepts reviewed; no code adapted. |
| 13 | `stampee-main.zip` | stampee | MIT | No | Loyalty presentation and RLS-policy concepts reviewed; no code adapted. |
| 14 | `TastyIgniter-4.x.zip` | TastyIgniter 4.x | MIT | No | Laravel skeleton only; no usable code for this stack. |
| 15 | `VoucherVault-main.zip` | VoucherVault | **GPL-3.0** | No | **Rejected for code reuse.** Copyleft; concept-only review of expiry sweeps. |

## 3. Excluded licences

- **GPL-3.0:** `VoucherVault-main`. No code, snippets, templates or assets were copied. Concept-only review is documented in `docs/DINELOOP_REPOSITORY_ANALYSIS.md`.
- **No licence file / UNVERIFIED:** `cafe-app-main`, `maid-cafe-master`, `restaurant-management-system-main`. Treated as all-rights-reserved; no code reused.

## 4. Verification

- Reference archives are research material and are not imported by any application module. Six useful archives remain under `reference-repos/`; redundant/unsuitable archives and the exact duplicate were removed during the 2026-12-14 cleanup. The detailed inventory is in `DINELOOP_MVP_READINESS_AUDIT.md`.
- A search for reference-specific identifiers in application code returns no source matches. This is a pattern-level audit, not a legal opinion.
- If a future change adapts MIT/ISC/Apache-2.0 code, add the file, copyright line, licence text and the exact upstream commit to this document before merging.

## 5. Runtime dependencies

DineLoop declares its npm dependencies in `package.json` and installs them through the registry. They are not copied into the repository. Licence texts remain available in each installed package under `node_modules/`. No dependency was added solely to reproduce a reference implementation.
