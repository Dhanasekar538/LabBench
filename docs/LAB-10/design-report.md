# Design audit: LAB-10

**Verdict: CLEAR** (0 P0, 0 P1, 0 P2, 1 P3)

## Headline
The only UI change is in `frontend/src/components/bookings/index.tsx`: a new status text and a Rebook link, using the existing `var(--primary)` token. No new raw colours, shadows, radii or motion. No Figma frame applies.

## Comparison with the approved mockup
| Item | Result |
|---|---|
| Status text exactly `Needs reschedule - equipment out of service`, no `Status: ` prefix | Match |
| Other rows keep the `Status: ` prefix | Match |
| Rebook link style | Match |
| Rebook target and accessible name with the booking id | Match |
| No Cancel button on flagged rows | Match |
| Loading, empty and error states | Unchanged |
| Status conveyed by text, not colour | Match |
| Cell text alignment below 768px | Differs, see F-001 |

## Findings
| Severity | Location | Issue | Recommendation |
|---|---|---|---|
| P3 (F-001) | `frontend/src/components/bookings/index.tsx:325` (rule at line 69) | No `text-align` in the phone layout, unlike `mockup.html:43-44`. The gap predates this story; read from CSS, not seen rendered. | Add `text-align: right` to `table.resp td` and `text-align: left` to its `::before`. |

## Needs clarification
- 375px and 768px were judged from the CSS only; the screenshot checked is 1280px wide.
- Layout shift was not measured.

The finding does not block the PR.
