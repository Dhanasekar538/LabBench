# Tasks: LAB-8

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings.
     Produces/Consumes are optional: name the functions, components, routes or tables a task creates or uses from another task. -->

- [ ] T-001 Write the report_fault migration: maintenance_tickets table, function, grants and seed tickets (written only, never applied by a subagent)
  - Files: supabase/migrations/20261222045727_us008_report_fault.sql
  - Covers: AC-039, AC-040
  - Acceptance: file name comes from `migration_version.py next --slug us008_report_fault` (version not typed by hand); additive and repeatable, no DROP, TRUNCATE or DELETE statement. Creates `maintenance_tickets` with the columns and checks in plan "Data / API changes", row level security on, no policy, `revoke all` from anon and authenticated, `select, insert, update, delete` granted to service_role only. `report_fault(p_equipment_id, p_reporter_id, p_reporter_role, p_severity, p_description, p_now, p_request_id)` is security definer with search_path = public, pg_temp, execute revoked from public, anon and authenticated and granted to service_role only; in one transaction it locks the equipment row (NOT_FOUND if absent), inserts a `Reported` ticket with a `T-` plus uuid id and created_at and updated_at from p_now, writes a `fault.report` activity_log event, and only for Critical on an Available item sets `Out of Service`, raises equipment.version by 1 and writes `equipment.status_change`; returns the ticket and the equipment status. Seeds T-1, T-2 and T-3 with `on conflict do nothing`, skipping rows whose reporter is not seeded. `supabase db push --dry-run` reads clean (the dispatcher applies it before the API and e2e tiers)
  - Produces: maintenance_tickets, report_fault
- [ ] T-002 (depends: T-001) Add ticket types and the shared fault parser with the policy text
  - Files: frontend/src/types/ticket-type.ts, frontend/src/utils/fault-rules.ts
  - Covers: AC-041
  - Acceptance: types cover severity, ticket status, ticket and report result; the pure parser accepts only Minor, Major or Critical, trims the description and counts 10 to 500 code points, and reports every failing field with "Choose a severity: Minor, Major or Critical", "Describe the fault in at least 10 characters" or "Keep the description to 500 characters or fewer"; `Urgent` with a 4-character description gives errors for both fields; the policy text is copied word for word from `../LABBENCH_PACKAGE/` `policies.md`
  - Produces: ticket-type.ts, parseFaultReport, fault policy text
- [ ] T-003 (depends: T-001, T-002) Add the fault service that calls report_fault
  - Files: frontend/src/utils/fault-service.ts
  - Covers: AC-039, AC-040
  - Acceptance: `reportFault` calls the `report_fault` RPC through `frontend/src/utils/supabase/service.ts`, maps NOT_FOUND to 404 and returns `{ ticket, equipmentStatus, affectedBookings: [] }` with camelCase ticket fields; a code comment at the `affectedBookings: []` line states that flagging and refunding future bookings arrives with US-010, that the fault policy text on the form already promises it, and that the sentence is not true until US-010 ships
  - Consumes: report_fault, ticket-type.ts
  - Produces: reportFault
- [ ] T-004 (depends: T-002, T-003) Replace the 501 stub with POST /api/equipment/{equipmentId}/faults
  - Files: frontend/src/app/api/equipment/[equipmentId]/faults/route.ts
  - Covers: AC-039, AC-040, AC-041
  - Acceptance: role guard runs first (Researcher, Lab Manager, Lab Technician; Auditor 403 FORBIDDEN_ROLE, no session 401); invalid input gives 400 VALIDATION_ERROR with `details.fields` and `details.messages` for each failing field and saves nothing; unreadable JSON gives 400 naming both fields; time comes from the injectable clock; success is 201 with the api-envelope shape; unknown equipment is 404; every response carries `X-Request-Id` and `meta.requestId`
  - Consumes: parseFaultReport, reportFault
  - Produces: POST /api/equipment/{equipmentId}/faults
- [ ] T-005 (depends: T-002, T-004) Build the report fault dialog
  - Files: frontend/src/components/equipment/report-fault-dialog.tsx
  - Covers: AC-041
  - Acceptance: matches the dialog in `docs/LAB-8/mockup.html`: severity choice, description field, the policy text, the parser's error next to each failing field ("Describe the fault in at least 10 characters" next to the description), focus handling and Escape as in the cancel dialog; on 201 it closes, "Fault reported" shows with `role="status"` and the list refreshes; on a failed request it keeps the typed values and shows the server message
  - Consumes: parseFaultReport, fault policy text, ticket-type.ts, POST /api/equipment/{equipmentId}/faults
  - Produces: ReportFaultDialog
- [ ] T-006 (depends: T-005) Add the Report fault button to each equipment card
  - Files: frontend/src/components/equipment/index.tsx, frontend/src/app/(private)/equipment/page.tsx
  - Covers: AC-041
  - Acceptance: each card has a "Report fault" button with accessible name "Report fault for <equipment name>" that opens the dialog; the page reads the signed-in role as the credits page does and passes `canReportFault`, false for an Auditor, which disables the button; matches the cards in `docs/LAB-8/mockup.html`
  - Consumes: ReportFaultDialog
