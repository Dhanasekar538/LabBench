# Brainstorm: LAB-10 Be protected when equipment goes out of service

<!-- Machine-checked by skills/brainstorming/scripts/check_brainstorm.py. Replace every line; leave no placeholders. -->

## Understanding

### Stated

Story US-010 (FR-010, FR-012; BR-009): a researcher wants future bookings on broken equipment flagged and refunded automatically, so that they can rebook elsewhere.

- AC-046: a Critical fault on E-202 turns the future Confirmed bookings BK-1007 and BK-1008 (30 credits each) into Needs Reschedule, writes a +30 Refund per booking to G-CHEM and one activity event per booking; repeating the call does not refund twice.
- AC-047: BK-1009, running at the time of the report, stays Confirmed and is not refunded.
- AC-048: after the fault, U-03's My bookings shows "Needs reschedule - equipment out of service" with a "Rebook" link for the two flagged bookings; resolving the ticket does not turn them back into Confirmed.

Answers from the user ("defaults", plus two notes):

- The Rebook link goes to the equipment's availability page, `/equipment/{id}/availability`.
- Cancelling a Needs Reschedule booking is out of scope. Current behaviour stays: no Cancel button, and the API returns 409 ALREADY_CANCELLED.
- The same-instant booking gap from LAB-8 is fixed here: `create_booking` locks the equipment row, both functions take the equipment row lock in the same order, and a parallel test proves it.
- Older Critical faults are not backfilled; only new reports flag and refund.

### Assumptions

- Flagging and refunding happen inside `report_fault`, in the same transaction as the ticket, and fill `affectedBookings` (source: pass 1 assumption not corrected; CLAUDE.md code rules 2 and 4; api_contract.yaml).
- Every Critical report flags all Confirmed bookings on that equipment with a start strictly after the injectable-clock time, even if the equipment is already Out of Service. Cancelled and already flagged bookings are skipped (source: pass 1 assumption; BR-009 "start after now").
- A booking that starts exactly at the report time counts as started and is not changed (source: BR-009; `cancel_booking` uses the same rule).
- The refund is the full booking credits, to the booking's group, for the UTC month of the booking start (source: pass 1 assumption; `cancel_booking`).
- The database value `NeedsReschedule` is shown and returned as `Needs Reschedule` (source: code, `booking-service.ts` passes the raw value through today).
- The activity event per booking records the reporter and their role as actor, with action `booking.needs_reschedule` (source: inference from the `booking.cancel` pattern).
- `advance_ticket` does not change: it never touches bookings (source: code).
- No new table, grant or RLS policy, and no DROP, TRUNCATE or DELETE statement. The migration only replaces two functions (source: code; pass 1 assumption).
- Tests recreate the AC scenarios with their own US010 rows and never change seed rows E-202 or BK-1007 to BK-1009 (source: CLAUDE.md, Tests).

Out of scope: cancelling a Needs Reschedule booking (not specified in the package), backfill for older Critical faults, and restoring flagged bookings (BR-009 forbids it).

## Scope

architectural, because it changes the behaviour and locking protocol of two database functions that the booking, fault and ticket flows depend on.

## Options

### Option A: extend the existing functions

- Approach: a new migration replaces `report_fault` (flag, refund and log the future bookings when severity is Critical; return their ids) and `create_booking` (read the equipment row with `for share`). `fault-service.ts` passes the ids through, `booking-service.ts` maps the status, and My bookings adds the text and the Rebook link.
- Trade-offs: one transaction and the smallest change; idempotent because only Confirmed rows are selected. Costs a full `create or replace` of two functions, and `report_fault` grows.
- YAGNI cuts: no notification, no backfill, no reschedule wizard, no new endpoint.

### Option B: trigger on the equipment status change

