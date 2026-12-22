# Brainstorm: LAB-8 Report an equipment fault

## Understanding

### Stated

Story US-008: "As a researcher I want to report a fault so that technicians know about it and nobody books broken equipment." Linked requirements FR-008 and NFR-006, depends on US-002.

- AC-039: E-401 is Available, U-07 reports Minor with a description of at least 10 characters: 201, a ticket in status Reported is created, E-401 stays Available.
- AC-040: E-202 is Available, a Critical fault is reported: a ticket is created and E-202 becomes Out of Service in the same transaction.
- AC-041: a 4-character description and severity 'Urgent': 400 VALIDATION_ERROR lists a field error for each; the UI shows 'Describe the fault in at least 10 characters' next to the field.

Answers (all recommended defaults):

- 1a: one story and one PR, tasks ordered so the table and function come first. The migration is additive.
- 2a: only create the ticket and set Out of Service. `affectedBookings` is `[]`. The policy text is shown word for word.
- 2a note (required work): the policy sentence about refunding future bookings is untrue until US-010 ships. List it as a known gap in the PR body and the docs, and put a code comment where `affectedBookings: []` is returned. The spec wording stays, because the spec is the contract.
- 3a: a 'Report fault' button on each equipment card opens a dialog. It is disabled for Auditor.
- 4a: every valid report creates a new ticket. The status stays Out of Service.
- 5a: the description is trimmed before counting. Messages: 'Choose a severity: Minor, Major or Critical' and 'Keep the description to 500 characters or fewer'.

### Assumptions

