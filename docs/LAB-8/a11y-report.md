# Accessibility audit: LAB-8

**Verdict: CLEAR.** No P0 or P1. Four P2 findings, listed and not blocking.

Standard: WCAG 2.2 AA. Judged from code only; nothing was run in a browser.

## Findings (all in `frontend/src/components/equipment/report-fault-dialog.tsx`)

| ID | Severity | Criterion | Problem |
| --- | --- | --- | --- |
| F-001 | P2 | 2.4.3 | The focused submit button is disabled during the request. After a failure focus is not restored, so Escape and the Tab trap can stop working. |
| F-002 | P2 | 4.1.3 | Client-side field errors have no live region, and focus moves before the error is rendered. |
| F-003 | P2 | 3.3.2 | Required fields and the 10 to 500 character limit are not stated before submission (also in the mockup). |
| F-004 | P2 | 1.4.11 | The textarea border is about 1.6:1 on white; 3:1 is required (also in the mockup). |

## Existing issue outside this change

The global focus outline in `globals.css` (`#f59e0b`) is about 2.1:1 on white, below 3:1.

## Needs a manual check

- Focus position after a failed submit in Chrome, Firefox and Safari.
- Shift+Tab from the description while no severity is selected may leave the dialog.
- Screen-reader announcements for dialog, errors and success notice.
- Zoom to 200%, 320px width and increased text spacing.
