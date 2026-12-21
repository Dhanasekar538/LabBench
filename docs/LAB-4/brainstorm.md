# Brainstorm: LAB-4 Get a price quote for a slot

## Understanding

### Stated

Story US-004: as a researcher I want to see the credit cost of a time range before booking so that I can stay within my group budget. Contract: `POST /bookings/quote` with `{equipmentId, start, end}` returns `{credits, breakdown:[{slotStart, rate, multiplier}], balance, balanceAfter}`; no conflict check; 422 INVALID_SLOT.

- AC-013: E-102 (3 credits per 30 min), Mon 2026-03-09 18:00-19:00 gives credits 6, two slots at multiplier 1.0.
- AC-014: E-101 (6 credits), Wed 2026-03-04 10:00-12:00 gives 36, four slots at 1.5.
- AC-015: peak is slot start 09:00 to 16:30 on weekdays; E-201 (4) Thu 08:00-10:00 gives 20 (4+4+6+6); E-102 Mon 16:00-17:30 gives 12 (4.5+4.5+3).
- AC-016: weekends have no peak; E-101 Sat 10:00-11:00 gives 12; E-102 Mon 09:00-09:30 gives 5 (4.5 rounded up once per quote, BR-006).

Answers (defaults accepted): 1A only BR-001 shape rules are checked, no booking-window check; 2A Out-of-Service equipment is quotable and priced normally; 3A researchers get balance and balanceAfter from their own group for the booking-start month, no allocation means 0, balanceAfter may be negative without error, all other roles get 403 FORBIDDEN_ROLE; 4A malformed or missing fields give 400 VALIDATION_ERROR with details.fields, BR-001 shape violations give 422 INVALID_SLOT naming the rule and field, unknown equipment gives 404 NOT_FOUND.

### Assumptions

- Pricing is a pure function (equipment rate, start, end) with no clock and no database (source: README says US-004 is pure logic, unit tier plus one API test; CLAUDE.md rule 6).
- Rounding up happens once on the sum, not per slot (source: BR-006).
- Credit period is the UTC calendar month of the start (source: requirements fixed conventions).
- Balance is derived from the group's credit allocation and ledger for that period, read-only (source: CLAUDE.md, balances derived from credit_ledger; exact table to confirm in planning from data_model.md).
- The endpoint is a read-only quote, so it writes no activity_log row (source: decision "reads are not logged"; the POST is not a mutation).
- Response never exposes other users' ids or names (source: CLAUDE.md rule 3).

## Scope

bounded: one new endpoint plus a pure pricing helper that follow the existing availability route, envelope, requireRole and clock patterns; no existing interface changes and no schema change.

## Options

### Option A: pure pricing module plus thin route

- Approach: `utils/quote-pricing.ts` (slot enumeration, peak test, rate, multiplier, ceil, BR-001 shape validation) with no IO; `utils/quote-service.ts` loads the equipment rate and group balance; route `app/api/bookings/quote/route.ts` validates with zod, guards role, returns the envelope.
- Trade-offs: unit tier proves AC-013..016 directly with boundaries; small units; one extra file versus inlining.
- YAGNI cuts: no UI, no caching, no booking-window or availability checks.

### Option B: pricing inside the route handler

- Approach: all logic in route.ts.
- Trade-offs: fewer files but pricing is only testable through HTTP and is not reusable by US-005 booking creation, which must use the same cost rule.
- YAGNI cuts: same as A.

### Option C: database function for pricing

- Approach: a Postgres function computes the quote.
- Trade-offs: needs a migration and DB-side tests, and the README expects unit-tier logic; harder to test with the fixed clock-free unit approach.
- YAGNI cuts: none beyond A.

## Recommendation

Chosen: Option A
It makes the pricing reusable by US-005 and testable at the unit tier as the README expects. Option B lost because the cost rule would be locked in a handler. Option C lost because it adds a migration for pure arithmetic.

## Design

Pure pricing helper takes (creditsPerSlot, start, end) and returns credits and breakdown; the service adds the balance; the route maps errors to the envelope (400 VALIDATION_ERROR, 403 FORBIDDEN_ROLE, 404 NOT_FOUND, 422 INVALID_SLOT). Tests: unit tier proves AC-013 to AC-016 including the 16:30 last peak slot, 09:00 start, weekend and round-up boundaries; one API test covers the response shape, role 403, 404 and 422. No UI.