- Researcher, Lab Manager and Lab Technician may report; Auditor gets 403 FORBIDDEN_ROLE (source: FR-008, BR-013, the existing route stub).
- The response is `{ ticket, equipmentStatus, affectedBookings }` in the usual envelope with status 201 (source: `api_contract.yaml`).
- `ticket` has `ticketId`, `equipmentId`, `reportedBy` (the caller's own id), `severity`, `status`, `description`, `version`, `createdAt`, `updatedAt` (source: `data_model.md` columns, camelCase as in the code).
- An unknown equipment id gives 404 NOT_FOUND (source: the contract's equipment detail route and the cancel route).
- `details.fields` stays a list of field names, as in the bookings routes; `details.messages` adds one sentence per failing field so the broken rule is named (source: code pattern, NFR-006, answer 5a).
- The trimmed description is stored. Length is counted in characters (code points), so the app and the database agree (source: answer 5a and inference).
- A Critical fault raises `equipment.version` by 1 only when the status actually changes, and only then writes a status-change event (source: answer 4a, FR-012, inference).
- The three seed tickets T-1 to T-3 are inserted by the migration with `ON CONFLICT DO NOTHING`, skipping rows whose reporter is not seeded (source: `seed/maintenance_tickets.csv`, the pattern in the US-003 migration).
- `ticket_events` is not created here; ticket steps are US-009 (source: AC-042, answer 1a naming one table and one function).
- After a 201 the dialog closes, a short "Fault reported" status message is shown and the equipment list refreshes (source: inference).
- `create_booking` is not changed. It reads the equipment status without a row lock, so a booking made at the same instant as a Critical report could still be saved. No criterion covers this; raise it with US-010 (source: code).

## Scope

architectural: a new table and database function whose shape US-009 and US-010 will depend on.

## Options

### Option A: one database function `report_fault`, called by the route

- Approach: an additive migration creates `maintenance_tickets` and a `security definer` function `report_fault` that locks the equipment row, inserts the ticket, sets Out of Service for Critical and writes `activity_log`, all in one transaction. The faults route validates the body and calls it through a service, as `cancel_booking` does.
- Trade-offs: some logic lives in SQL and is proven by the API tier, not by unit tests. It gives the same transaction guarantee as booking and cancel, and US-010 can extend the function with flagging and refunds in the same transaction.
- YAGNI cuts: no `ticket_events` table, no ticket list or detail route, no booking changes, no duplicate detection.

### Option B: the route inserts the ticket and database triggers do the side effects

- Approach: the route does a plain insert into `maintenance_tickets`; an `after insert` trigger sets the equipment Out of Service for Critical and writes `activity_log`.
- Trade-offs: atomic with less application code, but the side effects are hidden from the caller, the actor role and request id have to be stored on the ticket row to reach the trigger, and the seed inserts would fire it too.
- YAGNI cuts: the same as Option A.

## Recommendation

Chosen: Option A
It meets AC-039 to AC-041 with the pattern the repo already uses for writes that need one transaction.

- Option B lost: it hides the writes, needs extra columns outside the data model and has no precedent in this repo.

## Design

### Architecture

Equipment card button, then dialog, then `POST /api/equipment/{equipmentId}/faults`, then the fault service, then the `report_fault` function, then `maintenance_tickets`, `equipment` and `activity_log`.

### Components

- Migration (name from `migration_version.py next`): table `maintenance_tickets` with checks on severity, status and description length (10 to 500), foreign keys to `equipment` and `profiles`, `version` default 1. Row level security on, no access for `anon` or `authenticated`, read and write grants for `service_role` only. Function `report_fault`, executable by `service_role` only. Seed tickets. No DROP, TRUNCATE or DELETE, and it can be run twice. The new grants need THARUN's sign-off as part of the plan approval. Depends on `equipment`, `profiles`, `activity_log`.
- Fault validation (`utils`): a pure parser shared by the route and the dialog, holding the three messages. No dependencies beyond `zod`.
- Fault service (`utils`): calls the function, maps its errors to 404, and returns `affectedBookings: []`. A code comment at that line says that flagging and refunds arrive with US-010 and that the fault policy text promises them before then.
- Faults route: replaces the 501 stub; role guard, parse, injectable clock, service, envelope.
- Report fault dialog (`components`): severity choice, description field, the fault policy text word for word from `policies.md`, field errors next to each field. Opened from each equipment card.
- Equipment page: reads the signed-in role (as the credits page does) so the list can disable the button for Auditor.

### Data flow

1. The dialog validates with the shared parser and sends `severity` and `description`.
2. The route checks the role, validates again and passes the caller's profile id, role, the clock time and the request id to the service.
3. The function locks the equipment row, inserts the ticket (`Reported`), writes a `fault.report` event, and for Critical on an Available item sets `Out of Service`, raises the version and writes an `equipment.status_change` event.
4. The route returns 201 with `ticket`, `equipmentStatus` and `affectedBookings: []`.

### Error handling

- 401 and 403 from the role guard, before the body is read.
- 400 VALIDATION_ERROR with `details.fields` naming every failing field (`severity`, `description`); unreadable JSON is treated the same way. Nothing is written.
- 404 NOT_FOUND for unknown equipment. Nothing is written.
- 500 INTERNAL_ERROR otherwise, logged with the request id only; the transaction rolls back as a whole.
- The dialog keeps the typed values and shows the server message if the request fails.

Known gap, to be listed in the PR body and the docs: the fault form says "Critical faults take the instrument offline and refund future bookings." Until US-010 ships, a Critical fault takes the instrument offline but flags and refunds no booking.

### Testing

- Unit: the parser boundaries (9, 10, 500, 501 characters, surrounding spaces, unknown severity) and the dialog and card markup, including the disabled Auditor button (AC-041).
- API: AC-039 (201, ticket saved as Reported, status still Available, event written), AC-040 (ticket and Out of Service together, both events, `affectedBookings` empty, repeat report creates a second ticket), AC-041 (400 listing both fields, nothing saved), 404, and the role matrix. The existing role-guard test expects 501 for this route and changes to 400.
- E2E: AC-041 exact text next to the description field.
- Test data: tests create their own equipment (`E-US008-nn`) instead of changing E-401 or E-202, keep the AC's starting state, and delete their rows afterwards. The existing equipment list tests compare the whole list to the eight seed ids, so they must ignore other stories' rows to stay correct while these rows exist.
