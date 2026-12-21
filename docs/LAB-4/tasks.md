# Tasks: LAB-4

- [ ] T-001 Add quote types
  - Files: frontend/src/types/quote-type.ts
  - Covers: AC-013, AC-014, AC-015, AC-016
  - Acceptance: exports QuoteRequest, QuoteBreakdownLine ({slotStart, rate, multiplier}) and QuoteResponse ({credits, breakdown, balance, balanceAfter}); typecheck passes
  - Produces: QuoteRequest, QuoteBreakdownLine, QuoteResponse
- [ ] T-002 (depends: T-001) Pure pricing helper with BR-001 shape validation
  - Files: frontend/src/utils/quote-pricing.ts
  - Covers: AC-013, AC-014, AC-015, AC-016
  - Acceptance: no IO, no clock; E-102 (3) Mon 18:00-19:00 gives 6; E-101 (6) Wed 10:00-12:00 gives 36; peak is slot start 09:00-16:30 UTC Mon-Fri (16:30 peak, 17:00 off-peak, no weekend peak); sum of rate x multiplier rounded up once (4.5 gives 5); shape check rejects off-30-minute boundary, under 30 min, over 4 h, outside 08:00-20:00 UTC, cross-day, returning rule name and field
  - Consumes: QuoteBreakdownLine
  - Produces: validateSlotShape, priceSlots
- [ ] T-003 [P] (depends: T-001) Quote request zod schema
  - Files: frontend/src/utils/quote-query.ts
  - Covers: AC-013
  - Acceptance: schema accepts equipmentId string plus start and end ISO UTC strings; invalid input yields field names usable as VALIDATION_ERROR details.fields
  - Consumes: QuoteRequest
  - Produces: quoteBodySchema
- [ ] T-004 (depends: T-001, T-002) Quote service with balance read
  - Files: frontend/src/utils/quote-service.ts
  - Covers: AC-013, AC-014, AC-015, AC-016
  - Acceptance: loads equipment.credits_per_slot via the service client (unknown id gives not-found), reads profiles.group_id (none gives balance 0), sums credit_ledger.amount for group and UTC YYYY-MM of start; ONLY undefined-table (SQLSTATE 42P01, PostgREST PGRST205 or "Could not find the table ... in the schema cache") gives balance 0, any other DB error is thrown and becomes a 500 envelope, never a silent 0; balanceAfter = balance - credits (negative when table missing); selects only needed columns; no balance column written
  - Consumes: priceSlots, QuoteResponse
  - Produces: getQuote
- [ ] T-005 (depends: T-002, T-003, T-004) POST /api/bookings/quote route
  - Files: frontend/src/app/api/bookings/quote/route.ts
  - Covers: AC-013, AC-014, AC-015, AC-016
  - Acceptance: requireRole(["Researcher"]) (others 403 FORBIDDEN_ROLE), invalid body 400 VALIDATION_ERROR with details.fields, bad slot shape 422 INVALID_SLOT naming rule and field, unknown equipment 404 NOT_FOUND, unexpected DB error 500 in the standard envelope, 200 returns {credits, breakdown, balance, balanceAfter}; every response has X-Request-Id and meta.requestId; no activity_log write, no other user id or name returned
  - Consumes: quoteBodySchema, validateSlotShape, getQuote
  - Produces: POST /api/bookings/quote

<!-- Test requirements for the test-writer (test files are not listed in Files). Titles carry [TC-nnn][AC-nnn]; use fixed clock 2026-03-02T08:00:00Z; own ids in the US004 block (U-US004-01, L-US004-01):
  - frontend/tests/unit/quote-pricing.test.ts: AC-013..016 plus 09:00 first peak, 16:30 last peak, 17:00 off-peak, 08:30 off-peak, weekend, 4.5 -> 5, 30 min min, 4 h max, 4 h 30 min rejected, off-boundary and cross-day rejected.
  - frontend/tests/api/quote.api.test.ts (pattern of availability.api.test.ts): shape, Researcher 200 with balance and balanceAfter, Lab Manager 403, 404, 422, 400.
  - Missing credit_ledger table gives balance 0 and balanceAfter = -credits (API test or unit test of quote-service with stubbed client).
  - A real database error (permission or connection) is not swallowed and returns 500.
  - PR description must list the known gap: balance is a placeholder until US-007 creates credit_ledger. No migration; has_schema stays false. -->
