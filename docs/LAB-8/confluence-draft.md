# LAB-8: Report an equipment fault

## Summary
As a researcher I want to report a fault so that technicians know about it and nobody books broken equipment (US-008, FR-008, NFR-006).

## What changed
- Each equipment card has a "Report fault" button that opens a dialog for severity (Minor, Major or Critical) and a description of 10 to 500 characters. The button is disabled for an Auditor.
- `POST /api/equipment/{equipmentId}/faults` replaces the 501 stub.
- A new `maintenance_tickets` table holds the tickets, seeded with T-1, T-2 and T-3.
- A Critical fault also sets the instrument to Out of Service. Minor and Major faults leave its status unchanged.

## How it works (diagram)
1. The route checks the role on the server (Researcher, Lab Manager, Lab Technician).
2. It validates the body and returns 400 `VALIDATION_ERROR` with an error for each failing field.
3. The `report_fault` database function locks the equipment row, saves the ticket, writes the activity log events and, for Critical, changes the status. All of this is one transaction.
4. The route returns 201 with the ticket, the equipment status and `affectedBookings`.

Full diagrams: `docs/LAB-8/plan-diagram.md`.

## Acceptance criteria and evidence
| Criterion | Result | Screenshots |
| --- | --- | --- |
| AC-039: a Minor fault returns 201, the ticket is Reported and the equipment stays Available | Pass | 35, 36 |
| AC-040: a Critical fault creates a ticket and sets Out of Service in the same transaction | Pass | 37 |
| AC-041: invalid severity and short description give a field error for each | Pass | 32, 33, 34 |

## API / data changes
- Request: `severity`, `description`. Response 201: `ticket`, `equipmentStatus`, `affectedBookings` (always empty for now).
- Errors: 400 `VALIDATION_ERROR`, 401, 403 `FORBIDDEN_ROLE`, 404 `NOT_FOUND`.
- Migration `20261222045727_us008_report_fault.sql`, additive, applied to the hosted project.
- New permissions (signed off by THARUN): row level security on `maintenance_tickets` with no policy and no access for signed-in or anonymous users; `service_role` can read and write it and is the only role that can run `report_fault`.

## Testing
- Unit 193/193, API 128/128, browser 37/37 (whole suite).
- Lint, types, format, build and secret scan passed.
- Code review approved; security, accessibility, design and HIPAA audits clear; PR review approved.
- Tests use their own `E-US008-*` equipment and do not change the seed rows.

## Known gaps and waivers
No waivers.

Left for US-010:
- The fault form says Critical faults refund future bookings. That is not true until US-010 ships, and `affectedBookings` is always empty.
- A booking made at the same instant as a Critical report could still be saved, because `create_booking` reads the equipment status without a row lock.

Open findings, none blocking:
- If sending a report fails, keyboard focus is lost and Escape may stop closing the dialog. Shift+Tab may leave the dialog when no severity is chosen. Found by reading the code, not reproduced.
- Field errors may not be announced by screen readers, the length limit is not stated before submitting, and the text box border contrast is below 3:1.
- Buttons do not look disabled while sending, the text box border can turn dark after an error clears, and the dialog is wider than the mockup.
- A description containing a null character should return 500 instead of 400 (not reproduced).
- Duplicated dialog and error-handling code; the database error code is not logged; two colour values have no token.
- The credits API test picks any equipment row, so it could collide with the new API tests.

Not checked: the layout at 375 and 768 pixel widths, and screen readers. No CI workflow is configured; test results are from local runs.

## Links
PR: https://github.com/Dhanasekar538/LabBench/pull/11 · Jira: https://bitcot-team-fxa09g1l.atlassian.net/browse/LAB-8
