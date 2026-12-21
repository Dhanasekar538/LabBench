# Code Review Report: LAB-4

**Date:** 2026-12-21  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 1  |  **Files reviewed:** 9

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 2 | 2 open |
| 🟢 Suggestions (P3) | 1 | Noted |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- **6981669b [P2]** `frontend/tests/api/quote.api.test.ts:476` - The 403, 401 and 404 API tests check only status and error.code. They never check the exact error.message, but CLAUDE.md Tests says to assert exact text. A change to the envelope message would go unnoticed at the API tier.
  - Evidence: `expect(res.status).toBe(403);
      expect(body.error.code).toBe("FORBIDDEN_ROLE");`
  - Fix: Add expect(body.error.message).toBe(<exact text>) to the 403, 401 and 404 tests (404: "Equipment not found"; 403/401: the exact strings requireRole returns), and to the 422 cases ("The requested slot is not valid").
- **8125a7d5 [P2]** `frontend/tests/api/quote.api.test.ts:599` - The non-JSON body test only checks that details.fields is an array. It would pass with an empty or wrong list. The route always sends a known value here ("body" when json is undefined), so the test should assert it exactly.
  - Evidence: `expect(Array.isArray(body.error.details.fields)).toBe(true);`
  - Fix: Assert expect(body.error.details.fields).toEqual(["body"]) (or the exact list zod produces for undefined input) and expect(body.error.message).toBe("The request body is not valid").

### 🟢 SUGGESTION
- **209c6bca [P3]** `frontend/src/app/api/bookings/quote/route.ts:60` - Logging the raw DB error.message on the server is acceptable here. This path runs only SELECT reads on equipment, profiles and credit_ledger, so Postgres/PostgREST messages carry table and relation names, not row values, and details/hint (where row data such as 'Key (x)=(...)' appears) are not logged. Code that copies this pattern into a write handler could log row data through the message, though. That risk is not marked in the code.
  - Evidence: `message: detail?.message,`
  - Fix: Optional: add a comment that only code and message are logged on purpose, never details/hint/the whole error object, or cap the message length. No change needed for this read-only route.
