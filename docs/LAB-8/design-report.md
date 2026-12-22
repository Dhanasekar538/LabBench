# Design audit: LAB-8

**Verdict: CLEAR** (no P0 or P1; 2 P2, 2 P3)

Basis: source read, the approved mockup, and four 1280px screenshots from `docs/LAB-8/evidence` (32, 34, 36, 37). The app was not run for this audit.

The new dialog uses the project's colour tokens for nearly everything. Layout and copy match the approved mockup, apart from the items below.

## Findings

| ID | Severity | Location | Issue | Recommended |
|---|---|---|---|---|
| F-001 | P2 | `report-fault-dialog.tsx` (Cancel and Submit report) | Disabled buttons look enabled while sending | Opacity 0.55 and `not-allowed` cursor when busy |
| F-002 | P2 | `report-fault-dialog.tsx` (textarea styles) | Textarea border turns dark after an error clears (from code, not rendered) | Override the full `border` shorthand |
| F-003 | P3 | `report-fault-dialog.tsx` (dialog style) | Dialog is 480px wide, mockup is 440px | `boxSizing: "border-box"` |
| F-004 | P3 | `report-fault-dialog.tsx` | Raw hex values with no token | Add `--border` and `--on-primary` later |

## Needs clarification

- No screenshot at 375px or 768px was among those reviewed. From the code, no problem is expected.
- The `Fault reported` notice pushes the list down by about 40px, as the mockup does.
- The policy text's refund sentence is not true until US-010 (accepted known gap).
