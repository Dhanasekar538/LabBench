# Implementation report: LAB-11

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | frontend/src/types/report-type.ts, frontend/src/types/activity-type.ts | Added report and activity types |
| T-002 | done | frontend/src/utils/report-query.ts, frontend/src/utils/report-rules.ts | Report query parser and utilization rules |
| T-003 | done | frontend/src/utils/report-csv.ts | CSV writer |
| T-005 | done | frontend/src/utils/activity-cursor.ts, frontend/src/utils/activity-service.ts, frontend/src/app/api/activity/route.ts | Activity API |
| T-006 | done | frontend/src/utils/routes.ts, frontend/src/components/hoc/header.tsx | Routes and header links |
| FIX-001 | done | frontend/src/utils/report-query.ts | groupBy and format defaults per api_contract.yaml |
| T-004 | done | frontend/src/utils/report-service.ts, frontend/src/app/api/reports/utilization/route.ts | Report service and route |
| T-007 | done | frontend/src/components/reports/index.tsx, frontend/src/app/(private)/reports/page.tsx | C:/Program Files/Git/reports screen |
| T-008 | done | frontend/src/components/activity/index.tsx, frontend/src/app/(private)/activity/page.tsx | C:/Program Files/Git/activity screen |

## Rulings

- T-001: typed actorRole and requestId as string or null - activity_log columns are nullable and the plan shows System for no actor - a narrower type would be a small edit
- T-002: range errors name from and to - the task names no field - a one-line change
- T-003: toUtilizationCsv takes groupBy - header needs it for empty lists - T-004 passes it
- T-003: CRLF line endings, no trailing newline - RFC 4180 - a one-line change
- T-007: denied roles see the API 403 message on load with the form hidden - mockup shows no form - one extra profile read if wrong
- T-007: date inputs start empty - no screen reads the wall clock - a default range must be chosen if wrong
- T-007: bars are aria-hidden with a text list as alternative - mockup layout - markup change if a test expects role=img
- T-007: flex and CSS columns instead of media queries - globals.css not in Files - narrow layout may differ
- T-008: non-403 failure shows retry, 403 shows the API message - follows mockup - copy change if wrong

## Pre-flight

- T-002 consumes `UtilizationReport`: ok
- T-002 consumes `UtilizationRow`: ok
- T-003 consumes `UtilizationRow`: ok
- T-004 consumes `buildUtilizationRows`: ok
- T-004 consumes `parseReportQuery`: ok
- T-004 consumes `toUtilizationCsv`: ok
- T-005 consumes `ActivityEvent`: ok
- T-005 consumes `ActivityFeed`: ok
- T-007 consumes `AUTHENTICATED_PATH.REPORTS`: ok
- T-007 consumes `GET /api/reports/utilization`: ok
- T-007 consumes `UtilizationReport`: ok
- T-008 consumes `AUTHENTICATED_PATH.ACTIVITY`: ok
- T-008 consumes `ActivityFeed`: ok
- T-008 consumes `GET /api/activity`: ok
