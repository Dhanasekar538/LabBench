Pull request opened: [PR 8, feat(bookings): book equipment for a time range](https://github.com/Dhanasekar538/LabBench/pull/8)

What it does: a researcher can book equipment from the availability grid. The booking, its Debit ledger row and the activity log event are written in one transaction under a per-group lock. The quote and the charge use the same pricing function. Adds the booking API, a booking panel with a live quote, and a My bookings page.

Checks on the final code: lint, typecheck, format and build pass. Unit 134 of 134, API 93 of 93, browser 23 of 23 (including the parallel booking test). Code review approved. Security, accessibility, design, performance and HIPAA audits are clear, with no P0 or P1.

Open items, not fixed in this PR:
- GET /api/bookings has no derived phase (upcoming, in progress, completed) that the API contract lists. No criterion asks for it.
- The stacked mobile My bookings table may lose its table roles for screen readers. Explicit ARIA roles would fix it.
- Colours are hard-coded hex values because no design tokens exist yet.
- Minor notes: suggested index on bookings (user_id, start_at desc); a few small P3 items are listed in the PR.
- Deviation: GET /api/bookings is capped at 100 rows because the contract defines no paging.
- Contract question: unknown equipment returns 404 NOT_FOUND, which the contract does not list for POST /bookings.

The database migration was applied to the LAB-BENCH project with the grants and security rules the sign-off owner approved at plan approval. The PR is waiting for a person to review and merge.
