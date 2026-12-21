# Design audit: LAB-7 (Credits page)

Verdict: **CLEAR** (0 P0, 0 P1, 3 P2, 1 P3)

## Headline
The app has a very small token system. `frontend/src/app/globals.css` declares only `--background` and `--foreground`. The approved mockup also defines `--card`, `--border`, `--muted`, `--primary`, `--ok`, `--warn`, `--err` and `--radius`, but these were never added to the app. The new `credits/index.tsx` styles everything with inline `CSSProperties` and raw hex values. The same values appear in 6 component files (27 occurrences), so the real gap is missing token extraction, not just this ticket.

## Token source
| Item | Found at |
|---|---|
| Token file | `frontend/src/app/globals.css` (2 colour vars only) |
| Mockup tokens | `docs/LAB-7/mockup.html:8` |
| Spacing base unit | 4/8 (values used: 4, 8, 10, 16, 24) |
| Components | `Badge` (`@/components/ui/badge`) |

## Hygiene scorecard
| Category | Hard-coded | Files | Notes |
|---|---|---|---|
| Colors | 8 | 1 (6 across the app) | `#c3ccd8` x4, `#1d4ed8` x2, `#a4161a` x2, plus `#fff` x2 |
| Typography | 4 | 1 | `2rem`/`1rem` sizes, weights 400/600/700, `monospace` |
| Spacing | ~12 | 1 | `10px` padding is off the 4/8 scale |
| Radius | 3 | 1 | 8 everywhere, which matches the mockup's `--radius` |
| Shadows | 0 | 0 | none |
| Motion | 0 | 0 | no motion, so no reduced-motion handling is needed |
| **Overall** | **WARN** | | Has a token file but large gaps, and colours drift from the mockup |

## Findings
| Sev | Category | Location | Value | Recommended |
|---|---|---|---|---|
| P2 | Color | credits/index.tsx:21 | `#c3ccd8` | `var(--border)` = #cfd6e0 |
| P2 | Color | credits/index.tsx:42 | `#1d4ed8` | `var(--primary)` = #0b5cad |
| P2 | Color | credits/index.tsx:193 | `#a4161a` | `var(--err)` |
| P3 | State | credits/index.tsx:187 | text-only loading | skeleton as in mockup |

## Mockup fidelity
These match the mockup: the balance card with `Balance X of Y` aria-label, the stats row, the ledger table columns and the UTC labels, the empty-state copy, the error card with code and request id, and the period selector. Two deviations were already recorded and are not counted as findings: on 403 FORBIDDEN_GROUP the page hides Retry and leaves out the "Back to my group" button, and the group picker is a hard-coded list.

## Component patterns
Every select has a visible `<label>`, so there is no placeholder-as-label. Ledger types use a text `Badge`, so state is not shown by colour alone. No icon libraries are used. All styling is inline styles, the same approach as the other components.

## Needs clarification
Layout at 375, 768 and 1280 px could not be checked from code alone, and no screenshots were provided. The controls use `flexWrap` and the table has an `overflowX: auto` wrapper, so the layout should adapt.

## Recommended next actions
1. Copy the mockup's `:root` tokens into `globals.css` and replace the hex values at lines 21, 42 and 193 (and their repeats).
2. Add a skeleton to the loading state (line 187).
3. Later: extract the shared tokens across all 6 component files.
