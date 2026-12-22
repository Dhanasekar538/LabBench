# Plan: LAB-8 Report an equipment fault

## Goal

A researcher, Lab Manager or Lab Technician reports a fault from an equipment card, so technicians get a maintenance ticket and nobody books broken equipment. A Critical fault takes the instrument Out of Service in the same database transaction that creates the ticket. An Auditor cannot report.

## Scope

In: migration with the `maintenance_tickets` table, the `report_fault` function, grants and the seed tickets T-1 to T-3; `POST /api/equipment/{equipmentId}/faults`; shared fault validation; "Report fault" button and dialog on each equipment card with the fault policy text; tests for AC-039, AC-040 and AC-041.

Out: flagging and refunding future bookings (US-010), `ticket_events` and ticket steps (US-009), ticket list or detail routes, duplicate detection, changes to `create_booking`, Lab Manager booking on behalf of a researcher, cancelling a Needs Reschedule booking, next free slot in `GET /equipment`.

One story and one PR (user answer 1a). CLAUDE.md says a story adding a table, new permissions and screens at once is split; this is an exception the user chose, and the plan approval covers it.

## Facts (recorded to state.json)

has_ui: true (button and dialog on the equipment page, AC-041) · has_schema: true (new table `maintenance_tickets`, new function `report_fault`, new grants) · has_phi: false (synthetic data only, not a PHI project) · has_figma: false (no Figma link) · tiers_not_applicable: none (unit, api and e2e all apply)

## Approach

Follows Option A of brainstorm.md: one `security definer` function `report_fault` called by the route with the service role, the same pattern as `cancel_booking`. No bound HTML or Figma file exists, so there is no divergence to quote. Steps are in dependency order, table and function first.

1. Add the `us008_report_fault` migration under `supabase/migrations/`. The file name comes from `migration_version.py next --slug us008_report_fault`, never typed by hand. It creates the `maintenance_tickets` table with row level security and seeds T-1, T-2 and T-3 with `on conflict do nothing`, skipping rows whose reporter is not seeded. Additive and repeatable; no `DROP`, `TRUNCATE` or `DELETE`. The dispatcher runs `supabase db push --dry-run`, reads it and applies it; a subagent never applies it.
2. In the same migration, create the function `report_fault(p_equipment_id, p_reporter_id, p_reporter_role, p_severity, p_description, p_now, p_request_id)`: lock the equipment row (`for update`; NOT_FOUND if absent), insert the ticket as `Reported` with `created_at` and `updated_at` from `p_now`, write a `fault.report` event to `activity_log`, and only for Critical on an Available item set `Out of Service`, raise `equipment.version` by 1 and write an `equipment.status_change` event. Return the ticket and the equipment status. Revoke execute from `public`, `anon` and `authenticated`; grant it to `service_role` only.
3. Create `frontend/src/types/ticket-type.ts` (severity, ticket status, ticket, report result) and `frontend/src/utils/fault-rules.ts`: a pure parser shared by the route and the dialog, plus the fault policy text copied word for word from `policies.md`. The description is trimmed, then counted in code points (10 to 500), matching the database `char_length` check. Messages: "Choose a severity: Minor, Major or Critical", "Describe the fault in at least 10 characters", "Keep the description to 500 characters or fewer".
4. Create `frontend/src/utils/fault-service.ts`: `reportFault(...)` calls the `report_fault` RPC through `frontend/src/utils/supabase/service.ts`, maps NOT_FOUND to 404 and returns `{ ticket, equipmentStatus, affectedBookings: [] }`. A code comment at the `affectedBookings: []` line states: flagging and refunding future bookings arrives with US-010; the fault policy text on the form already promises it, so that sentence is not true until US-010 ships.
5. Replace the 501 stub in `frontend/src/app/api/equipment/[equipmentId]/faults/route.ts`: role guard first (`frontend/src/utils/require-role.ts`; Researcher, Lab Manager, Lab Technician), then parse the body, take the time from `frontend/src/utils/clock.ts`, call the service and return 201 with the envelope from `frontend/src/utils/api-envelope.ts`. Unreadable JSON is a 400 with both fields.
6. Create `frontend/src/components/equipment/report-fault-dialog.tsx`: severity choice, description field, the policy text, an error next to each failing field, focus handling and Escape as in the cancel dialog. On 201 it closes, shows "Fault reported" (`role="status"`) and refreshes the list. If the request fails it keeps the typed values and shows the server message.
7. Modify `frontend/src/components/equipment/index.tsx` (a "Report fault" button on each card, accessible name "Report fault for <equipment name>", disabled unless `canReportFault`) and `frontend/src/app/(private)/equipment/page.tsx` (read the signed-in role as the credits page does; `canReportFault` is false for an Auditor). The server guard in step 5 stays the real check.
8. Unit and API tests: create `frontend/tests/unit/fault-rules.test.ts`, `frontend/tests/unit/report-fault.test.ts` and `frontend/tests/api/faults.api.test.ts`. Change `frontend/tests/api/role-guard.api.test.ts` (the allowed roles on the faults route now get 400 VALIDATION_ERROR for an empty body, not 501) and `frontend/tests/api/equipment.api.test.ts` (ignore rows whose id contains `-US`, so test equipment does not break the eight-seed assertions).
9. Browser tests: create `frontend/playwright_tests/e2e/LAB-8.spec.ts` and change `frontend/playwright_tests/e2e/LAB-2.spec.ts` to ignore the same test rows in its counts. Run as configured, re-run a timeout once; screenshots to `docs/LAB-8/evidence`.

