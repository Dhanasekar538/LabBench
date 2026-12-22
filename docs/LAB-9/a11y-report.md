# LAB-9 accessibility audit (WCAG 2.2 AA)

**Verdict: CLEAR.** No P0 or P1. 3 P2 and 2 P3; none block.

Method: code reading only. No browser, axe scan or screen reader was run.

## Findings

| ID | Severity | Criterion | Where | Issue |
| --- | --- | --- | --- | --- |
| F-001 | P2 | 2.4.3 | `frontend/src/components/tickets/index.tsx:171` | Focus is lost when a 412/409 reload moves the card to another list |
| F-002 | P2 | 2.4.3 | `frontend/src/components/tickets/index.tsx:140` | Focus is lost when Retry is pressed |
| F-003 | P2 | 1.4.10 | `frontend/src/components/hoc/header.tsx:59` | The added link makes the non-wrapping header row wider than 320px (estimated); the mockup wraps it |
| F-004 | P3 | 4.1.2 | `frontend/src/components/hoc/header.tsx:59` | No `aria-current` on the Tickets link; the mockup has it |
| F-005 | P3 | 4.1.2 | `frontend/src/components/tickets/index.tsx:75` | The card that receives focus has no accessible name |

## Existing issue outside this change

The global `:focus-visible` outline in `frontend/src/app/globals.css` is about 2:1 against light backgrounds, below 3:1. Worth a separate fix.

## Needs a manual check

- Header and board at 320px width and 200% zoom.
- Screen reader announcement of status messages and of focus on a moved card.
- Voice control and switch access.
