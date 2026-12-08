# TableFlow — License Audit (Phase 0)

## Audit scope

Five reference ZIP archives were inspected. `nutrixpos/pos` was not supplied. Only README/license files and targeted source files were read. No code, assets, schemas, package manifests, or migrations were copied into TableFlow. No installer or repository script was executed.

## Repository classifications

| Repository | License evidence | Copyright notice | Classification | Obligations if reused | TableFlow decision |
|---|---|---|---|---|---|
| TastyIgniter 4.x | `LICENSE.md` — MIT | Copyright (c) Samuel Adepoyigi `<sam@sampoyigi.com>` | Potentially reusable with compliance | Include MIT license and copyright notice in copies/substantial portions; no warranty | **Research only.** No code reused. Archive contains only Laravel skeleton; no restaurant domain code |
| phojie/ordering-management-system | `LICENSE` — MIT | Copyright (c) 2022 Advance Restaurance Management System | Potentially reusable with compliance | Include MIT license and copyright notice; no warranty | **Research only.** No code reused. Patterns reimplemented independently |
| sepy-dev/cafe-app (`cafe-app-main`) | README says "custom-built application for cafe management. All rights reserved"; no LICENSE file | No explicit copyright holder line beyond README statement | Not approved for code reuse | None granted | **Research only.** No code reused |
| agnes-it/maid-cafe | No repository-level license found. Vendor licenses exist only under bundled third-party folders | No repository copyright notice found | Not approved for code reuse | None granted | **Research only.** No code reused |
| nutrixpos/pos | Not supplied | Unknown | Requires legal review if supplied later | Unknown | **Unavailable.** No findings, no reuse |
| iMeals | `LICENSE.txt` — Apache License 2.0; source headers repeat license | Copyright 2015 Grégory Saive | Potentially reusable with compliance | Preserve license, copyright/patent/trademark notices; mark modified files; include NOTICE if present; patent grant terms | **Research only.** No code reused |

## Third-party license observations

- `maid-cafe` bundles vendor licenses for jQuery, Select2, XRegExp, D3, and fonts inside its static asset folders. These were **not** copied.
- No reference dependency manifest was adopted. TableFlow will install only its own declared dependencies.
- No GPL-licensed code was identified in the supplied, inspected files. The brief's GPL warning concerning `nutrixpos/pos` could not be evaluated because that repository is absent.

## Reuse decision

**No source code from any reference repository was reused.** All TableFlow code will be independently implemented from the product brief and the architectural lessons recorded in `docs/REPOSITORY_RESEARCH.md`.

## Required future actions before any reuse

1. Inspect the specific file and its copyright header.
2. Confirm the repository-level license and any `NOTICE` file.
3. Record the file path, license, copyright holder, and modification notes in this audit.
4. For missing-license repositories, obtain explicit authorization or avoid reuse.
5. For Apache-2.0 code, retain notices and mark modified files.
6. For MIT code, retain license/copyright text.
7. Never integrate GPL code into a proprietary product without legal review.

## Production disclaimer

This prototype is not production-secure. Role switching is a demo mechanism, payments are simulated, and Supabase RLS/auth must be completed and verified before real customer data is used.
