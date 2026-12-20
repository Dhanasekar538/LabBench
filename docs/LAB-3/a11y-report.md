# LAB-3 accessibility audit (WCAG 2.2 AA, NFR-011)

Verdict: **CLEAR**. 0 P0, 0 P1, 0 P2, 1 P3.

No axe scan ran because `@axe-core/playwright` is not installed. This audit is judged from the code only.

Files reviewed: `frontend/src/components/availability/index.tsx`, `frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx`, `frontend/src/components/equipment/index.tsx` (Availability link).

## NFR-011
- Slot accessible names: pass. `slotName()` produces e.g. "10:00 to 10:30, booked by group G-BIO" and "HH:MM to HH:MM, unavailable, <reason>".
- Status not shown by colour alone: pass. Each slot shows text (Free / Booked by ... / Past / Unavailable) and an icon. Border styles also differ. There is a text legend.
- Keyboard-operable date picker: pass. Native `<input type=date>` in a `<label>` with the text "Date (UTC)".
- UTC labelling: pass.

## Checklist
- 1.3.1 pass: `main`, `section` with aria-label, `h1`, lists for the legend and grid.
- 2.5.3 pass: the link name "Availability for <name>" contains its visible text.
- 4.1.3 pass: loading uses `role=status`; the window error, load error and Out of Service banner use `role=alert`.
- 2.1.1 pass: only a native input and buttons or links.
- 1.4.3 contrast: likely pass; needs a manual check.

## Findings
- F-001 (P3) `frontend/src/components/availability/index.tsx:251`: the slot name is an `aria-label` on a non-interactive `<li>`. Some screen readers do not read it in browse mode. Evidence: `aria-label={slotName(slot)}`. Fix: also render `slotName(slot)` as visually hidden text inside the `li` (and mark the visible duplicate aria-hidden), or confirm with a manual screen-reader check.

## Needs a manual check
Screen-reader output for the li names; real contrast and focus ring; reflow at 320px; target size of the Availability link and Try again button.
