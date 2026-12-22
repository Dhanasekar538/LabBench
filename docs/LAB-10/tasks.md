# Tasks: LAB-10

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings.
     Tests (unit, api, e2e) are written by the test-writer and are not listed here.
     The migration is applied from the main thread after `supabase db push --dry-run`; a subagent never applies it. -->

- [ ] T-001 [P] Write the migration that replaces report_fault and create_booking
  - Files: supabase/migrations/20261222110839_us010_out_of_service.sql
  - Covers: AC-046, AC-047
  - Acceptance: Both functions use `create or replace` with unchanged signatures, the same revoke and service_role execute grant repeated word for word, and no DROP, TRUNCATE, DELETE, table, column, index or policy change. `report_fault` locks the equipment row `for update` first; on every Critical report (also when already Out of Service) it locks Confirmed bookings with `start_at > p_now` `for update` ordered by start and booking id, sets NeedsReschedule, adds 1 to `version`, inserts one Refund ledger row (full credits, booking's group, UTC month of the booking start, only when credits > 0) and one `booking.needs_reschedule` activity event with the reporter as actor, and returns the ids as `affectedBookings`. `create_booking` takes the group advisory lock, then reads the equipment row `for share` as its first row lock, so a waiting booking returns EQUIPMENT_UNAVAILABLE. No applied migration is edited.
  - Produces: report_fault.affectedBookings

- [ ] T-002 [P] Map NeedsReschedule to Needs Reschedule in booking responses
  - Files: frontend/src/utils/booking-query.ts, frontend/src/utils/booking-service.ts
  - Covers: AC-048
  - Acceptance: One status mapping in `booking-query.ts` turns the database value NeedsReschedule into `Needs Reschedule` and leaves other statuses unchanged; `GET /bookings` and the replay of `POST /bookings` both use it; role checks are unchanged.
  - Produces: toBookingStatus

- [ ] T-003 (depends: T-001) Pass affectedBookings through the fault service
  - Files: frontend/src/utils/fault-service.ts
  - Covers: AC-046
  - Acceptance: `POST /equipment/{equipmentId}/faults` returns the ids from `report_fault` in `affectedBookings`, an empty list when the function returns none, and the stale US-010 comment is gone.
  - Consumes: report_fault.affectedBookings

- [ ] T-004 (depends: T-002) Show the out-of-service status and Rebook link on My bookings
  - Files: frontend/src/components/bookings/index.tsx
  - Covers: AC-048
  - Acceptance: A Needs Reschedule row shows exactly "Needs reschedule - equipment out of service" and, in the Actions column, a "Rebook" link to `/equipment/{equipmentId}/availability` whose accessible name includes the booking id; the row has no Cancel button; status does not rely on color; the row matches the Needs Reschedule row in docs/LAB-10/mockup.html.
  - Consumes: toBookingStatus
