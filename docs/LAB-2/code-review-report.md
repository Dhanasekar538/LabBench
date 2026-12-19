# Code Review Report: LAB-2

**Date:** 2026-12-19  
**Reviewers:** code-reviewer (quality axis + spec axis, read-only)  
**Verdict:** APPROVED  |  **Rounds:** 3  |  **Files reviewed:** 14

## Summary

| Severity | Count | Status |
| -------- | ----- | ------ |
| 🔴 Blocking (P0/P1) | 0 | None |
| 🟡 Should fix (P2) | 1 | All fixed |
| 🟢 Suggestions (P3) | 3 | Noted |

## Findings

### 🔴 MUST FIX
- none

### 🟡 SHOULD FIX
- **0ad45c72 [P2]** `frontend/tests/unit/equipment-list.test.ts:54` - Status-badge assertions cannot fail. EquipmentList always renders a Status filter select with an option for every status, so the words 'Out of Service' and 'Available' are in the markup even if the item's status badge is missing (same issue at lines 35 and 71). CLAUDE.md asks tests to 'Assert exact text and saved data'. (fixed)
  - Evidence: `expect(html).toContain("Out of Service");`
  - Fix: Assert on the badge element itself, for example match a regex for the badge class or the role, together with the exact text, scoped to the list item, so that the select options cannot satisfy it.

### 🟢 SUGGESTION
- **74b1cce5 [P3]** `frontend/src/app/(private)/equipment/page.tsx:34` - The page calls listEquipment with no error handling. listEquipment throws on a database error, so a failed read shows the generic Next.js error page instead of a message the user can act on. The API route catches the same error and returns INTERNAL_ERROR, so the two callers behave differently.
  - Evidence: `const equipment = await listEquipment(filters);`
  - Fix: Add frontend/src/app/(private)/equipment/error.tsx with a short role="alert" message and a retry button. Or wrap the call in try/catch and show an inline error state.
- **2715e8fa [P3]** `frontend/src/app/(private)/equipment/page.tsx:30` - An invalid query (e.g. ?status=Broken) is silently replaced by 'no filters'. The page then shows all equipment while the API returns 400 for the same query, so the two behave differently with no feedback to the user. (fixed)
  - Evidence: `const filters = parsed.success ? parsed.data : {};`
  - Fix: Drop only the invalid field (parse each field on its own), or redirect to /equipment without the bad parameter, so the URL matches what is shown.
- **2715e8fa [P3]** `frontend/src/app/(private)/equipment/page.tsx:22` - Invalid query parameters are dropped without any message. When parsing fails, every filter is discarded and the unfiltered list is shown, while the URL still carries the bad values. The user gets no sign that the filter was ignored. (fixed)
  - Evidence: `const filters = parsed.success ? parsed.data : {};`
  - Fix: Keep the valid fields (parse each one separately), or show a short notice that the filter values were invalid and were ignored.
