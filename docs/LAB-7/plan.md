# Plan: LAB-7 See group credit balance and ledger

## Goal

A lab manager (and auditor) can open /credits, pick a group and a period, and see the group's allocated, used and balance credits plus every ledger movement, newest first with a running balance, so spending can be explained. A researcher sees only their own group. The same data is served by GET /groups/{groupId}/credits.

## Scope

In: read-only route `GET /api/groups/[groupId]/credits`, a credits service and query validation, the /credits page with group picker (manager/auditor), period selector, balance card and ledger table, API and e2e tests.
Out: pagination, CSV export, caching, a groups endpoint, any write or activity_log entry (reads are not logged), any migration, Lab Manager booking on behalf of a researcher.

## Facts (recorded to state.json)

- has_ui: true (new /credits page with balance card, ledger table, selectors)
- has_schema: false (reads existing credit_ledger and lab_groups; no migration, no new grants)
- has_phi: false (synthetic data only, not a PHI project)
- has_figma: false (no Figma link)
- tiers_not_applicable: unit is applicable (pure totals and running-balance logic); none skipped.

## Approach

Follows Option A of brainstorm.md (server-side aggregation in a service, route plus server-rendered page). Paths follow `frontend/src`.

1. Types: create `frontend/src/types/credits-type.ts` (CreditsResponse: groupId, period, allocated, used, balance, entries[] with ledgerId, type, amount, bookingId, createdAt, balanceAfter).
2. Query validation: create `frontend/src/utils/credits-query.ts` (zod: groupId string, period `YYYY-MM` valid month; omitted period resolves to the current UTC month from the injectable clock; invalid gives 400 VALIDATION_ERROR).
3. Service: create `frontend/src/utils/credits-service.ts` using the service client (`frontend/src/utils/supabase/service.ts`). It checks the group exists in lab_groups, reads the credit_ledger rows for group and period (select only ledger_id, type, amount, booking_id, created_at), computes allocated (Allocation rows), used (sum of Debit amounts only), balance (allocation minus debits plus refunds, equal to the sum of signed amounts), and a running balance after each entry computed oldest first then returned newest first. Pure functions are exported separately for unit tests. Entries carry bookingId and createdAt only, never a user id or name.
4. Route handler: create `frontend/src/app/api/groups/[groupId]/credits/route.ts`. Calls `requireRole(["Researcher","Lab Manager","Auditor"])`; the role check and the group check happen on the server. A Researcher whose profile group_id differs from groupId gets 403 FORBIDDEN_GROUP (read from profiles.group_id with the service client); Lab Manager and Auditor may read any group. An unknown group gives 404 for manager/auditor. Uses `newRequestId`, `successResponse`, `errorResponse` from `frontend/src/utils/api-envelope.ts` so X-Request-Id and meta.requestId are always present. The route holds no business logic; the clock comes from `getNow` in `frontend/src/utils/clock.ts`. Writes no activity_log (read-only).
5. Page: create `frontend/src/app/(private)/credits/page.tsx` (server component; calls requireRole equivalent via the service, reads lab_groups server-side for the picker, fixes a researcher to their own group, default period is the current UTC month) and `frontend/src/components/credits/index.tsx` (client component: group picker for manager/auditor, period selector, balance card "balance of allocated", ledger table with type shown as text, signed amount, booking reference, running balance, times labelled UTC; accessible names on selectors and table; changing the period or group reloads data from the route). Loading, empty and error states included.
6. Navigation: modify `frontend/src/utils/routes.ts` (add CREDITS: "/credits" to AUTHENTICATED_PATH) and `frontend/src/components/hoc/header.tsx` (add a Credits link).
7. Tests (tags `[TC-035][AC-035]` etc.): unit `frontend/tests/unit/credits-service.test.ts`; API `frontend/tests/api/credits.api.test.ts`; e2e `frontend/playwright_tests/e2e/credits.spec.ts`. Fixed clock 2026-03-02T08:00:00Z. Tests that change data create their own rows: group G-US007-01 (allocation 400, debits 36, 18, 6 with bookings BK-US007-01..03 and a refund row to prove the signed running balance), researcher U-US007-01 where a login is needed, ledger ids L-US007-nn; they delete only their own rows in teardown. Shared seed rows are read only (U-01, manager, auditor logins; G-CHEM 2026-03 for AC-038).

## Data / API changes

- Endpoint: GET /api/groups/{groupId}/credits?period=YYYY-MM (contract path /groups/{groupId}/credits). 200 returns allocated, used, balance, entries newest first; 400 VALIDATION_ERROR for a bad period; 401; 403 FORBIDDEN_GROUP; 404 for an unknown group (manager/auditor).
- Tables: credit_ledger and lab_groups read only (profiles read for the researcher's group). No migration, no grants, no RLS changes.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-035 | credits-service totals: allocated from Allocation rows, used = sum of Debits, balance = signed sum; G-BIO 400 / 60 / 340 | api (own group G-US007-01 with 400, 36, 18, 6) + unit (totals) |
| AC-036 | entries sorted newest first, type, signed amount, bookingId, running balance after each; last balanceAfter equals balance (allocation minus debits plus refunds) | api (own group incl. a Refund row) + unit (running balance, ordering) |
| AC-037 | route checks role and group on the server: U-01 on G-CHEM gets 403 FORBIDDEN_GROUP; manager and auditor get 200 | api (seed U-01, manager, auditor logins, read only) |
| AC-038 | /credits page, group picker and period selector, balance card "150 of 250" and five March G-CHEM rows (one Allocation, four Debits) | e2e (manager, seed G-CHEM 2026-03, period change reloads) |

## Risks and open questions

Assumptions carried from the brainstorm (defaults taken, none open for the user):
- Used = Debits only; balance = allocated - debits + refunds.
- Omitted period = current UTC month from the injectable clock; invalid period is 400 VALIDATION_ERROR.
- /credits reads lab_groups server-side; no groups endpoint.
- Researcher fixed to own group; manager/auditor get a picker; unknown group is 404 for them and FORBIDDEN_GROUP for a researcher.
- Entries expose bookingId and createdAt only (governance rule 3).
- No migration needed (LAB-5 migration already grants service_role select on both tables). If implementation finds one is needed, stop and ask the user.
- Read-only, so no activity_log write.

Risks:
- Other stories' tests (LAB-5/LAB-6) may add rows to seed group G-BIO 2026-03, so AC-035/036 assert on own group G-US007-01; AC-038 reads seed G-CHEM, which no data-changing test should touch.
- LAB-6 (cancel) adds Refund rows to the same ledger; the signed-sum balance rule already covers them.
- All ledger rows for a period are fetched per request; fine at this scale, no pagination.
