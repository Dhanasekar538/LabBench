# Plan: LAB-9 Work a maintenance ticket through its lifecycle (US-009)

## Goal

A Lab Technician moves a maintenance ticket from Reported to Triaged, InRepair and Resolved on a board at `/tickets`. Each step records who did it and when, and equipment returns to Available when its last open Critical ticket is resolved.

## Scope

In: AC-042 to AC-045; FR-009, FR-014, NFR-008; BR-009 (restore part), BR-010, BR-012, BR-013. GET /tickets with history, PATCH /tickets/{ticketId}/status, the `ticket_events` table, the board and a header link to it.

Out: flagging or refunding bookings and any change to Needs Reschedule bookings (US-010); backfilled history; comments, assignment, reopening, filtering UI, drag and drop; the activity feed (US-011).

## Facts (recorded to state.json)

has_ui: true · has_schema: true · has_phi: false · has_figma: false · tiers_not_applicable: none

- has_ui: a new `/tickets` screen and a header link.
- has_schema: a new table, a new database function and new grants.
- has_phi: synthetic lab data only; no health data (NFR-001).
- has_figma: the ticket has no Figma link and there is no bound HTML file yet.

## Approach

Follows Option A of brainstorm.md: one database function with a `ticket_events` table. All paths are under `frontend/` unless they start with `supabase/`. One story and one PR, built in the order below (database, API, board).

1. Migration: add a new additive migration in `supabase/migrations/` (file name from `migration_version.py next --slug us009_ticket_lifecycle`) that creates the `ticket_events` table and the `advance_ticket` function with their grants. Dry run first; a subagent does not apply it.
2. Ticket rules: create `src/utils/ticket-rules.ts`, a pure next status and transition check that yields the step record (from, to, actor, time), and extend `src/types/ticket-type.ts` with the history and board types (`reportedBy` optional).
3. Ticket service: create `src/utils/ticket-service.ts`, which lists tickets with history, calls `advance_ticket`, maps its error codes to HTTP and omits `reportedBy` for a technician.
4. List route: create `src/app/api/tickets/route.ts` with GET /api/tickets for Lab Technician, Lab Manager and Auditor, with an optional `status` query.
5. Advance route: replace the 501 stub in `src/app/api/tickets/[ticketId]/status/route.ts` with PATCH for Lab Technician only, returning `{ ticket, equipmentStatus }`.
6. Board: create `src/app/(private)/tickets/page.tsx` (server role check, "not allowed" message for a Researcher) and `src/components/tickets/index.tsx` (client board: columns Reported, Triaged and InRepair plus the Resolved list, history per card, Advance button, reload of the list in place).
7. Navigation: add the board path to `src/utils/routes.ts` and a link in `src/components/hoc/header.tsx` shown to the three board roles.
8. Tests: create `tests/unit/ticket-rules.test.ts`, `tests/api/tickets.api.test.ts` and `playwright_tests/e2e/LAB-9.spec.ts`, and update `tests/api/role-guard.api.test.ts`.

No new packages.

## Data / API changes

### Database (additive; no DROP, TRUNCATE or DELETE statement)

- Table `ticket_events`: `id` uuid primary key, `ticket_id` references `maintenance_tickets` with on delete cascade, `from_status`, `to_status` (both checked against the four statuses), `actor_id` references `profiles (user_id)`, `at` timestamptz not null. Index on `ticket_id`.
- Row level security on, no policy, everything revoked from `anon` and `authenticated`; `service_role` gets select and insert only.
- Function `advance_ticket(p_ticket_id, p_to_status, p_actor_id, p_actor_role, p_if_match, p_now, p_request_id)`: security definer with a fixed `search_path`; execute revoked from `public`, `anon` and `authenticated` and granted to `service_role` only.
- Inside one transaction: lock the `equipment` row, then the `maintenance_tickets` row (the same order as `report_fault`); refuse NOT_FOUND, TICKET_CLOSED, VERSION_MISMATCH, INVALID_TRANSITION in that order; update the ticket (`status`, `version` + 1, `updated_at`); insert the `ticket_events` row and a `ticket.advance` row in `activity_log`; if the ticket is Critical and now Resolved, no other Critical ticket on that equipment is open and the equipment is Out of Service, set it to Available (`version` + 1) and write an `equipment.status_change` row. All times come from `p_now`, including `activity_log.at`.
- Uses `create table if not exists` and `create or replace function`, so it can run twice. It depends on the US-008 migration (`20261222045727_us008_report_fault.sql`). No seed rows change.

### Sign-off needed with plan approval (THARUN)

The new grants on `ticket_events` (`service_role`: select, insert) and the execute grant on `advance_ticket` (`service_role` only), with row level security enabled and no policy. No session or cookie change.

### API

