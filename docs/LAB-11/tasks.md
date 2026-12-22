# Tasks: LAB-11

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings.
     Produces/Consumes are optional: name the functions, components, routes or tables a task creates or uses from another task. -->

- [ ] T-001 Add report and activity response types
  - Files: frontend/src/types/report-type.ts, frontend/src/types/activity-type.ts
  - Covers: AC-049, AC-050, AC-054
  - Acceptance: report rows are typed as key, name, bookingCount, bookedMinutes, creditsSpent and utilizationPct (equipment only); activity events are typed as id, at, actorRole, action, entityType, entityId, requestId with nextCursor string or null; no actor id or name field exists; typecheck passes
  - Produces: UtilizationRow, UtilizationReport, ActivityEvent, ActivityFeed
- [ ] T-002 [P] (depends: T-001) Parse the report query and compute utilization rows
  - Files: frontend/src/utils/report-query.ts, frontend/src/utils/report-rules.ts
  - Covers: AC-049, AC-050, AC-051
  - Acceptance: from after to, an inclusive range of 93 days and a missing or malformed from or to, or an unknown groupBy or format, give 400 VALIDATION_ERROR with details.fields (omitted groupBy is equipment and omitted format is json, per api_contract.yaml), while 92 days is accepted; the pure rules count only Confirmed bookings by the UTC date of start_at, return a zero row for every equipment or group ordered by key, and compute percent as minutes / (days x 720) x 100 to 1 decimal (E-101 180 minutes on one day is 25.0); group rows carry no utilizationPct
  - Produces: parseReportQuery, buildUtilizationRows
  - Consumes: UtilizationRow, UtilizationReport
- [ ] T-003 [P] (depends: T-001) Write the utilization CSV text
  - Files: frontend/src/utils/report-csv.ts
  - Covers: AC-052
  - Acceptance: the output has the header key,name,bookingCount,bookedMinutes,creditsSpent (plus utilizationPct for equipment), the same rows in the same order as the input, correct quoting, and an apostrophe before every cell starting with =, +, - or @
  - Produces: toUtilizationCsv
  - Consumes: UtilizationRow
- [ ] T-004 (depends: T-002, T-003) Add the report service and GET /api/reports/utilization
  - Files: frontend/src/utils/report-service.ts, frontend/src/app/api/reports/utilization/route.ts
  - Covers: AC-049, AC-050, AC-051, AC-052
  - Acceptance: the route calls requireRole for Lab Manager and Auditor before parsing (Researcher and Lab Technician 403 FORBIDDEN_ROLE, unauthenticated 401, Auditor 200); bookings are read in pages so the API row limit cannot truncate totals; only needed columns are selected; JSON uses the envelope, format=csv returns text/csv with an attachment Content-Disposition; every response carries X-Request-Id
  - Produces: getUtilizationReport, GET /api/reports/utilization
  - Consumes: parseReportQuery, buildUtilizationRows, toUtilizationCsv
- [ ] T-005 [P] (depends: T-001) Add the activity cursor, service and GET /api/activity
  - Files: frontend/src/utils/activity-cursor.ts, frontend/src/utils/activity-service.ts, frontend/src/app/api/activity/route.ts
  - Covers: AC-054
  - Acceptance: events come newest first by at then id, 20 per page, with nextCursor null on the last page; the cursor holds the stored at and id and a cursor that does not decode to a timestamp and uuid gives 400 VALIDATION_ERROR naming cursor; actor_id is not selected; Researcher gets 403, Lab Manager and Auditor 200; the response carries X-Request-Id
  - Produces: encodeActivityCursor, decodeActivityCursor, getActivityFeed, GET /api/activity
  - Consumes: ActivityEvent, ActivityFeed
- [ ] T-006 [P] Add the Reports and Activity paths and header links
  - Files: frontend/src/utils/routes.ts, frontend/src/components/hoc/header.tsx
  - Covers: AC-053, AC-054
  - Acceptance: AUTHENTICATED_PATH has REPORTS (/reports) and ACTIVITY (/activity); the header shows 'Reports' and 'Activity' links, matching mockup.html, only to Lab Manager and Auditor
  - Produces: AUTHENTICATED_PATH.REPORTS, AUTHENTICATED_PATH.ACTIVITY
- [ ] T-007 [P] (depends: T-004, T-006) Build the /reports screen
  - Files: frontend/src/components/reports/index.tsx, frontend/src/app/(private)/reports/page.tsx
  - Covers: AC-053
  - Acceptance: matches the reports section of mockup.html; UTC-labelled from and to date inputs and 'Run report' show a table, a horizontal CSS bar chart of utilization percent per equipment with an accessible name, a text list of the same values and a 'Download CSV' link; loading, empty and error states are shown, including the API's 403 message for other roles
  - Consumes: GET /api/reports/utilization, UtilizationReport, AUTHENTICATED_PATH.REPORTS
- [ ] T-008 [P] (depends: T-005, T-006) Build the /activity screen
  - Files: frontend/src/components/activity/index.tsx, frontend/src/app/(private)/activity/page.tsx
  - Covers: AC-054
  - Acceptance: matches the activity section of mockup.html; events are listed newest first with time labelled UTC, actor role or "System", action, entity and request id; 'Load more' appends the next page and is absent when nextCursor is null; loading, empty and error states are shown, including the API's 403 message for other roles
  - Consumes: GET /api/activity, ActivityFeed, AUTHENTICATED_PATH.ACTIVITY
