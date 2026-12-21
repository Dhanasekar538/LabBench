## LAB-4: Get a price quote for a slot

### What does this PR do?
Researchers could not see what a booking would cost before making it. This adds POST /api/bookings/quote, which returns the credit cost of a time range with a per-slot breakdown, the group's balance and the balance after the booking. A pure pricing helper prices 30-minute slots (peak 09:00-16:30 UTC on weekdays at 1.5, off-peak 1.0, rounded up once on the total) and checks the booking slot shape (30-minute boundary, 30 min to 4 h, 08:00-20:00 UTC, one day). It works because pricing needs no clock or database, and the route only adds a Researcher-only role check, validation and a balance read. Errors are 400 VALIDATION_ERROR, 403 FORBIDDEN_ROLE, 404 NOT_FOUND, 422 INVALID_SLOT and a generic 500 that is logged on the server with the request id.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-013 [Unit] Given E-102 costs 3 credits per 30 min, when a quote is requested for Mon 2026-03-09 18:00-19:00, then credits = 6 and the breakdown lists two slots at multiplier 1.0.
- ✅ PASS: AC-014 [Unit] Given E-101 costs 6 credits per 30 min, when a quote is requested for Wed 2026-03-04 10:00-12:00, then credits = 36 (four slots at multiplier 1.5).
- ✅ PASS: AC-015 [Unit] Given slots starting 09:00 to 16:30 on weekdays are peak, when quotes are requested for E-201 (4 credits) Thu 2026-03-05 08:00-10:00 and E-102 Mon 2026-03-09 16:00-17:30, then the first is 20 (4+4+6+6) and the second is 12 (4.5+4.5+3).
- ✅ PASS: AC-016 [Unit] Given weekends have no peak multiplier and totals are rounded up to whole credits, when a quote is requested for E-101 Sat 2026-03-07 10:00-11:00 and for E-102 Mon 2026-03-09 09:00-09:30, then the first is 12 and the second is 5 (4.5 rounded up).

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 112/112 passed |
| API_TESTS_PASSED | ✅ PASS | 74/74 passed |
| E2E_PASSED | ➖ N/A | API-only story with no UI to drive in a browser |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Known gaps
- **Placeholder balance (until US-007).** The balance is read from `credit_ledger`, which no migration creates yet. Only an undefined-table error (SQLSTATE 42P01, PostgREST PGRST205 or "Could not find the table ... in the schema cache") gives a balance of 0, so `balanceAfter` is negative (`-credits`) until US-007 adds the table. Any other database error returns a generic 500 and is logged on the server with the request id. This ticket has no migration, grant or RLS change. The API test that expects balance 0 and `balanceAfter` -6 is marked as a placeholder and should be removed when US-007 lands.
- **Open review notes (P2, not blocking).** The 401, 403 and 404 API tests assert the status and error code but not the exact error message text, and the non-JSON body test asserts that `details.fields` is an array rather than its exact content.
- **Test case ids.** The traceability matrix only has TC-013 to TC-016, so the extra boundary, service and route tests reuse those ids. The traceability report lists this as a notice.
- **Rate limiting.** The endpoint has none, like every other route in the project. The security audit noted it as project-wide.

### Decisions
- Approach: Option A (see `docs/LAB-4/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-004: getQuote takes userId from requireRole AuthedUser and looks up profiles by user_id - matches availability-service pattern - low cost if wrong
- T-004: T-005 must catch QuoteNotFoundError for 404 and treat all other errors as 500 - plan says unexpected DB error is 500 - none
- T-005: Route uses its own newRequestId like availability route; 401/403 from requireRole keep their own id - existing pattern, file outside T-005 - low cost

Evidence: `docs/LAB-4/evidence/`  ·  Traceability: `docs/LAB-4/traceability-report.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
