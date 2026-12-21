# Plan: LAB-4 Get a price quote for a slot

## Goal

A researcher can ask what a time range on a piece of equipment costs in credits before booking, and sees their group's balance and the balance after. The cost rule (BR-006) lives in one pure helper that US-005 booking creation reuses.

## Scope

In: `POST /bookings/quote` (`{equipmentId, start, end}` returns `{credits, breakdown:[{slotStart, rate, multiplier}], balance, balanceAfter}`), pure pricing helper with BR-001 shape validation, balance read, unit tests (AC-013..016) and one API test file. Out: UI, conflict or availability check, booking-window check, activity_log write (read-only quote, reads are not logged), Lab Manager quoting on behalf of a researcher, caching, schema changes.

## Facts (recorded to state.json)

has_ui: false (API only, no screen in the story) · has_schema: false (reads `equipment`, `profiles`, `credit_ledger`; no migration) · has_phi: false (synthetic data, not a PHI project) · has_figma: false (no link) · tiers_not_applicable: e2e (no UI, nothing to drive in a browser)

## Approach

Follows Option A of brainstorm.md (pure pricing module plus thin route).

1. Create `frontend/src/types/quote-type.ts` with the quote request, breakdown line and quote response types.
2. Create `frontend/src/utils/quote-pricing.ts`: pure functions, no IO and no clock. Validate BR-001 shape (30-minute boundary, 30 min to 4 h in whole 30-minute steps, inside 08:00-20:00 UTC operating hours, same UTC day) and return the rule name and field on failure; enumerate 30-minute slots; slot is peak when its start is 09:00 to 16:30 UTC on Monday to Friday; multiplier 1.5 for peak else 1.0; sum rate x multiplier and round up once (Math.ceil) on the sum.
3. Create `frontend/src/utils/quote-query.ts`: zod schema for the body (equipmentId string, start and end ISO UTC strings) giving VALIDATION_ERROR field names.
4. Create `frontend/src/utils/quote-service.ts`: load `equipment.credits_per_slot` for the id (null gives 404), read the researcher's `profiles.group_id`, read `credit_ledger.amount` for that group and period `YYYY-MM` of the start (UTC), sum it as balance (no group or no rows gives 0), return the quote with `balanceAfter = balance - credits` (may be negative). Select only needed columns, via `frontend/src/utils/supabase/service.ts`.
5. Create `frontend/src/app/api/bookings/quote/route.ts` (`POST`): `requireRole(["Researcher"])` on the server (other roles get 403 FORBIDDEN_ROLE), zod parse (400 VALIDATION_ERROR with `details.fields`), BR-001 shape check (422 INVALID_SLOT naming the rule and field), service call (404 NOT_FOUND for unknown equipment), `successResponse` and `errorResponse` from `frontend/src/utils/api-envelope.ts` so every response has `X-Request-Id` and `meta.requestId`. No `getNow` use is needed: pricing depends only on the request times. No other researcher's id or name is returned.
6. Create tests (titles carry `[TC-nnn][AC-nnn]`): `frontend/tests/unit/quote-pricing.test.ts` (AC-013..016 plus boundaries: exactly 09:00 peak start, 16:30 last peak slot, 17:00 first off-peak, 08:30 off-peak, weekend, round-up 4.5 to 5, 30 min minimum and 4 h maximum, 4 h 30 min rejected, off-boundary and cross-day rejected) and `frontend/tests/api/quote.api.test.ts` (response shape, Researcher 200 with balance and balanceAfter, Lab Manager 403, 404, 422, 400). API tests that need data create their own ids in the `US004` block (for example `U-US004-01`, `L-US004-01`); they assert on their own rows only.

## Data / API changes

No tables or migrations. New endpoint `POST /bookings/quote` per `api_contract.yaml`: 200 envelope with `{credits, breakdown, balance, balanceAfter}`; 400 VALIDATION_ERROR; 401; 403 FORBIDDEN_ROLE; 404 NOT_FOUND; 422 INVALID_SLOT. Balance is derived from `credit_ledger` (sum of signed `amount` for group and period); no balance column is written. No new grants or RLS (reads use the existing service client), so no THARUN sign-off item.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-013 | E-102 (3) Mon 2026-03-09 18:00-19:00: two off-peak slots at 1.0 give 6 | unit `quote-pricing.test.ts` [TC-013][AC-013]; api shape check |
| AC-014 | E-101 (6) Wed 2026-03-04 10:00-12:00: four peak slots at 1.5 give 36 | unit [TC-014][AC-014] |
| AC-015 | Peak is slot start 09:00-16:30 weekdays: E-201 (4) Thu 08:00-10:00 gives 4+4+6+6=20; E-102 Mon 16:00-17:30 gives 4.5+4.5+3=12 | unit [TC-015][AC-015] with 16:30 boundary |
| AC-016 | No weekend peak (E-101 Sat 10:00-11:00 gives 12); sum rounded up once (E-102 Mon 09:00-09:30 gives 4.5 -> 5) | unit [TC-016][AC-016] |

## Risks and open questions

- Assumptions carried from brainstorm: pricing is a pure function with no clock or DB; rounding is once on the sum (BR-006); credit period is the UTC month of start; balance comes from `credit_ledger`; the quote writes no activity_log row; no other user's id or name is exposed.
- Answers accepted: only BR-001 shape rules are checked (no booking-window check); Out-of-Service equipment is quotable; only Researchers get balance (others 403); negative `balanceAfter` is not an error; no allocation means balance 0.
- Researcher without `group_id` is treated as balance 0 (not specified in the package; recorded as an assumption).
- API tests need a signed-in Researcher session; they follow the pattern of `frontend/tests/api/availability.api.test.ts`.
