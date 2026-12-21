# Brainstorm: LAB-7 See group credit balance and ledger

## Understanding

### Stated

Story US-007 (FR-007): as a lab manager I want to see a group's monthly balance and every credit movement so that I can explain spending.

- AC-035 [API]: GET /groups/G-BIO/credits?period=2026-03 returns allocated 400, used 60, balance 340 (debits 36, 18, 6).
- AC-036 [API]: ledger entries are newest first, each with type, signed amount, booking reference and a running balance after each; balance always equals allocation minus debits plus refunds.
- AC-037 [API]: U-01 (in G-BIO) requesting G-CHEM credits gets 403 FORBIDDEN_GROUP; manager and auditor get 200.
- AC-038 [E2E]: manager opens /credits, picks G-CHEM and period 2026-03; a balance card shows 150 of 250 and a ledger table lists the five March G-CHEM rows; a period selector reloads the data.

Answers (defaults taken): Q1 used = sum of Debits only; Q2 omitted period = current UTC month; Q3 page reads lab_groups server-side; Q4 researcher fixed to own group, manager/auditor get a picker; Q5 entries carry bookingId and createdAt only.

### Assumptions

- Used = sum of Debit amounts only; balance = allocated - debits + refunds (source: default answer to Q1).
- Omitted period defaults to the current UTC month from the injectable clock; an invalid period returns 400 VALIDATION_ERROR (source: default answer to Q2).
- The /credits page reads lab_groups server-side; no new groups endpoint (source: default answer to Q3).
- Researcher is fixed to own group with no picker; manager and auditor see a picker. Unknown group is 404 for manager/auditor and 403 FORBIDDEN_GROUP for a researcher (source: default answer to Q4).
- Entries expose bookingId and createdAt only, no user id or name, per governance rule 3 (source: default answer to Q5).
- Allocated comes from the group's Allocation ledger row for the period (seed rows L-01, L-02); the five G-CHEM March rows are one Allocation plus four Debits (source: seed data).
- No migration is needed: lab_groups and credit_ledger exist (LAB-5 migration 20261221102029) and service_role already has select grants on both (source: code).
- Read-only endpoint, so no activity_log write (source: CLAUDE.md audit-log decision).
- Test data created by tests uses G-US007-nn, BK-US007-nn, U-US007-nn and is deleted by the tests; shared seed rows are never edited (source: user instruction).

## Scope

bounded: one new read-only route and one page over tables and auth helpers that already exist; no schema change and no changed interfaces.

## Options

### Option A: Server-side aggregation in a service, route plus server-rendered page

- Approach: new GET /api/groups/[groupId]/credits route using require-role, the clock and api-envelope helpers; a credits-service fetches the group's ledger rows for the period with service_role, computes allocated, used, balance and running balances in TypeScript, orders newest first. The /credits page calls the same service for lab_groups and data, with a client period/group selector.
- Trade-offs: matches the LAB-3/4/5 pattern (utils service plus route); easy to unit test; computation is simple for small ledgers. Fetches all period rows per request (fine at this scale).
- YAGNI cuts: no pagination, no CSV export, no caching, no groups endpoint.

### Option B: SQL view or RPC computing balances

- Approach: new migration adding a view or function with window-function running balance; route just calls it.
- Trade-offs: pushes work to the DB and scales better, but needs a migration and grants (sign-off), and splits the rounding/sign logic away from the TypeScript tests.
- YAGNI cuts: same as A.

### Option C: Page-only data access through RLS with the user's client

- Approach: page queries credit_ledger directly with the authenticated client; no API route.
- Trade-offs: no route to test for AC-035..037, RLS only covers own group so manager/auditor cannot read other groups; fails the API criteria.
- YAGNI cuts: no route.

## Recommendation

Chosen: Option A
It meets every criterion with no migration and follows the existing service/route pattern.
- Option B lost: needs a migration and sign-off for no benefit at this data size.
- Option C lost: cannot satisfy the API acceptance criteria and cross-group manager access.

## Design

Bounded: add src/utils/credits-service.ts (period parsing, ledger fetch, totals, running balance), src/utils/credits-query.ts (zod for groupId and period), the route src/app/api/groups/[groupId]/credits/route.ts, and the page src/app/(private)/credits. Errors use the shared envelope with X-Request-Id; the period selector and ledger table need accessible names and the amount type is shown as text, not color alone. Times are shown as UTC. Tests: API tier proves AC-035, AC-036, AC-037 (own-created rows plus seed reads); e2e proves AC-038 against seed G-CHEM 2026-03.
