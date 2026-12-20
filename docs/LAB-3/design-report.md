# Design audit LAB-3

Verdict: **CLEAR**. 0 P0, 0 P1, 4 P2, 1 P3.

The availability view matches the approved mockup on copy, the state set (loading, window error, load error, empty, Out of Service banner, legend, four slot states with icon, text and border style so status is not shown by colour alone) and the type and spacing values. Styling is all inline `style` objects with raw hex. `frontend/src/app/globals.css` declares only `--background` and `--foreground`, so the mockup's slot colours are candidates for tokenisation, not violations of a contract.

## Findings
| Sev | Category | Location | Issue |
|---|---|---|---|
| P2 | Color | index.tsx:33 | slot colours are raw hex; the mockup tokens (--free-*, --booked-*, --past-*, --una-*, --border, --muted) are missing from globals.css |
| P2 | Layout | index.tsx:91 | grid uses `repeat(auto-fill, minmax(160px, 1fr))`; the mockup uses 2 columns, 3 at 768px and 4 at 1280px |
| P2 | Layout | index.tsx:174 | the mockup's card container (white, 1px border, 8px radius, 20px padding) is missing |
| P2 | Copy/state | index.tsx:264 | for a past date the mockup shows "All times are UTC. This date is in the past: no banner, no reason."; the built meta line is always the plain text |
| P3 | Motion | index.tsx:95 | the skeleton is a flat colour; the mockup has a shimmer with a reduced-motion fallback (acceptable) |

## Declared divergences (accepted, not findings)
- The 422 message reads "Choose a date up to <maxDate>".
- The banner appends `data.reason` after the fixed text.
- The role-switch notes and the "Viewing as" line are not built.

## Needs clarification
Responsive behaviour at 375, 768 and 1280 and layout shift could not be checked without screenshots; judged from code only.