- Approach: an `after update` trigger on `equipment` flags and refunds bookings when the status becomes Out of Service; `create_booking` locks the row as in Option A.
- Trade-offs: covers any future path that changes the status. But it does not fire for a second Critical report on equipment already Out of Service, needs actor, request id and clock time passed through session settings, and hides ledger writes from the function that reports them.
- YAGNI cuts: no notification, no backfill.

### Option C: separate RPC called after the report

- Approach: a new function `flag_bookings_for_equipment`, called by `fault-service.ts` after `report_fault` returns.
- Trade-offs: keeps `report_fault` unchanged. But it runs in a second transaction, so a failure leaves equipment Out of Service with unrefunded Confirmed bookings, and it adds a function and a grant.
- YAGNI cuts: no retry job or queue.

## Recommendation

Chosen: Option A

It meets all three criteria in one transaction with no new database object. Option B lost because a status trigger misses reports on already broken equipment and loses the request context. Option C lost because two transactions can leave refunds unpaid.

## Design

### Architecture

The database functions stay the only writers. `report_fault` gains the flag-and-refund step; `create_booking` gains a lock on the equipment row. Both keep their signatures, so existing grants stay. No route changes its role checks.

Lock order, the same everywhere:

1. Group advisory lock (`create_booking` only).
2. Equipment row: `for share` in `create_booking`, `for update` in `report_fault` (and already in `advance_ticket`). It is the first row lock in each function.
3. Booking rows (`report_fault`, `for update`) or ticket row (`advance_ticket`).

`report_fault` never takes the group advisory lock and `cancel_booking` never locks the equipment row, so no cycle can form. `for share` lets bookings by different groups on the same equipment run side by side while still waiting for a fault report; `create_booking` never updates the equipment row, so it never upgrades the lock.

### Components

- `report_fault` (new migration): after saving the ticket, for Critical, selects Confirmed bookings on the equipment with `start_at > p_now` for update; for each sets `NeedsReschedule`, bumps `version`, inserts a Refund ledger row (when credits are above 0) and an activity event; returns `affectedBookings`. Depends on the bookings, credit_ledger and activity_log tables.
- `create_booking` (same migration): the equipment status read becomes `for share`, so it sees the status committed by a report it waited for.
- `frontend/src/utils/fault-service.ts`: returns the ids from the function instead of `[]` and drops the stale US-010 comment.
- `frontend/src/utils/booking-service.ts`: one mapping from `NeedsReschedule` to `Needs Reschedule`, used by the list and by the create replay response.
- `frontend/src/components/bookings/index.tsx`: for a Needs Reschedule row, the status reads "Needs reschedule - equipment out of service" and a "Rebook" link goes to `/equipment/{id}/availability`. Status is text, not color only (NFR-011).

### Data flow

Critical report, then one transaction (equipment lock, ticket, equipment status, bookings, ledger, activity), then the response with `affectedBookings`. My bookings then reads the new status. Availability and the overlap constraint already count Confirmed bookings only, so flagged slots are free again once the equipment returns to Available. Resolving the ticket changes the equipment status only.

### Error handling

Any failure inside `report_fault` rolls back the ticket, status, bookings, refunds and events together. A booking that waits behind a Critical report gets EQUIPMENT_UNAVAILABLE and writes nothing. A booking that commits first is seen by the report and refunded. A cancel that runs at the same time is serialised on the booking row: the booking is refunded once, by whichever commits first. A repeat report finds no Confirmed future booking and refunds nothing.

### Testing

- unit: status mapping and `affectedBookings` pass-through (supports AC-046 and AC-048).
- api: AC-046 (statuses, ledger rows, events, repeat report, returned ids) and AC-047 (running booking, and the exact start-equals-now boundary). A parallel test fires `create_booking` and a Critical report together, repeatedly, and asserts that no future Confirmed booking is left on the Out of Service equipment and that every Debit on a flagged booking has exactly one Refund.
- e2e: AC-048 (text, Rebook link target, still flagged after the ticket is resolved).
