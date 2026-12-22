# LAB-10: Be protected when equipment goes out of service

## Summary
As a researcher I want my future bookings on broken equipment flagged and refunded automatically so that I can rebook elsewhere (US-010, FR-010, FR-012).

## What changed
- A Critical fault flags every future Confirmed booking on the equipment as Needs Reschedule, refunds it in full and logs one activity event, in the same transaction as the ticket.
- The fault response lists the flagged bookings in affectedBookings.
- Creating a booking locks the equipment row so it cannot slip in during a fault report.
- My bookings shows "Needs reschedule - equipment out of service" with a Rebook link to the equipment's availability page.

## How it works (diagram)
Fault report: lock equipment row, create ticket, set Out of Service, lock future Confirmed bookings, flag each, write Refund and activity event, return ids. A booking made at the same time waits on the equipment row and then sees Out of Service.

## Acceptance criteria and evidence
| Criterion | Result | Evidence |
| --- | --- | --- |
| AC-046: flagged, refunded, logged once | Pass | Unit and API tests |
| AC-047: running booking untouched | Pass | Unit and API tests |
| AC-048: status and Rebook link, no restore | Pass | API, unit and browser tests; screenshots 08 to 10 |

## API / data changes
One migration replaces the report_fault and create_booking functions; it is applied to the online database. No table, grant or policy change.

## Testing
| Tier | Result |
| --- | --- |
| Unit | 257 of 257 |
| API | 173 of 173 |
| Browser | 58 of 58 |

Code review and PR review approved. Security, accessibility, design and HIPAA audits clear. No CI is configured, so these are local runs.

## Known gaps and waivers
No waivers.
- If My bookings is already open when a fault flags a booking, Cancel fails with "Try again" until the page is reloaded (PR review, P3).
- At phone widths table text is not right-aligned as in the mockup (design audit, P3); layouts at 375 and 768px were not rendered.
- Older accessibility issues on this screen: focus ring contrast, card overflow at 320px, table semantics below 768px.
- Cancelling a Needs Reschedule booking is out of scope; older Critical faults are not backfilled.
- Parallel tests check outcomes but cannot force both orderings.
- API tests may leave fixture users U-US010-91/92 and groups G-US010-91/92 in the database.

## Links
PR: https://github.com/Dhanasekar538/LabBench/pull/14 · Jira ticket: https://bitcot-team-fxa09g1l.atlassian.net/browse/LAB-10
