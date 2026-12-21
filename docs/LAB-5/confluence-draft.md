# LAB-5: Book equipment

## Summary
A researcher can now book an instrument for a time range from the availability grid. The price shown in the live quote is the price charged, because the quote and the booking use the same pricing function. Credits are spent through the credit ledger, and two researchers can never hold the same slot.

## What changed
- New API: `POST /api/bookings` (create a booking, Researcher only) and `GET /api/bookings?mine=true` (the caller's own bookings, newest first, capped at 100).
- New database function `create_booking`. It writes the booking, its negative Debit ledger row and the activity log event in one transaction. It takes a per-group lock before reading the balance, so two parallel bookings by one group cannot overspend. Two bookings for the same slot give one 201 and one 409.
- New tables: `certifications`, `lab_groups`, `credit_ledger`, `activity_log`. Row level security is on. Researchers can read only their own group's ledger and group and their own certifications. All writes go through the service role.
- Availability grid: pick a free slot or a range of contiguous free slots, see the live quote with the balance before and after, and book. A "Booking confirmed" message is announced to screen readers.
- New page "My bookings" with the equipment name, UTC start and end, credits and status. It stacks as cards on narrow screens.
- LAB-4's temporary "missing ledger table gives balance 0" fallback in the quote was removed, now that the ledger exists.

## How it works (diagram)
1. The researcher selects slots. The panel calls the quote endpoint and shows credits, balance now and balance after. Book is disabled when the balance would go below zero.
2. Book sends `POST /api/bookings` with an `Idempotency-Key`.
3. The server checks the role and validates the slot (30-minute steps, 30 minutes to 4 hours, same UTC day, 08:00 to 20:00 UTC, 1 hour to 14 days ahead).
4. `create_booking` locks the group, checks certification, equipment status and balance, then inserts the booking, the Debit row and the activity event together. A repeated key returns 200 with the original booking.

## Acceptance criteria and evidence
All 11 criteria for this story (Criterion 17 to 27) are verified. Full table: `docs/LAB-5/traceability-report.md`.

Screenshots for Criterion 27 (booking from the grid), taken by the browser tests:
- `21-ac-027-booking-from-the-grid-tc-027-ac-027-picking-10-00-11-.png`: picking 10:00 to 11:00 shows the live quote and Book enabled.
- `22-ac-027-booking-from-the-grid-tc-027-ac-027-book-is-disabled-.png`: Book is disabled when the balance would go negative.
- `23-ac-027-booking-from-the-grid-tc-027-ac-027-on-success-the-to.png`: the "Booking confirmed" message and the booking in My bookings.

Screenshots 01 to 20 come from earlier stories' browser specs that run in the same suite. They are regression evidence, not LAB-5 criteria.

## API / data changes
- `POST /api/bookings`: 201 created, 200 replay of the same key. Errors use the standard envelope: 400 `VALIDATION_ERROR`, 401, 403 `FORBIDDEN_ROLE`, 404 `NOT_FOUND` (unknown equipment), 409 `SLOT_CONFLICT` or `EQUIPMENT_UNAVAILABLE`, 422 `INVALID_SLOT`, `CERT_REQUIRED`, `OUTSIDE_BOOKING_WINDOW`, `INSUFFICIENT_CREDITS`, `IDEMPOTENCY_KEY_REUSED`.
- `GET /api/bookings?mine=true`: the caller's bookings with the equipment name added. Capped at 100 rows because the API contract defines no paging.
- Migration `20261221102029_us005_booking_ledger.sql`: additive and repeatable. Applied to the LAB-BENCH project after a dry run.

## Testing
- Unit: 134 of 134 passed.
- API: 93 of 93 passed, including a real parallel test (two requests at once give exactly one 201 and one 409, with one Debit).
- Browser: 23 of 23 passed.
- Lint, typecheck, format, build, structure check and secret scan passed.
- Code review approved. Security, accessibility, design, performance and HIPAA audits were clear, with no P0 or P1.

## Known gaps and waivers
No waivers. Open items, not fixed in this PR:
- `GET /api/bookings` has no derived phase (upcoming, in progress, completed) that the API contract lists. No criterion asks for it.
- The stacked mobile My bookings table may lose its table roles for screen readers. Explicit ARIA roles would fix it.
- Colours are hard-coded hex values because no design tokens exist yet.
- Minor: the status badge reads "Status: Confirmed"; mobile cell labels are read twice; the disabled Book button is half-opacity instead of grey; an index on bookings (user, start) is suggested; some small notes on test helpers and logging are in the PR.
- Deviation: the bookings list is capped at 100 because the contract defines no paging.
- Contract question: unknown equipment returns 404 `NOT_FOUND`, which the contract does not list for this endpoint.

## Links
- Pull request: https://github.com/Dhanasekar538/LabBench/pull/8
- Jira ticket: LAB-5