GET /api/tickets (query `status`, optional):

- 200 `{ tickets: [...] }`, ordered by `createdAt` then `ticketId`. Each ticket has `ticketId`, `equipmentId`, `equipmentName`, `severity`, `status`, `description`, `version`, `createdAt`, `updatedAt`, `history[]` (`from`, `to`, `actorId`, `actorName`, `at`), and `reportedBy` for Lab Manager and Auditor only.
- 400 VALIDATION_ERROR for an unknown `status`; 401; 403 FORBIDDEN_ROLE for a Researcher.

PATCH /api/tickets/{ticketId}/status (header `If-Match: <version>`, body `{ "status": "Triaged" | "InRepair" | "Resolved" }`):

- 200 `{ ticket, equipmentStatus }`; `ticket` carries no `reportedBy`.
- Check order: 401, 403 FORBIDDEN_ROLE, 428 PRECONDITION_REQUIRED, 400 VALIDATION_ERROR, 404 NOT_FOUND, 409 TICKET_CLOSED, 412 VERSION_MISMATCH, 409 INVALID_TRANSITION. An `If-Match` that is not a number counts as stale.
- A refused request writes nothing. Every response has `X-Request-Id` and `meta.requestId`; the time comes from the injectable clock (`getNow`).

### Board behaviour

- Loading, empty and load error (with Retry) states. Status and severity are written as text (NFR-011); times are shown in UTC and labelled "UTC".
- Advance is enabled for a Lab Technician, disabled for Lab Manager and Auditor, and absent on Resolved tickets. Each button has an accessible name that includes the ticket.
- On 412 or 409 the board says the ticket changed and reloads the list; other failures show an alert and leave the card where it is.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-042 | `ticket-rules.ts` allows only the next status; `advance_ticket` writes actor and time to `ticket_events`; a skip is 409 INVALID_TRANSITION | unit `ticket-rules.test.ts` (valid steps with actor and time; skip, backward and repeat refused); api `tickets.api.test.ts` (saved events and activity rows, 409 on a skip) |
| AC-043 | `advance_ticket` restores equipment only when the last open Critical ticket is resolved, under the equipment row lock | api `tickets.api.test.ts` (one open Critical; two open Critical; two parallel resolves) |
| AC-044 | Role guard on PATCH; TICKET_CLOSED and stale version checks in the function | api `tickets.api.test.ts` (403, TICKET_CLOSED, 412, 428, Manager and Auditor refusals, nothing written); api `role-guard.api.test.ts` |
| AC-045 | Board at `/tickets` with three columns, the Resolved list, history and Advance that reloads in place | e2e `LAB-9.spec.ts` on a ticket and equipment the test creates |

Test titles carry `[TC-042][AC-042]` to `[TC-045][AC-045]`. Tests use the fixed clock `2026-03-02T08:00:00Z`, create rows in the US009 id blocks (`T-US009-01`, `E-US009-01`, `U-US009-01`) and never change seed rows.

## Risks and open questions

Assumptions carried from brainstorm.md (correct any of them at plan approval):

- Only a Lab Technician advances tickets (answer 2). This narrows the current stub, which also allows Lab Manager; `role-guard.api.test.ts` changes, and its technician case expects 428 PRECONDITION_REQUIRED instead of 501.
- History holds only real steps recorded from now on (answer 3), so seed tickets start with an empty history.
- The board and GET /api/tickets are for Lab Technician, Lab Manager and Auditor; a Researcher gets 403 and, on `/tickets`, a "not allowed" message with no ticket data.
- History shows the actor's display name beside the actor id. Actors are technicians, so no researcher identity is exposed.
- A response to a technician carries no reporter user id (code rule 3).
- `equipmentName` is added to each listed ticket so a card can name the instrument; `api_contract.yaml` does not list the fields.
- An invalid `status` in the body is 400 VALIDATION_ERROR, checked after the `If-Match` presence check and before the ticket lookup; a non-numeric `If-Match` counts as stale.
- The AC wording about T-1, T-2 and E-302 is proven on own rows with the same starting state; T-3 is used only for refused requests.
- Needs Reschedule bookings are not touched (US-010, BR-009).

Risks:

- The transition rule exists in SQL and in `ticket-rules.ts`; the API tests cover the SQL side so the two cannot drift unnoticed.
- The API and browser tiers need the migration applied to the online Supabase project first.
- `report_fault` and `advance_ticket` must keep the same lock order (equipment, then ticket) to avoid deadlocks.
- PR #11 (LAB-8) shows as merged on GitHub, but the current checkout is still the LAB-8 branch; the LAB-9 branch must start from an up to date `main`.
- `frontend/AGENTS.md` says to read the Next.js guides in `node_modules/next/dist/docs/` before writing the route and page.
