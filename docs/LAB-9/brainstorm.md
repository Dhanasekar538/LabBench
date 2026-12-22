# Brainstorm: LAB-9 Work a maintenance ticket through its lifecycle

## Understanding

### Stated

- Story US-009: "As a technician I want to move a ticket from Reported to Resolved so that equipment returns to service in a controlled way." (FR-009, FR-014, NFR-008; depends on US-008).
- AC-042 (Unit): Reported to Triaged to InRepair to Resolved, each valid step records actor and timestamp; Reported to Resolved returns 409 INVALID_TRANSITION.
- AC-043 (API): resolving the only open Critical ticket makes the Out of Service equipment Available; with a second open Critical ticket it stays Out of Service.
- AC-044 (API): a researcher changing any ticket gets 403 FORBIDDEN_ROLE; a technician changing a Resolved ticket gets 409 TICKET_CLOSED; a stale If-Match returns 412.
- AC-045 (E2E): /tickets shows columns Reported, Triaged and InRepair plus a Resolved list; pressing Advance moves the card one column without reload and its history shows the new step.
- Answer 1: one story and one PR, tasks ordered migration and database function first, then API, then board.
- Answer 2: only a Lab Technician advances tickets. The Lab Manager views the board with Advance disabled and gets 403 FORBIDDEN_ROLE. The role-guard test (`frontend/tests/api/role-guard.api.test.ts`) and the PATCH stub allow list change with this.
- Answer 3: history holds only real status steps recorded from now on (from, to, actor, time); older steps are not invented.

### Assumptions

- GET /tickets (tickets with history), a `ticket_events` table, `activity_log` events for each step and equipment status change in the same transaction, and replacing the PATCH 501 stub are all needed (source: pass 1, not corrected; `api_contract.yaml`, `data_model.md`).
- The board and GET /tickets are for Lab Technician, Lab Manager and Auditor. Manager and Auditor see Advance disabled, a Researcher gets 403, and the header links to the board for those three roles (source: pass 1, not corrected).
- A response to a technician carries no reporter user id (source: pass 1; CLAUDE.md code rule 3).
- PATCH check order: role, If-Match present (428), ticket exists (404), Resolved (409 TICKET_CLOSED), stale version (412), transition (409 INVALID_TRANSITION) (source: pass 1, not corrected).
- A body whose `status` is not Triaged, InRepair or Resolved is 400 VALIDATION_ERROR, checked after the If-Match presence check and before the ticket lookup (source: inference from the contract enum).
- An If-Match value that is not a number counts as stale, in its place in the check order (source: inference from the cancel route).
- Tests create their own tickets and equipment and never change the shared seed rows. So the AC wording about T-1, T-2 and E-302 is proven on own rows with the same starting state; T-3 is only used for refused requests (source: pass 1; CLAUDE.md Tests).
- Needs Reschedule bookings are not touched; that is US-010 (source: pass 1; BR-009).
- History shows the actor's display name beside the actor id. Actors are technicians, so no researcher identity is exposed (source: inference).
- A Researcher who opens /tickets directly sees a "not allowed" message and no ticket data (source: inference).
- The new `ticket_events` table and its grants need THARUN's sign-off as part of the plan approval (source: CLAUDE.md, pass 1).

## Scope

architectural: it adds a table, a database function, a new GET /tickets interface and a new screen. It stays one story by Answer 1.

## Options

### Option A: One database function with a ticket_events table

- Approach: a new additive migration creates `ticket_events` and an `advance_ticket` function that locks the rows, checks closed, version and transition, updates the ticket, writes the event and `activity_log` rows and restores the equipment. A thin route calls it, as `cancel_booking` and `report_fault` do today.
- Trade-offs: the transition rule exists in SQL and in a pure TypeScript function used by the unit tier and the board, so the API tests must cover the SQL side. In return every write is one transaction and safe under parallel requests.
- YAGNI cuts: no backfilled history, no comments, assignment, reopening, filtering UI or drag and drop.

### Option B: Triggers on maintenance_tickets

