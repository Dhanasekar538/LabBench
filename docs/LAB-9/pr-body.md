## LAB-9: Work a maintenance ticket through its lifecycle

### What does this PR do?
Technicians had no way to move a maintenance ticket through its lifecycle (US-009). This adds a ticket_events table and an advance_ticket database function, GET /api/tickets, PATCH /api/tickets/{ticketId}/status for Lab Technicians only, a /tickets board and a header link. The status change, step history, activity log and equipment restore happen in one transaction, so they cannot drift apart. The migration is additive and already applied to the hosted project.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-042 [Unit] Given ticket T-2 is Reported, when a technician moves it to Triaged, then InRepair, then Resolved, and separately tries Reported to Resolved on a new ticket, then each valid step records actor and timestamp; the skip returns 409 INVALID_TRANSITION.
- ✅ PASS: AC-043 [API] Given E-302 is Out of Service and its only open Critical ticket T-1 is InRepair, when T-1 is resolved, then E-302 becomes Available; if a second open Critical ticket exists, E-302 stays Out of Service.
- ✅ PASS: AC-044 [API] Given T-3 is Resolved, when a researcher tries to change any ticket, and a technician tries to change T-3, then the researcher gets 403 FORBIDDEN_ROLE and the technician gets 409 TICKET_CLOSED; a stale If-Match returns 412.
- ✅ PASS: AC-045 [E2E] Given a technician opens /tickets, when the board loads and they press 'Advance' on T-1, then three columns Reported, Triaged and InRepair plus a Resolved list are shown; the card moves one column without reload and its history shows the new step.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 215/215 passed |
| API_TESTS_PASSED | ✅ PASS | 145/145 passed |
| E2E_PASSED | ✅ PASS | 46/46 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-9/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-001: kept file name from tasks.md - it passes migration_version check - rename before apply
- T-001: revoke all on ticket_events from service_role before granting select, insert - plan says select and insert only - one extra revoke to remove
- T-001: advance_ticket returns {ticket, equipmentStatus} without reportedBy - board updates in place - T-003 reshapes or follow-up migration
- T-001: history ordered by at then status order - fixed test clock shares timestamps - order clause changes
- T-002: new BoardTicket type, MaintenanceTicket unchanged - fault report path needs required reportedBy - rename or merge a type
- T-002: Resolved returns TICKET_CLOSED, other non-next returns INVALID_TRANSITION - matches plan - one branch to change
- T-003: reportedBy only for Lab Manager and Auditor - matches plan - add new roles to REPORTER_ROLES
- T-003: ticket in advance result also carries equipmentName and history - function returns them - exact-key matching must allow them
- T-003: non-integer or out-of-range ifMatch sent as null, reported stale - plan says non-numeric is stale - 412 instead of 500
- T-004: empty status query means no filter - matches GET /api/equipment - returns all instead of 400
- T-004: list returned as data.tickets beside meta.requestId - existing success envelope - tests reading top-level tickets fail
- T-005: If-Match accepted bare or quoted, non-digit values stale - matches cancel route - 412 for odd forms
- T-005: TICKET_STATUSES imported for body validation, transitions stay in SQL - avoids duplication - none
- T-006: card replaced from PATCH response without refetch - follows mockup - stale card until reload if fields missing
- T-006: ticket-changed message shows only after reload succeeds - it says the list was reloaded - test may assume other timing

Evidence: `docs/LAB-9/evidence/`  ·  Traceability: `docs/LAB-9/traceability-report.md`

### Known issues (non-blocking)
- The header row cannot wrap, so the new Tickets link is likely to crowd or scroll at phone widths (calculated from code, not seen in a browser).
- While one Advance is saving, a click on another ticket is ignored without feedback.
- Keyboard focus is lost after a "ticket changed" reload and after Retry.
- Duplicated helpers, a hard-coded card border colour, no `aria-current` on the Tickets link.
- A ticket id containing `%00` should give 500 instead of 404 (found by reading).

### Permissions
New grants on `ticket_events` and execute on `advance_ticket` (`service_role` only) were signed off by THARUN at plan approval.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
