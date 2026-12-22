# Plan: LAB-10 Be protected when equipment goes out of service

## Goal

When a Critical fault takes equipment out of service, every researcher's future Confirmed booking on it is flagged Needs Reschedule and refunded in full in the same transaction, and My bookings tells them why and links to where they can rebook (US-010, FR-010, FR-012, BR-009).

## Scope

In: flag, refund and log future Confirmed bookings on a Critical fault; fill `affectedBookings`; close the same-instant booking gap by locking the equipment row; show the status text and the "Rebook" link on My bookings.

Out: cancelling a Needs Reschedule booking (not specified in the package; it stays without a Cancel button and the API keeps returning 409 ALREADY_CANCELLED), backfill for older Critical faults, restoring flagged bookings (BR-009 forbids it), notifications, a reschedule wizard, new endpoints.

## Facts (recorded to state.json)

has_ui: true · has_schema: true · has_phi: false · has_figma: false · tiers_not_applicable: none

- has_ui: My bookings gets a new status text and link.
- has_schema: a migration replaces two database functions. No table, column, index, grant or policy changes.
- has_phi: the data is synthetic lab booking data with no health data (NFR-001).
- has_figma: the ticket has no Figma link.
- tiers: unit, api and e2e all apply.

## Approach

Follows Option A of brainstorm.md (extend the existing functions).

1. Create the migration that replaces `report_fault` and `create_booking`. Its file name comes from the version script (see Data / API changes, Migration file name); the version is never typed. Both functions use `create or replace` with unchanged signatures.
2. In `report_fault`, keep the equipment row lock (`for update`) as the first row lock. For every Critical report, also when the equipment is already Out of Service, lock the Confirmed bookings on the equipment with `start_at > p_now` (`for update`, ordered by start and booking id). For each one set NeedsReschedule, add 1 to `version`, insert a Refund ledger row (full credits, booking's group, UTC month of the booking start, only when credits are above 0) and insert one `booking.needs_reschedule` activity event with the reporter as actor. Return the ids as `affectedBookings`.
3. In `create_booking`, read the equipment row `for share`. It is the first row lock in this function too (after the group advisory lock), so a booking that waits behind a fault report sees Out of Service and returns EQUIPMENT_UNAVAILABLE.
4. Pass the ids through in `frontend/src/utils/fault-service.ts` (empty list when the function returns none) and remove the stale US-010 comment.
5. Add one status mapping (NeedsReschedule to Needs Reschedule) in `frontend/src/utils/booking-query.ts` and use it in `frontend/src/utils/booking-service.ts` for the booking list and the create replay response.
6. In `frontend/src/components/bookings/index.tsx`, a Needs Reschedule row shows the status text "Needs reschedule - equipment out of service" and, in the Actions column, a "Rebook" link to `/equipment/{equipmentId}/availability` (accessible name includes the booking id). No Cancel button.
7. Write the tests: `frontend/tests/unit/out-of-service.test.ts`, `frontend/tests/api/out-of-service.api.test.ts` and `frontend/playwright_tests/e2e/LAB-10.spec.ts`.

### Lock order

| Function | Order |
| --- | --- |
| `create_booking` | group advisory lock, then equipment row (`for share`) |
| `report_fault` | equipment row (`for update`), then booking rows (`for update`) |
| `advance_ticket` (unchanged) | equipment row (`for update`), then ticket row |
| `cancel_booking` (unchanged) | booking row only |

The equipment row is the first row lock wherever it is taken. `report_fault` never takes the group advisory lock and `cancel_booking` never locks the equipment row, so no lock cycle can form. `for share` lets different groups book the same equipment side by side.

## Data / API changes

- Tables: none changed. `bookings` rows move to NeedsReschedule (the enum value already exists); new rows go to `credit_ledger` and `activity_log`.
- Database functions: `report_fault` returns an extra key `affectedBookings`; `create_booking` takes a row lock on `equipment`.
- API: `POST /equipment/{equipmentId}/faults` now fills `affectedBookings` (already in api_contract.yaml). `GET /bookings` and the replay of `POST /bookings` return `Needs Reschedule`. No route changes its role checks.
- Grants and RLS: no new grant and no policy change. The migration repeats the existing revoke and service_role execute grant of the two functions word for word, as the earlier migrations do, so it can be run twice. No new THARUN sign-off item arises; plan approval covers this statement.
- Destructive statements: none (no DROP, TRUNCATE or DELETE). Replacing the two function bodies overwrites the applied definitions; rolling back would take a new migration.
- Migration file name: `python "${CLAUDE_PLUGIN_ROOT}/skills/supabase-migrations/scripts/migration_version.py" next --slug us010_out_of_service`; the file goes in the supabase migrations folder.
- Apply: `supabase db push --dry-run`, read it, then apply from the main thread (a subagent never applies). Applied migrations are not edited.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-046 | Steps 2 and 4: flag, Refund per booking, one event per booking, only Confirmed rows are selected so a repeat call refunds nothing | api: statuses, version, ledger rows, events, returned ids, repeat call; parallel tests. unit: `affectedBookings` pass-through |
| AC-047 | Step 2: only `start_at > p_now` is selected | api: running booking stays Confirmed with no Refund; booking starting exactly at now stays Confirmed |
| AC-048 | Steps 5 and 6; `advance_ticket` never touches bookings | e2e: exact text, Rebook link target, no Cancel button, still flagged after the ticket is resolved. unit: status mapping |

Test rows and rules:

- Own rows only (`E-US010-nn`, `BK-US010-nn` and their ledger rows), removed afterwards. Seed E-202 and BK-1007 to BK-1009 are never changed.
- Own bookings use G-CHEM and U-03 as in the ACs, dated in a month no other test reads, so the March ledger assertions of earlier stories are not disturbed.
- Every title carries `[TC-nnn][AC-nnn]`; the clock is fixed at 2026-03-02T08:00:00Z.
- Parallel tests, repeated several times: (a) `POST /bookings` against a Critical report: no future Confirmed booking is left on the Out of Service equipment, and every Debit of a flagged booking has exactly one Refund; (b) booking, Critical report and ticket resolve together: no 500 (no deadlock); (c) cancel against a Critical report: exactly one Refund.

## Risks and open questions

Assumptions carried from brainstorm.md (user answered "defaults" plus two notes):

- Rebook goes to the equipment's availability page.
- Every Critical report flags, even if the equipment is already Out of Service. Cancelled and already flagged bookings are skipped.
- A booking that starts exactly at the report time counts as started and is not changed.
- The refund is the full booking credits to the booking's group for the month of the booking start.
- Older Critical faults are not backfilled.
- The activity event records the reporter and their role, with action `booking.needs_reschedule`. Its time uses the column default, as `booking.create` and `booking.cancel` do.
- `advance_ticket` does not change.

Risks:

- A parallel test cannot force one interleaving, so it is repeated; the row locks give the guarantee.
- A very large number of future bookings makes `report_fault` hold the equipment lock longer. At lab scale this is accepted.
- Open questions: none.
