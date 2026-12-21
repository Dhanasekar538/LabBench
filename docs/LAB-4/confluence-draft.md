# LAB-4: Get a price quote for a slot

## Summary
A researcher can ask what a time range on a piece of equipment costs in credits before booking, and sees their group's balance and the balance after the booking. The cost rule (BR-006) lives in one pure helper that booking creation can reuse. The story is API-only: there is no UI, no schema change and no new permission.

## What changed
- New endpoint `POST /api/bookings/quote`, open to the Researcher role only (checked on the server).
- `frontend/src/utils/quote-pricing.ts`: a pure helper with no IO and no clock. It checks the booking slot shape (30-minute boundary, 30 minutes to 4 hours, inside 08:00-20:00 UTC, one UTC day) and prices 30-minute slots. A slot is peak when it starts between 09:00 and 16:30 UTC on Monday to Friday (multiplier 1.5); every other slot is 1.0. The total is rounded up once, on the sum.
- `frontend/src/utils/quote-query.ts`: the request body schema (equipment id, start, end as ISO UTC strings).
- `frontend/src/utils/quote-service.ts`: reads the equipment's credits per slot, the caller's group and the group's ledger balance for the UTC month of the start.
- `frontend/src/types/quote-type.ts`: the request, breakdown line and response types.

## How it works (diagram)
```mermaid
sequenceDiagram
    autonumber
    actor R as Researcher
    participant API as POST /bookings/quote
    participant EQ as equipment table
    participant PR as profiles table
    participant CL as credit_ledger table
    R->>+API: quote request (equipmentId, start, end)
    API->>EQ: select credits_per_slot
    EQ-->>API: credits per slot
    API->>PR: select group_id
    PR-->>API: group id
    API->>CL: select amount for group and period
    CL-->>API: ledger amounts
    API-->>-R: credits, breakdown, balance, balanceAfter
```

## Acceptance criteria and evidence
Overall: ALL_VERIFIED (4 of 4 criteria verified). Source: `docs/LAB-4/traceability-report.md`. There are no screenshots: the story has no UI, so the browser tier does not apply.

| Requirement | Criterion | Proven by |
| --- | --- | --- |
| FR-004 | 13: E-102 (3 credits) Mon 2026-03-09 18:00-19:00 costs 6, two slots at 1.0 | unit and API tests, passed |
| FR-004 | 14: E-101 (6 credits) Wed 2026-03-04 10:00-12:00 costs 36, four slots at 1.5 | unit and API tests, passed |
| FR-004 | 15: E-201 (4) Thu 2026-03-05 08:00-10:00 costs 20; E-102 (3) Mon 2026-03-09 16:00-17:30 costs 12 | unit and API tests, passed |
| FR-004 | 16: E-101 Sat 2026-03-07 10:00-11:00 costs 12 (no weekend peak); E-102 Mon 2026-03-09 09:00-09:30 costs 5 (4.5 rounded up) | unit and API tests, passed |

## API / data changes
- `POST /api/bookings/quote` with `{equipmentId, start, end}` returns `{credits, breakdown:[{slotStart, rate, multiplier}], balance, balanceAfter}`.
- Errors: 400 `VALIDATION_ERROR` (with `details.fields`), 401, 403 `FORBIDDEN_ROLE`, 404 `NOT_FOUND`, 422 `INVALID_SLOT` (names the rule and field) and a generic 500 `INTERNAL_ERROR`. Every response carries `X-Request-Id` and `meta.requestId`.
- A 500 is logged on the server with the request id, the error code and the message. The response body stays generic.
- No table, migration, grant or RLS change. The quote writes nothing and no `activity_log` row (reads are not logged). The response never contains another researcher's id or name.

## Testing
- Unit tier: 112 of 112 passed (pricing and slot-shape boundaries, the quote service with a stubbed client, and the route's error handling).
- API tier: 74 of 74 passed (the whole API suite, including the new quote tests).
- End-to-end tier: not applicable (API-only story).
- Checks (lint, typecheck, format, build, structure, secret scan): all passed.
- Code review: approved (both axes, and again on the opened pull request). Security audit: clear. HIPAA audit: clear (it ran only because the scan matched the word "phi" in the plan's own "no PHI" statement).

## Known gaps and waivers
- **Placeholder balance.** The balance is read from `credit_ledger`, which no migration creates yet. Only an undefined-table error gives a balance of 0, so `balanceAfter` is negative (`-credits`) until the table exists. Any other database error is a 500. The API test that expects balance 0 and `balanceAfter` -6 is marked as a placeholder and should be removed when the ledger story lands.
- Open review notes (P2, not blocking): the 401, 403 and 404 API tests check the status and error code but not the exact message text, and the non-JSON body test checks that `details.fields` is an array rather than its content.
- The extra boundary, service and route tests reuse test case ids 13 to 16, because the matrix has no other ids.
- The endpoint has no rate limiting, like every other route in the project (noted by the security audit as project-wide).
- Waivers: none.

## Links
- Pull request: https://github.com/Dhanasekar538/LabBench/pull/6
- Jira ticket: https://bitcot-team-fxa09g1l.atlassian.net/browse/LAB-4
