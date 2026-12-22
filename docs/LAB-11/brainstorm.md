# Brainstorm: LAB-11 Review utilization and activity

## Understanding

### Stated

The story (US-011): "As a lab manager I want a utilization report with CSV export and an activity feed so that I can plan purchases and audit changes." (FR-011, FR-012, NFR-007). The user answered the clarifying questions with `defaults`, which accepts:

- Q1: a simple read-only `/activity` page for Lab Manager and Auditor (newest first, 'Load more', no filters), plus `GET /activity`.
- Q2: earlier activity writes stay as they are and the feed orders by the stored time; no migration to the database functions.

- AC-049: report for 2026-03-03 by equipment gives eight rows; E-101 has 2 bookings, 180 minutes, 54 credits, 25.0 percent; the rest are zero. Operating day is 12 h; Cancelled and Needs Reschedule bookings are excluded.
- AC-050: report for 2026-03-03 to 2026-03-04 by group gives G-BIO 180 minutes and 54 credits, G-CHEM 120 and 20, G-PHYS zero.
- AC-051: from after to, or a range over 92 days, gives 400 VALIDATION_ERROR; a researcher gets 403; the auditor gets 200.
- AC-052: `format=csv` returns text/csv with a header row and the same rows as JSON; cells starting with `=`, `+`, `-` or `@` get an apostrophe prefix.
- AC-053: a manager on `/reports` sets a range, presses 'Run report' and sees a table, a horizontal bar chart of utilization percent per equipment with a text alternative, and a 'Download CSV' button.
- AC-054: `GET /activity` returns events newest first, 20 per page with a cursor, each with actor role, action, entity and requestId, to a manager or auditor; a researcher gets 403.

### Assumptions

- `from` and `to` are UTC dates, both inclusive, and a booking belongs to the UTC date of its `start_at` (source: pass 1 assumption, not corrected).
- "Exceeds 92 days" means the inclusive day count is over 92; exactly 92 is accepted and 93 rejected (source: pass 1 assumption, not corrected).
- Only `Confirmed` bookings count, including finished and in-progress ones; `creditsSpent` is the sum of their `credits` (source: AC-049 and data_model.md).
- `utilizationPct` = booked minutes / (days x 720) x 100, rounded to 1 decimal. Weekends are included, and the denominator is the same for Out of Service equipment (source: pass 1 assumption; inference for Out of Service).
- Every equipment row, or every lab group, appears even with zeros. Group rows carry no `utilizationPct` (source: AC-049, AC-050, api_contract.yaml).
- Report and activity are allowed to Lab Manager and Auditor only; Researcher and Lab Technician get 403 (source: BR-013).
- A missing or malformed `from`, `to`, `groupBy`, `format` or `cursor` is a 400 VALIDATION_ERROR naming the field (source: NFR-006).
- The CSV header is `key,name,bookingCount,bookedMinutes,creditsSpent` plus `utilizationPct` for equipment; the request id travels in `X-Request-Id` only, since CSV has no `meta` (source: api_contract.yaml; inference).
- To confirm at plan approval: the `/reports` screen reports by equipment only, and grouping by group stays an API parameter. Neither the ticket nor the package says this (source: inference from AC-053).
- The Auditor can use both screens and download the CSV (source: pass 1 assumption, not corrected).
- The feed shows the actor role and the event time, with no name or user id, and has no filtering or search (source: pass 1 assumption; answer to Q1).
- No new table, grant or RLS change; an additive index at most (source: pass 1 assumption, not corrected).
- An activity event returns `id`, `at`, `actorRole`, `action`, `entityType`, `entityId` and `requestId`, with no actor id or name (source: AC-054; pass 1 assumption).
- Reads are not logged (source: CLAUDE.md, audit log decision).

## Scope

architectural: a new reporting area with two new endpoints and two new pages that did not exist before, although it needs no table, grant or policy change.

## Options

### Option A: aggregate in a TypeScript service, no migration

