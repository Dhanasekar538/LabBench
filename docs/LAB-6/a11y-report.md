# Accessibility audit: LAB-6 (WCAG 2.2 AA, NFR-011)

Verdict: **CLEAR**. P0 0, P1 0, P2 0, P3 2.

Scope: `frontend/src/components/bookings/index.tsx` and `frontend/src/app/globals.css`, compared with `docs/LAB-6/mockup.html`.

## Passes
- 2.1.1 / 2.1.2: every control is a native `<button type="button">`. Tab and Shift+Tab cycle inside the dialog, Escape closes it (unless a request is running), and focus returns to the opener. If the opener is gone, focus goes to the notice or error message.
- 4.1.2 / 2.5.3: dialog has `role="dialog"` and `aria-modal="true"`. Each row button is named `Cancel booking <id>`, which contains the visible word "Cancel".
- 4.1.3: success uses `role="status"`, errors use `role="alert"`.
- 1.4.1 (NFR-011): status is text ("Status: Cancelled"); a non-cancellable row shows a text reason, not colour.
- 1.3.1: the new Actions column has `th scope="col"` and a `data-label` per cell.
- 1.4.3: token contrast by calculation: #1d4ed8 on #fff about 6.7:1, #b42318 on #fff about 6.5:1, #4b5563 on #fff about 7.6:1.

## Findings (P3)
- F-001: while the request runs, the focused Confirm button is natively disabled, so focus is lost and "working" is not announced. Fix: `aria-disabled` plus a `role="status"` text.
- F-002: the dialog's accessible name is a fixed `aria-label` ("Cancel booking") that differs from the visible heading "Cancel this booking?". The e2e tests look the dialog up by this name. Fix: `aria-labelledby` plus `aria-describedby`, with the tests updated together.

## Needs a manual check
Screen-reader announcement order, `aria-modal` behaviour across screen readers, 200% zoom and 320 px reflow, focus-ring visibility on the red filled button.
