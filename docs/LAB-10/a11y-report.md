# Accessibility audit: LAB-10

**Verdict: CLEAR.** No findings (P0 0, P1 0, P2 0, P3 0).

This was a read-only code audit against the WCAG 2.2 AA checklist. Nothing was run in a browser. Contrast and size figures are calculated from the CSS values.

## Scope

The only UI file changed is `frontend/src/components/bookings/index.tsx`. It adds the flagged status text and the Rebook link, and removes the old "cannot be cancelled here" text. `badge.tsx`, `globals.css`, the bookings page and `docs/LAB-10/mockup.html` were also read. The other changed files render no UI.

## Checks on the changed UI

| Criterion | Result | Basis |
| --- | --- | --- |
| 1.3.1 Info and relationships | Pass at 768px and wider | The new content sits in the existing table cells, with `scope="col"` headers and a caption. See note 3 for narrow screens. |
| 1.4.1 Use of color | Pass | The status is the text "Needs reschedule - equipment out of service". The link is underlined. |
| 1.4.3 Contrast | Pass | Link `#1d4ed8` on `#f5f7fa` is about 6.2:1. Badge text is `#1a2433` on the same background. |
| 2.1.1 Keyboard | Pass | Rebook is a Next.js `Link` with an `href`. |
| 2.4.3 Focus order | Pass | The link follows row order and has no positive `tabindex`. |
| 2.4.4 Link purpose | Pass | The accessible name is `Rebook booking <id>`, unique per row. |
| 2.4.7 Focus visible | Pass | The global `:focus-visible` outline applies. See note 1 for its contrast. |
| 2.5.3 Label in name | Pass | The accessible name starts with "Rebook". |
| 2.5.8 Target size | Pass | About 32px high and wider than 24px. |
| 4.1.2 Name, role, value | Pass | Native link role with an accessible name. |
| 4.1.3 Status messages | Not applicable | The flagged status appears when the list loads. |

## Pre-existing issues, not caused by this change

1. **Focus ring contrast (1.4.11).** `globals.css:23` `outline: 3px solid #f59e0b` is about 2:1 against `#f5f7fa`, below 3:1.
2. **Card overflow at 320px (1.4.10).** `index.tsx:66` sets `width: 100%` on padded `td` cells with no `box-sizing: border-box`. Confirm in a browser.
3. **Table semantics below 768px (1.3.1).** `index.tsx:66` and `:69` change table display, and some browsers then stop exposing table roles.

## Optional improvement

The Rebook name uses the booking id, which is not visible in the row. Adding the equipment name would help. The approved mockup and the existing Cancel button use the same pattern, so this is not a finding.

## Needs a manual check

- Screen-reader output for the table below 768px.
- Reflow at 320px and 200% zoom, including wrapping of the longer status badge.
- Voice control activation of "Rebook" when several rows are flagged.
