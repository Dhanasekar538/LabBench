# LAB-9: Work a maintenance ticket through its lifecycle

## Summary
As a technician I want to move a ticket from Reported to Resolved so that equipment returns to service in a controlled way (US-009, FR-009, FR-014, NFR-008).
Jira ticket LAB-9 &middot; Pull request 12

## What changed

- A /tickets board with columns Reported, Triaged and InRepair, a Resolved list, history per card and a header link.

- GET /api/tickets for Lab Technician, Lab Manager and Auditor; PATCH /api/tickets/{ticketId}/status for Lab Technician only.

- A new ticket_events table and advance_ticket database function. The migration is additive and applied to the hosted project.

## How it works
One transaction locks the equipment and ticket rows, checks the version and the next status, saves the step with actor and time, writes the activity log and, when the last open Critical ticket is resolved, returns the equipment to Available.

## Acceptance criteria and evidence
Criterion
 | Result
 | Evidence
 | 
AC-042: forward-only steps record actor and time; a skip is 409
 | Pass
 | Unit and API tests
 | 
AC-043: equipment restored only after the last open Critical ticket
 | Pass
 | API tests, including parallel resolves
 | 
AC-044: 403, 409 TICKET_CLOSED and 412
 | Pass
 | Unit, API and browser tests; screenshots 43 to 46
 | 
AC-045: board and in-place Advance
 | Pass
 | Screenshots 38 to 42
 | 

## Test results
Tier
 | Result
 | 
Unit
 | 215 of 215
 | 
API
 | 145 of 145
 | 
Browser
 | 46 of 46
 | 

## Review and audits
Code review and PR review approved. Security, accessibility, design and HIPAA audits clear. No CI is configured in the repository, so test results come from local runs.

## Known gaps and waivers
No waivers.

- The header row cannot wrap; the Tickets link is likely to crowd or scroll at phone widths (not checked in a browser).

- Advance on a second ticket is ignored while one is saving.

- Keyboard focus is lost after a ticket-changed reload and after Retry.

- The ticket list has no paging.

- A ticket id containing %00 should give 500 instead of 404.

- No aria-current on the Tickets link, a focused card has no name, a hard-coded border colour and duplicated helpers.

- Layouts at 375 px and 768 px were not rendered.

## Screenshots
38. AC-045: technician opens the board and advances a ticket
39. AC-045: each Advance moves one column and adds history
40. AC-045: loading, load error and Retry
41. AC-045: empty board
42. AC-045: failed Advance leaves the card
43. AC-044: ticket changed by someone else
44. AC-044: board permissions (1)
45. AC-044: board permissions (2)
46. AC-044: board permissions (3)

Screenshot files:
- 38-ac-045-ticket-board-tc-045-ac-045-a-technician-opens-the-boa.png
- 39-ac-045-ticket-board-tc-045-ac-045-each-advance-moves-a-repor.png
- 40-ac-045-ticket-board-tc-045-ac-045-html-ticket-board-loading-.png
- 41-ac-045-ticket-board-tc-045-ac-045-html-ticket-board-with-no-.png
- 42-ac-045-ticket-board-tc-045-ac-045-html-ticket-board-a-failed.png
- 43-ac-044-board-permissions-and-stale-tickets-tc-044-ac-044-adv.png
- 44-ac-044-board-permissions-and-stale-tickets-tc-044-ac-044-htm.png
- 45-ac-044-board-permissions-and-stale-tickets-tc-044-ac-044-htm.png
- 46-ac-044-board-permissions-and-stale-tickets-tc-044-ac-044-htm.png
