# LAB-7 accessibility audit (WCAG 2.2 AA)

Verdict: **CLEAR** (0 P0, 0 P1, 2 P2, 2 P3)

Scope: frontend/src/components/credits/index.tsx, frontend/src/app/(private)/credits/page.tsx, and the new Credits link in frontend/src/components/hoc/header.tsx.

## Findings
- **F-001 (P2, 2.5.3 Label in name):** the Period select's aria-label "Period" overrides the visible label "Period (UTC month)". Remove the aria-label.
- **F-002 (P2, 4.1.2):** aria-label is on a generic `<div>` for the balance, so the name may be ignored. Use visible or visually hidden text instead.
- **F-003 (P3, 4.1.3):** the whole data card is a live region, so too much is announced.
- **F-004 (P3):** the table's aria-label overrides its visible caption.

## Passed
- 1.3.1: one h1; h2 for the error and empty states; table has a caption and th scope=col; selects are inside `<label>`; page is wrapped in `<main>`.
- 1.4.1 / NFR-011: ledger type is shown as a text Badge; errors show a text heading, the message and the code, so they are not shown by colour alone.
- 2.1.1: native select, button and Link only; no click handlers on div or span.
- 4.1.3: loading uses role=status with aria-busy; errors use role=alert.
- Rule 8: times are labelled UTC ("Time (UTC)", "2026-03-02 09:30 UTC", "Period ... (UTC)").
- Reflow: the table sits in an overflowX:auto wrapper, and controls use flex-wrap.
- Header Credits link: descriptive text, and the underline means it does not rely on colour.

## Needs a manual check
- 1.4.3 / 1.4.11 contrast of #1d4ed8 on #fff (expected to pass), the #c3ccd8 borders (about 1.6:1; the select boundary may fall below 3:1 for non-text contrast), and the white header link on the header background.
- 2.4.7 focus visibility on the styled selects and the Retry button (no outline override found, but this needs checking in a browser).
- Screen-reader announcement order when switching group or period.
- mockup.html was not compared here; it belongs to the design audit.
