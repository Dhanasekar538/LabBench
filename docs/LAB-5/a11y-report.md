# Accessibility audit: LAB-5 (WCAG 2.2 AA, after FIX-004)

Verdict: **CLEAR**. 0 P0, 0 P1, 1 P2, 1 P3.

## Earlier findings, fixed in FIX-004
- Toast announcement: the "Booking confirmed" message now sits in an always-rendered `role="status"` live region, so screen readers announce it.
- Select button: the accessible name is "Select|Selected HH:MM to HH:MM UTC", which starts with the visible text.
- Book button: the accessible name is "Book|Booking <equipment>", which starts with the visible text, and `aria-busy` is set while sending.

## Slot grid (NFR-011)
Met. Each slot has an accessible name (time range, state, group that booked it or the reason). Each state has an icon, a text label and its own border style, so status does not depend on colour. Selection shows an outline, the button text and `aria-pressed`.

## Findings still open
- P2: below 767px the My bookings table is set to `display: block`, so browsers may drop the table, row and cell roles. Fix: add explicit ARIA roles (table, rowgroup, row, columnheader, cell). The header row is clipped, not hidden, so it stays in the accessibility tree.
- P3: on mobile each cell label is read twice (data-label and column header).

## Needs a manual check
Real contrast of slot colours; the size of the Select button (may be under 24 px tall); reflow at 320 px; what screen readers announce for the stacked table.
