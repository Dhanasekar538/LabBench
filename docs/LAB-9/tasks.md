# Tasks: LAB-9

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings.
     Test files are owned by the test-writer and are not listed here. -->

- [ ] T-001 [P] Add the ticket_events table and advance_ticket function migration
  - Files: supabase/migrations/20261222060300_us009_ticket_lifecycle.sql
  - Covers: AC-042, AC-043, AC-044
  - Acceptance: the SQL matches plan.md "Database": table and index with `if not exists`, `create or replace function`, row level security with no policy, the listed revokes and grants only, lock order equipment then ticket, the four refusals in the planned order, events, activity_log rows and equipment restore from p_now, and no DROP, TRUNCATE or DELETE statement. The subagent writes the file and does not apply it; the main thread reads `supabase db push --dry-run` and then applies it before the API and e2e tiers.
  - Produces: ticket_events, advance_ticket
- [ ] T-002 [P] Add the pure ticket transition rules and history and board types
  - Files: frontend/src/utils/ticket-rules.ts, frontend/src/types/ticket-type.ts
  - Covers: AC-042, AC-044
  - Acceptance: the rules allow only Reported to Triaged to InRepair to Resolved, refuse a skip, backward step, repeat and any change to Resolved, and return the step record (from, to, actor, time) with the time passed in; ticket types include history and an optional reportedBy, and existing uses of the types still typecheck.
  - Produces: ticket-rules, ticket-type
- [ ] T-003 (depends: T-001, T-002) Add the ticket service that lists tickets and advances status
  - Files: frontend/src/utils/ticket-service.ts
  - Covers: AC-042, AC-043, AC-044
  - Acceptance: the list returns tickets ordered by createdAt then ticketId with equipmentName and history, selecting only needed columns; advance calls advance_ticket and maps NOT_FOUND to 404, TICKET_CLOSED and INVALID_TRANSITION to 409 and VERSION_MISMATCH to 412; reportedBy is omitted for a Lab Technician.
  - Consumes: ticket_events, advance_ticket, ticket-rules, ticket-type
  - Produces: ticket-service
- [ ] T-004 [P] (depends: T-003) Add GET /api/tickets
  - Files: frontend/src/app/api/tickets/route.ts
  - Covers: AC-044, AC-045
  - Acceptance: 200 `{ tickets }` for Lab Technician, Lab Manager and Auditor with an optional status query; 400 VALIDATION_ERROR for an unknown status; 401 signed out; 403 FORBIDDEN_ROLE for a Researcher; reportedBy only for Lab Manager and Auditor; responses carry X-Request-Id and meta.requestId.
  - Consumes: ticket-service, ticket-type
  - Produces: GET /api/tickets
- [ ] T-005 [P] (depends: T-003) Replace the stub with PATCH /api/tickets/{ticketId}/status
  - Files: frontend/src/app/api/tickets/[ticketId]/status/route.ts
  - Covers: AC-042, AC-043, AC-044
  - Acceptance: Lab Technician only; check order 401, 403, 428, 400, 404, 409 TICKET_CLOSED, 412, 409 INVALID_TRANSITION with a non-numeric If-Match treated as stale; 200 `{ ticket, equipmentStatus }` without reportedBy; a refused request writes nothing; time comes from getNow; responses carry X-Request-Id and meta.requestId.
  - Consumes: ticket-service, ticket-rules
  - Produces: PATCH /api/tickets/{ticketId}/status
- [ ] T-006 (depends: T-004, T-005) Build the ticket board page at /tickets
  - Files: frontend/src/app/(private)/tickets/page.tsx, frontend/src/components/tickets/index.tsx, frontend/src/utils/routes.ts
  - Covers: AC-045
  - Acceptance: matches docs/LAB-9/mockup.html and plan.md "Board behaviour": columns Reported, Triaged, InRepair and the Resolved list, history per card, Advance enabled for Lab Technician, disabled for Lab Manager and Auditor, absent on Resolved, with an accessible name naming the ticket; the card moves without a page reload; loading, empty and load error with Retry states; 412 or 409 says the ticket changed and reloads the list, other failures alert and leave the card; a Researcher sees a "not allowed" message and no ticket data; status and severity are text and times are labelled "UTC". The board path is a constant in routes.ts. Read the Next.js guides named in frontend/AGENTS.md first.
  - Consumes: GET /api/tickets, PATCH /api/tickets/{ticketId}/status, ticket-type
  - Produces: tickets page, AUTHENTICATED_PATH.TICKETS
- [ ] T-007 (depends: T-006) Add the header link to the ticket board
  - Files: frontend/src/components/hoc/header.tsx
  - Covers: AC-045
  - Acceptance: a link to AUTHENTICATED_PATH.TICKETS, styled like the other header links, shows for Lab Technician, Lab Manager and Auditor and not for a Researcher.
  - Consumes: AUTHENTICATED_PATH.TICKETS, tickets page
