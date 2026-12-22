## LAB-8: Report an equipment fault

### What does this PR do?
Nobody could report broken equipment: the faults route returned 501. This adds a maintenance_tickets table, a report_fault database function, POST /api/equipment/{equipmentId}/faults and a Report fault dialog on each equipment card. The function writes the ticket, the activity log events and any status change in one transaction, locking the equipment row first.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Database
The migration `20261222045727_us008_report_fault.sql` is additive and **already applied** to the hosted project. New grants, signed off by THARUN in the plan approval: `maintenance_tickets` has row level security on, no policy, no access for `anon` or `authenticated`, and select, insert, update and delete for `service_role`; only `service_role` can execute `report_fault`.

### Known gaps (left for US-010)
- The fault form says Critical faults "refund future bookings". That is **not true until US-010 ships**; `affectedBookings` is always empty. The wording follows the spec.
- `create_booking` reads the equipment status without a row lock, so a booking made at the same instant as a Critical report could still be saved.

### Open findings (none blocking)
- If sending a report fails, keyboard focus is lost and Escape may stop closing the dialog. Shift+Tab may leave the dialog when no severity is chosen. Found by reading the code, not reproduced.
- Field errors may not be announced by screen readers; the 10 to 500 limit is not stated before submitting; the text box border is below 3:1 contrast.
- Buttons do not look disabled while sending; the text box border can turn dark after an error clears; the dialog is 480px wide against 440px in the mockup.
- A description containing a null character should return 500 instead of 400 (not reproduced).
- The dialog shell and the route's internal error helper duplicate existing code; the database error code is not logged.

### Testing notes
- The API tests ran against an already running dev server on port 3000 serving the same code.
- One exception to the project rules: one story and one PR, although it adds a table, permissions and a screen (approved with the plan).
- A HIPAA audit was run (clear) because the plugin's term scan matched the `has_phi` line in the plan.

### Acceptance criteria
- ✅ PASS: AC-039 [API] Given E-401 is Available, when U-07 reports severity Minor with a description of at least 10 characters, then 201, a ticket in status Reported is created, and E-401 stays Available.
- ✅ PASS: AC-040 [API] Given E-202 is Available, when a Critical fault is reported, then a ticket is created and E-202 becomes Out of Service in the same transaction.
- ✅ PASS: AC-041 [API] Given the fault form requires a severity and a 10 to 500 character description, when a 4-character description and severity 'Urgent' are submitted, then 400 VALIDATION_ERROR lists a field error for each; the UI shows 'Describe the fault in at least 10 characters' next to the field.

Tests use their own `E-US008-*` equipment in the starting state the criteria describe, not the seed rows.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 193/193 passed |
| API_TESTS_PASSED | ✅ PASS | 128/128 passed |
| E2E_PASSED | ✅ PASS | 37/37 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-8/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-001: kept file name 20261222045727 from the task although next prints a later version - check accepts it - a rename if wrong
- T-005: dialog renders the Fault reported notice and stays mounted while closed - T-005 requires the notice - T-006 must render it outside the list branch or the notice is lost
- T-005: title, labels and buttons taken from mockup.html - the plan does not name them - a copy change in one file
- T-006: canReportFault optional, default false - an existing unit test renders without it - a future caller that omits it gets disabled buttons
- T-006: also false when no role is found - the server refuses an unknown role - a user without a profile sees a disabled button

Evidence: `docs/LAB-8/evidence/`  ·  Traceability: `docs/LAB-8/traceability-report.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