- Approach: two GET route handlers (`/api/reports/utilization`, `/api/activity`) behind `requireRole`, a report service that reads equipment or groups and the Confirmed bookings in range with the service client (in pages, so the API row limit cannot truncate totals), pure functions for totals, percent and CSV, a `/reports` page with a CSS bar chart and a read-only `/activity` page. Follows the credits route, query and service pattern.
- Trade-offs: no schema, grant or policy change and the arithmetic is unit-testable; it moves every booking in range to the server (at most about 17,700 rows for eight instruments over 92 days), which is acceptable at this size.
- YAGNI cuts: no chart library, no caching, no filters or search.

### Option B: aggregate in a Postgres function

- Approach: a new migration with a `report_utilization(from, to, group_by)` function granted to `service_role`; the route calls it and formats JSON or CSV.
- Trade-offs: less data moved and one consistent read; costs a migration, a new database permission needing THARUN's sign-off, and the percent and exclusion rules move out of unit tests.
- YAGNI cuts: same as A.

### Option C: stored daily utilization summary

- Approach: a summary table kept up to date by booking, cancel and fault transactions; the report sums it.
- Trade-offs: fastest reads; adds a table and backfill, changes existing transaction functions, and can drift from `bookings`.
- YAGNI cuts: no filters or search, no chart library.

## Recommendation

Chosen: Option A
It meets every criterion with the least change and no new permission. Option B lost because its speed is not needed at this data size and it adds a migration and a sign-off. Option C lost because it duplicates derived data and touches booking, cancel and ticket transactions.

## Design

### Architecture

Browser `/reports` and `/activity` pages, then GET route handlers, then a service, then Supabase (service client, server only). The role is checked on the server before any read. No mutating handler is added, so no `activity_log` write and no ledger write.

### Components

- Report query parser: validates `from`, `to`, `groupBy`, `format`; used by the report route; depends on zod.
- Utilization rules (pure): turn equipment or groups plus bookings into rows; used by the report service; no dependencies.
- CSV writer (pure): quotes fields and prefixes formula-leading cells with an apostrophe; used by the report route; no dependencies.
- Report service: reads the rows and applies the rules; depends on the service client.
- Activity service and cursor: reads `activity_log` ordered by `at` then `id`, both descending, 21 rows to know whether a next page exists; the cursor encodes the last row's `at` and `id` exactly as stored, keeping microseconds; depends on the service client.
- Reports page: date inputs, 'Run report', table, bar chart with a text list of the same values, 'Download CSV'; calls the report API.
- Activity page: a list of events newest first (time labelled UTC, actor role, action, entity, request id) with 'Load more' while `nextCursor` is set; calls the activity API.
- Header and routes: 'Reports' and 'Activity' links for Lab Manager and Auditor.

### Data flow

The page calls the report API with `from` and `to`; the route checks the role, parses the query, asks the service for rows and returns the envelope, or CSV from the same rows. The activity route checks the role, decodes the cursor and returns `events` and `nextCursor` (null on the last page). The activity page appends each further page to the list.

### Error handling

401 without a session, 403 FORBIDDEN_ROLE for other roles, 400 VALIDATION_ERROR with `details.fields` for bad input, 500 INTERNAL_ERROR with a server log that holds only the request id, code and message. The reports page shows the error message and keeps the entered dates; the activity page shows the message and keeps the events already loaded.

### Testing

- Unit: AC-052 (CSV header, rows, apostrophe prefix), plus the arithmetic behind AC-049 and AC-050 with the exact seed values (eight rows), and the 92 and 93 day boundary.
- API: AC-049, AC-050, AC-051, AC-054. The database is shared, so these assert on the eight seed equipment rows and three seed groups by key rather than on the whole result; AC-054 finds its own events by paging with the cursor and checks order and page size.
- E2E: AC-053, and the `/activity` page (newest first, 'Load more', Lab Manager and Auditor only) under AC-054, since NFR-009 asks for a browser test of each UI.