Test titles carry `[TC-nnn][AC-nnn]` and use the fixed clock `2026-03-02T08:00:00Z`. Tests that change data create their own equipment `E-US008-01` onwards in the AC's starting state (they never change E-401 or E-202) and delete their own tickets, events and equipment afterwards. The reporter is seed user U-07 as AC-039 states.

## Data / API changes

Table `maintenance_tickets`: `ticket_id` text primary key (new ids `T-` plus a uuid), `equipment_id` references `equipment`, `reported_by` references `profiles`, `severity` checked Minor, Major, Critical, `status` checked Reported, Triaged, InRepair, Resolved (default Reported), `description` checked 10 to 500 characters, `version` int default 1, `created_at`, `updated_at`.

Function `report_fault` (`security definer`, `set search_path = public, pg_temp`), one transaction. Reads and writes `maintenance_tickets`, `equipment`, `activity_log`.

Grants (needs THARUN's sign-off, given in the plan-approval answer):

- `maintenance_tickets`: row level security on, no policy, `revoke all` from `anon` and `authenticated`; `select, insert, update, delete` granted to `service_role` only (delete is used by test cleanup, as on the other tables).
- `report_fault`: execute revoked from `public`, `anon` and `authenticated`; granted to `service_role` only.

No change to existing policies, grants, session or cookie handling.

API: `POST /api/equipment/{equipmentId}/faults`, body `{ severity, description }`. 201 `{ ticket, equipmentStatus, affectedBookings: [] }`, where `ticket` has `ticketId`, `equipmentId`, `reportedBy` (the caller's own id), `severity`, `status`, `description`, `version`, `createdAt`, `updatedAt`. 400 VALIDATION_ERROR with `details.fields` (field names) and `details.messages` (one sentence per failing field); 401 UNAUTHENTICATED; 403 FORBIDDEN_ROLE; 404 NOT_FOUND; 500 INTERNAL_ERROR. Every response carries `X-Request-Id` and `meta.requestId`.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-039 | Function inserts a `Reported` ticket; a Minor fault leaves the equipment Available; route returns 201 | api `faults.api.test.ts` [TC-039][AC-039]: U-07, 201, saved row, status still Available, `fault.report` event; 404 for unknown equipment |
| AC-040 | Function inserts the ticket and sets Out of Service in one transaction | api [TC-040][AC-040]: ticket and status together, both events with the same `at` (one transaction), version +1, `affectedBookings` empty; two parallel Critical reports give two tickets and one status change |
| AC-041 | Shared parser rejects both fields; dialog shows the message next to the description | unit `fault-rules.test.ts` (9, 10, 500, 501 characters, surrounding spaces, `Urgent`); unit `report-fault.test.ts` (dialog markup, policy text, disabled Auditor button); api [TC-041][AC-041] (400 listing both fields, nothing saved); e2e `LAB-8.spec.ts` [TC-041][AC-041] (exact text next to the field) |

## Risks and open questions

- Known gap (user answer 2a note; required in the PR body and in the docs): the fault form says "Critical faults take the instrument offline and refund future bookings." Until US-010 ships, a Critical fault takes the instrument offline but flags and refunds no booking. The wording stays because the spec is the contract. The code comment in step 4 marks the place.
- Known gap for US-010: `create_booking` reads the equipment status without a row lock, so a booking made at the same instant as a Critical report could still be saved. No criterion covers it; it is not changed here and goes in the PR body.
- Assumption: Researcher, Lab Manager and Lab Technician may report; Auditor gets 403 FORBIDDEN_ROLE (FR-008, BR-013).
- Assumption: an unknown equipment id gives 404 NOT_FOUND.
- Assumption: every valid report creates a new ticket, also for equipment already Out of Service; status and version then do not change and no status-change event is written.
- Assumption: the trimmed description is stored.
- Assumption: seed tickets come from the migration. T-1 is Critical on E-302, which is already Out of Service, so no equipment row changes.
- Assumption: `activity_log.at` keeps its database default, as in `create_booking` and `cancel_booking`.
- Risk: the migration must be applied before the API and e2e tests run.
- Risk: the test equipment is visible in the shared list while tests run; the `-US` filter in the two existing list tests covers it.
