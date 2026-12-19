# Design audit: LAB-2

## Headline
The token system is minimal: `frontend/src/app/globals.css` defines only `--background` and `--foreground`. The new equipment UI sets colours, radii and sizes inline with hard-coded values, and some of them drift from the approved mockup (`docs/LAB-2/mockup.html`). The bigger gap is in fidelity: the mockup's Loading and Error states and its coloured status badges were not built. There is no Figma file (has_figma false).

## Token Source
| Item | Found at |
|---|---|
| Token file | `frontend/src/app/globals.css` (2 variables) |
| Mockup tokens (not yet ported) | --bg, --surface, --text, --muted, --border, --primary, --ok/--ok-bg, --oos/--oos-bg, --cert/--cert-bg, --r:6px |
| Spacing base unit | 4 (values seen: 4/8/12/16/24), on scale |
| Defined components | `Badge` (1) |

## Hygiene Scorecard
| Category | Hard-coded values | Files affected | Notes |
|---|---|---|---|
| Colors | 5 | 1 | #c3ccd8 x2, #1d4ed8 x2, #fff |
| Typography | 3 | 2 | 1.1rem, 0.75rem, fontWeight 600 |
| Spacing | ~12 inline | 2 | on the 4px scale |
| Border radius | 4 | 2 | 8 and 4; mockup uses 6 and a pill |
| Shadows | 0 | 0 | - |
| Motion | 0 | 0 | no motion, so reduced-motion handling is not needed |
| **Overall** | **WARN** | | Small token set, inline styles, and mockup states missing |

## Findings Detail
| Severity | Category | Location | Value | Recommended |
|---|---|---|---|---|
| FAIL (P1) | Fidelity/states | `frontend/src/app/(private)/equipment/page.tsx:26` | no loading.tsx / error.tsx | add both, matching the mockup |
| FAIL (P1) | Fidelity/color | `frontend/src/components/equipment/index.tsx:155` | uncoloured badges | ok/oos/cert classes plus tokens |
| WARN (P2) | Color | `frontend/src/components/equipment/index.tsx:26,28,36,38,39` | #c3ccd8, #1d4ed8, #fff | var(--border), var(--primary), var(--surface) |
| WARN (P2) | Radius | `frontend/src/components/ui/badge.tsx:19` | 4 (and 8 in the list) | --r 6px, pill for badges |
| WARN (P2) | Mixed CSS | `frontend/src/components/equipment/index.tsx:23` | inline style object | global classes or a CSS module, with hover and breakpoints |
| NOTE (P3) | Typography | `frontend/src/components/equipment/index.tsx:150` | 1.1rem | type-scale class |

## Pattern checks (2g)
- Placeholder-as-label: none. All inputs are wrapped in a visible `<label>`.
- Colour-only state: none. Badges carry text.
- Icon libraries: none in use.
- Mixed CSS approaches: yes (F-005).

## Needs clarification
- Responsive layout at 375/768/1280 and layout shift can't be judged from the code alone, because there are no screenshots. The filter bar uses flex-wrap; the list is a single-column grid, where the mockup may use multiple columns. Check visually.

## Recommended Next Actions
1. Add equipment `loading.tsx` and `error.tsx` per the mockup (F-001).
2. Port the mockup tokens into globals.css and apply the status and cert badge classes (F-002, F-003, F-004).
3. Move the inline styles into classes with hover and responsive rules (F-005, F-006).
