# Plan: LAB-11 Review utilization and activity

## Goal

A lab manager (or auditor) can see how much each instrument or group was used over a date range, download it as CSV, and read a newest-first feed of the changes made in the lab.

## Scope

In: `GET /api/reports/utilization` (JSON and CSV), `GET /api/activity` (cursor paging), a `/reports` page, a read-only `/activity` page, header links (FR-011, FR-012, NFR-007).

Out: database migration, new grant or RLS change, chart library, caching, filters or search on the feed, grouping by group on the `/reports` screen (API parameter only), any change to earlier `activity_log` writes.

## Facts (recorded to state.json)

has_ui: true (two new pages and header links) · has_schema: false (no migration; existing tables are read only) · has_phi: false (synthetic lab data, no health data) · has_figma: false (no design file bound) · tiers_not_applicable: none

## Approach

Follows Option A of brainstorm.md: aggregate in a TypeScript service, no migration. It follows the existing credits pattern (route, query parser, service). No new package.

1. Add the response types `frontend/src/types/report-type.ts` and `frontend/src/types/activity-type.ts`.
2. Parse and validate the report query in `frontend/src/utils/report-query.ts` (zod): `from`, `to`, `groupBy`, `format`; reject a from after to, a range over 92 days and malformed values with 400 VALIDATION_ERROR and `details.fields`.
3. Compute utilization rows in `frontend/src/utils/report-rules.ts` (pure): only Confirmed bookings, zero rows for every equipment or group, percent = minutes / (days x 720) x 100 to 1 decimal.
4. Write the CSV text in `frontend/src/utils/report-csv.ts` (pure): header row, quoting, apostrophe prefix for cells starting with `=`, `+`, `-` or `@`.
5. Read equipment, lab groups and Confirmed bookings in `frontend/src/utils/report-service.ts` with the service client, reading bookings in pages so the API row limit cannot truncate totals.
6. Create `frontend/src/app/api/reports/utilization/route.ts`: `requireRole(["Lab Manager","Auditor"])`, then parse, then the service; return the envelope or CSV (`text/csv`, `Content-Disposition` attachment, `X-Request-Id`).
7. Encode and decode the activity cursor in `frontend/src/utils/activity-cursor.ts`: the last row's `at` and `id` exactly as stored; the decoded values are validated (timestamp and uuid) before they reach the query.
8. Read events in `frontend/src/utils/activity-service.ts`: `activity_log` ordered by `at` then `id` descending, 21 rows to know whether a next page exists, without `actor_id`.
9. Create `frontend/src/app/api/activity/route.ts`: `requireRole(["Lab Manager","Auditor"])`, decode the cursor, return `events` and `nextCursor`.
10. Build the report screen `frontend/src/components/reports/index.tsx` and `frontend/src/app/(private)/reports/page.tsx`: UTC date inputs, 'Run report', table, horizontal CSS bar chart with a text list of the same values, 'Download CSV' link.
11. Build the activity screen `frontend/src/components/activity/index.tsx` and `frontend/src/app/(private)/activity/page.tsx`: events newest first (time labelled UTC, actor role or "System", action, entity, request id) with 'Load more'.
12. Add the paths to `frontend/src/utils/routes.ts` and show 'Reports' and 'Activity' links to Lab Manager and Auditor in `frontend/src/components/hoc/header.tsx`.
13. Cover the behaviour with tests: `frontend/tests/unit/report-query.test.ts`, `frontend/tests/unit/report-rules.test.ts`, `frontend/tests/unit/report-csv.test.ts`, `frontend/tests/unit/activity-cursor.test.ts`, `frontend/tests/api/reports.api.test.ts`, `frontend/tests/api/activity.api.test.ts`, `frontend/playwright_tests/e2e/LAB-11.spec.ts`.

A signed-in Researcher or Lab Technician who types the URL sees the API's 403 message on the page; no data is read for them. Both handlers are read-only, so no `activity_log` write and no ledger row.