- Approach: the route runs a conditional update (`where version = ?`) and a database trigger writes the event, the `activity_log` row and the equipment change.
- Trade-offs: less function code, but actor, role, request id and clock time must be stored on the ticket row for the trigger to read; zero updated rows needs a second read to tell 404, TICKET_CLOSED, 412 and INVALID_TRANSITION apart; the logic is hidden and unlike the rest of the repo.
- YAGNI cuts: same as A.

### Option C: No new table, history read from activity_log

- Approach: add from and to status columns to `activity_log`, have the advance function fill them, and build each ticket's history from that log.
- Trade-offs: one table and its grants fewer, but it departs from `data_model.md`, which names `ticket_events`, and ties the board to the audit feed that US-011 reads.
- YAGNI cuts: same as A.

## Recommendation

Chosen: Option A

- A wins: it matches `data_model.md` and the existing route plus RPC pattern, and meets every criterion in one transaction.
- B lost: it spreads the request context into table columns and triggers to save little code.
- C lost: it changes the specified data model and couples ticket history to the audit log.

## Design

### Architecture

Board (`/tickets`) calls GET /tickets and PATCH /tickets/{ticketId}/status. Both routes check the role on the server and use the service client. The PATCH route calls the `advance_ticket` function, which is the only writer of ticket status.

### Components

- Migration (name from `migration_version.py`): `ticket_events` (id, ticket_id referencing `maintenance_tickets` with on delete cascade, from_status, to_status, actor_id, at). RLS on with no policy, nothing for `anon` or `authenticated`, select and insert for `service_role`. Depends on the US-008 migration.
- `advance_ticket(ticket id, target status, actor id, actor role, if-match, now, request id)`: execute granted to `service_role` only. It locks the equipment row and then the ticket row, the same order as `report_fault`, so two parallel resolves cannot both miss that they were the last Critical ticket.
- `utils/ticket-rules.ts`: pure next-status and transition check that also yields the step record (from, to, actor, time). Used by the unit tier and the board; depends on the ticket types only.
- `utils/ticket-service.ts`: lists tickets with history, calls the function and maps its error codes to HTTP; omits `reportedBy` for a technician.
- `app/api/tickets/route.ts` (new GET, optional `status` query, invalid value is 400) and `app/api/tickets/[ticketId]/status/route.ts` (replaces the stub; allow list is Lab Technician only; returns `{ ticket, equipmentStatus }`).
- `app/(private)/tickets/page.tsx` and `components/tickets/`: three columns plus the Resolved list, a history list per card, Advance on open tickets (disabled for Manager and Auditor, none on Resolved). Text labels carry status and severity (NFR-011); times are UTC.
- `utils/routes.ts` and `components/hoc/header.tsx`: the board path and a link shown to the three board roles.

### Data flow

1. The page loads GET /tickets and groups tickets by status.
2. Advance sends PATCH with the next status and an `If-Match` header holding the ticket version.
3. The function updates the ticket (version plus 1, `updated_at` from the injectable clock), inserts the `ticket_events` row and a `ticket.advance` activity row.
4. If the ticket is Critical and now Resolved, no other Critical ticket on that equipment is open and the equipment is Out of Service, it becomes Available (version plus 1) with an `equipment.status_change` activity row.
5. The board reloads the ticket list in place, so the card moves and shows the new step without a page reload.

### Error handling

- 401, 403 FORBIDDEN_ROLE, 428 PRECONDITION_REQUIRED, 400 VALIDATION_ERROR, 404 NOT_FOUND, 409 TICKET_CLOSED, 412 VERSION_MISMATCH and 409 INVALID_TRANSITION, all in the error envelope with `X-Request-Id`. A refused request writes nothing.
- Board: loading, empty and load-error (with Retry) states. On 412 or 409 it says the ticket changed and reloads the list; other failures show an alert and leave the card where it is.

### Testing

- unit: AC-042 (valid steps with actor and time, skipped, backward and repeated steps refused; NFR-008).
- api: AC-042 (saved events and activity rows, 409 on a skip), AC-043 (one and two open Critical tickets), AC-044 (403, TICKET_CLOSED, 412, plus 428 and the Manager and Auditor refusals). The role-guard test drops Lab Manager from PATCH, and its technician case now expects 428 PRECONDITION_REQUIRED instead of 501.
- e2e: AC-045 on a ticket and equipment the test creates.
