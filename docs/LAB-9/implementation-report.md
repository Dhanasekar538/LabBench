# Implementation report: LAB-9

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | supabase/migrations/20261222060300_us009_ticket_lifecycle.sql | ticket_events table and advance_ticket migration written, not applied |
| T-002 | done | frontend/src/utils/ticket-rules.ts, frontend/src/types/ticket-type.ts | pure transition rules and board types |
| T-003 | done | frontend/src/utils/ticket-service.ts | ticket service: list and advance |
| T-004 | done | frontend/src/app/api/tickets/route.ts | GET /api/tickets |
| T-005 | done | frontend/src/app/api/tickets/[ticketId]/status/route.ts | PATCH ticket status |
| T-006 | done | frontend/src/app/(private)/tickets/page.tsx, frontend/src/components/tickets/index.tsx, frontend/src/utils/routes.ts | ticket board at /tickets |
| T-007 | done | frontend/src/components/hoc/header.tsx | header Tickets link |

## Rulings

- T-001: kept file name from tasks.md - it passes migration_version check - rename before apply
- T-001: revoke all on ticket_events from service_role before granting select, insert - plan says select and insert only - one extra revoke to remove
- T-001: advance_ticket returns {ticket, equipmentStatus} without reportedBy - board updates in place - T-003 reshapes or follow-up migration
- T-001: history ordered by at then status order - fixed test clock shares timestamps - order clause changes
- T-002: new BoardTicket type, MaintenanceTicket unchanged - fault report path needs required reportedBy - rename or merge a type
- T-002: Resolved returns TICKET_CLOSED, other non-next returns INVALID_TRANSITION - matches plan - one branch to change
- T-003: reportedBy only for Lab Manager and Auditor - matches plan - add new roles to REPORTER_ROLES
- T-003: ticket in advance result also carries equipmentName and history - function returns them - exact-key matching must allow them
- T-003: non-integer or out-of-range ifMatch sent as null, reported stale - plan says non-numeric is stale - 412 instead of 500
- T-004: empty status query means no filter - matches GET /api/equipment - returns all instead of 400
- T-004: list returned as data.tickets beside meta.requestId - existing success envelope - tests reading top-level tickets fail
- T-005: If-Match accepted bare or quoted, non-digit values stale - matches cancel route - 412 for odd forms
- T-005: TICKET_STATUSES imported for body validation, transitions stay in SQL - avoids duplication - none
- T-006: card replaced from PATCH response without refetch - follows mockup - stale card until reload if fields missing
- T-006: ticket-changed message shows only after reload succeeds - it says the list was reloaded - test may assume other timing

## Pre-flight

- T-003 consumes `advance_ticket`: ok
- T-003 consumes `ticket-rules`: ok
- T-003 consumes `ticket-type`: ok
- T-003 consumes `ticket_events`: ok
- T-004 consumes `ticket-service`: ok
- T-004 consumes `ticket-type`: ok
- T-005 consumes `ticket-rules`: ok
- T-005 consumes `ticket-service`: ok
- T-006 consumes `GET /api/tickets`: ok
- T-006 consumes `PATCH /api/tickets/{ticketId}/status`: ok
- T-006 consumes `ticket-type`: ok
- T-007 consumes `AUTHENTICATED_PATH.TICKETS`: ok
- T-007 consumes `tickets page`: ok
