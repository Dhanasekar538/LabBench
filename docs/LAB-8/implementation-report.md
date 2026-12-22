# Implementation report: LAB-8

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | supabase/migrations/20261222045727_us008_report_fault.sql | report_fault migration written, not applied |
| T-002 | done | frontend/src/types/ticket-type.ts, frontend/src/utils/fault-rules.ts | ticket types and fault parser |
| T-003 | done | frontend/src/utils/fault-service.ts | fault service |
| T-004 | done | frontend/src/app/api/equipment/[equipmentId]/faults/route.ts | faults route |
| T-005 | done | frontend/src/components/equipment/report-fault-dialog.tsx | report fault dialog |
| T-006 | done | frontend/src/components/equipment/index.tsx, frontend/src/app/(private)/equipment/page.tsx | Report fault button on cards |

## Rulings

- T-001: kept file name 20261222045727 from the task although next prints a later version - check accepts it - a rename if wrong
- T-005: dialog renders the Fault reported notice and stays mounted while closed - T-005 requires the notice - T-006 must render it outside the list branch or the notice is lost
- T-005: title, labels and buttons taken from mockup.html - the plan does not name them - a copy change in one file
- T-006: canReportFault optional, default false - an existing unit test renders without it - a future caller that omits it gets disabled buttons
- T-006: also false when no role is found - the server refuses an unknown role - a user without a profile sees a disabled button

## Pre-flight

- T-003 consumes `report_fault`: ok
- T-003 consumes `ticket-type.ts`: ok
- T-004 consumes `parseFaultReport`: ok
- T-004 consumes `reportFault`: ok
- T-005 consumes `POST /api/equipment/{equipmentId}/faults`: ok
- T-005 consumes `fault policy text`: ok
- T-005 consumes `parseFaultReport`: ok
- T-005 consumes `ticket-type.ts`: ok
- T-006 consumes `ReportFaultDialog`: ok