## Data / API changes

No table, column, index, grant or policy change. Tables read: `equipment`, `lab_groups`, `bookings`, `activity_log`.

- `GET /api/reports/utilization?from=&to=&groupBy=equipment|group&format=json|csv`: `data.rows[]` of `{ key, name, bookingCount, bookedMinutes, creditsSpent, utilizationPct }` (`utilizationPct` for equipment only), rows ordered by key. CSV header `key,name,bookingCount,bookedMinutes,creditsSpent` plus `utilizationPct` for equipment. 400 VALIDATION_ERROR, 401, 403 FORBIDDEN_ROLE, 500 INTERNAL_ERROR.
- `GET /api/activity?cursor=`: `data.events[]` of `{ id, at, actorRole, action, entityType, entityId, requestId }` (20 per page) and `data.nextCursor` (null on the last page). No actor id or name. 400, 401, 403, 500.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-049 | Steps 3, 5, 6: one row per equipment, Confirmed bookings only | unit (seed values: E-101 2 / 180 / 54 / 25.0, others zero); api |
| AC-050 | Steps 3, 5, 6 with `groupBy=group` | unit (G-BIO 180/54, G-CHEM 120/20, G-PHYS zero); api |
| AC-051 | Steps 2 and 6: range rules and role guard | unit (92 accepted, 93 rejected, from after to); api (400, researcher 403, auditor 200) |
| AC-052 | Steps 4 and 6 | unit (header, same rows as JSON, apostrophe for each of the four characters, text/csv) |
| AC-053 | Steps 10 and 12 | e2e (table, bar chart, text alternative, 'Download CSV') |
| AC-054 | Steps 7, 8, 9, 11 | unit (cursor round trip and bad cursor); api (newest first, 20 per page, fields, researcher 403); e2e (`/activity`, 'Load more') |

## Risks and open questions

To confirm at plan approval:

- The `/reports` screen reports by equipment only; grouping by group stays an API parameter. Neither the ticket nor the package says this.
- A simple `/activity` page is added (answer `defaults` to Q1), and earlier activity writes stay as they are, with the feed ordered by the stored time (Q2).

Assumptions carried from the brainstorm:

- `from` and `to` are UTC dates, both inclusive; a booking belongs to the UTC date of its `start_at`.
- "Exceeds 92 days" means the inclusive day count is over 92.
- Only `Confirmed` bookings count, including finished and in-progress ones; `creditsSpent` is the sum of their `credits`.
- Weekends count in the percent, and the denominator is the same for Out of Service equipment.
- Every equipment row, or lab group, appears even with zeros; group rows carry no `utilizationPct`.
- A missing or malformed `from` or `to`, or a malformed `groupBy`, `format` or `cursor`, is a 400 VALIDATION_ERROR naming the field. An omitted `groupBy` is `equipment` and an omitted `format` is `json`, as `api_contract.yaml` declares (corrected after plan approval).
- The CSV carries the request id in `X-Request-Id` only, since it has no `meta`.
- The Auditor can use both screens and download the CSV.
- The feed shows actor role and time, no name or user id, and has no filtering; reads are not logged.

Risks:

- The database is shared. Other suites create equipment, groups and bookings (some on 2026-03-03 and 2026-03-04), so the report can return more than eight equipment rows or three groups there. API tests assert on the seed rows by key. A leftover or concurrently created booking on seed equipment or by a seed group in that range would change the exact AC-049 and AC-050 values; the unit tests pin the arithmetic independently, and such a failure is reported, not hidden by deleting other rows.
- The AC-054 test creates its own `activity_log` rows (story ids such as `BK-US011-01`, late timestamps so they lead the feed) and deletes only those.
- Without an index on `activity_log (at, id)` paging scans the table; acceptable at this data size.
- Report totals are built from several reads, not one snapshot; a booking made during the run may or may not be counted.
