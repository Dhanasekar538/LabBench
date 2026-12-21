# Design audit: LAB-6 (cancel a booking)

Verdict: **CLEAR**. P0 0, P1 0, P2 1, P3 3. No Figma link (has_figma false).

The cancel UI matches the approved mockup (`docs/LAB-6/mockup.html`): title "Cancel this booking?", "You will get N credits back", Keep booking (secondary) then Confirm cancel (filled danger), outlined danger row button, an Actions column, and the mockup's `--danger`, `--primary` and `--muted` values. This round added the tokens `--card`, `--primary`, `--danger` and `--muted` to `globals.css`.

## Findings
| Severity | Category | Location | Value | Recommended token |
|---|---|---|---|---|
| WARN (P2) | Color | `frontend/src/components/bookings/index.tsx:99` | `#c3ccd8` | `--line` (as in the mockup) |
| NOTE (P3) | Color | `frontend/src/components/bookings/index.tsx:96` | `#fff` | `--on-danger` |
| NOTE (P3) | Color | `frontend/src/app/globals.css:69` | `rgba(16, 24, 40, 0.55)` | `--overlay` |
| NOTE (P3) | Typography | `frontend/src/components/bookings/index.tsx:102` | `fontSize: 14` | `--text-sm` |

## Hygiene scorecard (changed lines only)
Colors 3 hard-coded, typography 1, spacing 0 off the 4 px grid, no new radius or shadow, no motion. Overall PASS.

## Needs clarification
Responsive layout at 375, 768 and 1280 px and layout shift could not be judged from code. The e2e evidence screenshots can be used to confirm.

## History
The first round raised three P2 (inline dialog instead of overlay, no reason on non-cancellable rows, raw hex colours) and one P3 (destructive buttons not styled as danger). They were fixed in FIX-3 and this report is the re-audit.
