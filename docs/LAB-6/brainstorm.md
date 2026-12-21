# Brainstorm: LAB-6 Cancel a booking and get a refund

## Understanding

### Stated

Story US-006: a researcher cancels a booking and gets credits back by policy (FR-006, FR-014, NFR-008).

- AC-028 (API): owner cancels BK-1001 (26 h away, cost 36): status Cancelled, Refund ledger row +36, G-BIO balance +36, activity event.
- AC-029 (API): BK-1004 (10 h away, cost 6): refund 3 (50% rounded down).
- AC-030 (Unit): exactly 24 h away and cost 9 gives the full 9; at 23h59 it gives 4.
- AC-031 (API): BK-1009 (in progress) and BK-1005 (ended): 409 BOOKING_STARTED, no ledger row.
- AC-032 (API): U-02 (same group, not owner) gets 403 FORBIDDEN_NOT_OWNER; the Lab Manager succeeds.
- AC-033 (API): no If-Match gives 428 PRECONDITION_REQUIRED; stale gives 412 VERSION_MISMATCH; current gives 200; a second cancel gives 409 ALREADY_CANCELLED with no second refund.
- AC-034 (E2E): My bookings shows a dialog "You will get 36 credits back" (or the 50% amount); confirming updates the row to Cancelled without a reload.

Answers from the user (pass 1 defaults and pass 2):
- The refund Ledger period is the booking start month.
- The Lab Manager cancels through the API only; there is no manager UI button.
- A 412 shows a text alert (role=alert) and refreshes the list.
- Add a `cancel_booking` migration (Option B). It must be additive and repeatable (CREATE OR REPLACE FUNCTION; no DROP, DELETE or TRUNCATE). It is SECURITY DEFINER with `search_path = public, pg_temp`. EXECUTE is revoked from public, anon and authenticated and granted to service_role only; THARUN signs off these grants on exactly these conditions. Inside the function: lock the booking row (or the group's ledger rows) first, check If-Match against the version, refuse a second cancel with no second refund, and compute the refund with the same rounding as the pricing code. An applied migration is never edited.
- A Needs Reschedule booking returns 409 ALREADY_CANCELLED (existing code, no new code) and shows no Cancel button. This is an open decision (CLAUDE.md soft spot) and is recorded in the plan and the PR.
- Refund rounding reuses the existing pricing rounding module, not a new copy elsewhere.
- Tests create their own G-US006-xx, U-US006-nn and BK-US006-nn rows, delete only their own, and never edit shared seed rows.

### Assumptions

- The refund rule is 100% when start minus now is 24 h or more, else 50% rounded down (source: AC-028 to AC-030). "Same rounding as the pricing code" is read as: the refund helper lives next to `priceSlots` in `frontend/src/utils/quote-pricing.ts` (the one rounding home), and the SQL function mirrors it (source: inference from the answer). The pricing code rounds up on the quote; the ACs fix the refund as rounded down, so the refund helper uses floor. The ACs win on direction (source: AC-029, AC-030).
- "Now" comes from the injectable clock (`utils/clock.ts`), passed into the function as a parameter; the SQL function never reads the wall clock (source: CLAUDE.md rule 6).
- Version is a booking column read from the row and sent as If-Match (source: AC-033). It is bumped on cancel; the migration checks that the column exists and the plan confirms it.
- The Refund ledger row is written against the booking's group (not the user) and activity_log gets a `booking.cancel` event in the same transaction (source: CLAUDE.md rules 2 and 4).
- Balance is derived from credit_ledger; no balance column is updated (source: CLAUDE.md).
- Only the owner or a Lab Manager may cancel; the server checks the role (source: AC-032, NFR-005).
- Responses show the group code only to other researchers (source: CLAUDE.md rule 3).
- The cancel route follows the existing handler pattern: envelope, X-Request-Id, service-role client (source: `app/api/bookings/route.ts`).

## Scope

architectural: it adds a new database function with grants, a new mutating route, a refund policy that other code reads, and a new dialog flow in the UI. It is one ticket and one subsystem (cancellation), so no split is needed.

## Options

### Option A: Cancel in the route handler with several queries

- Approach: `PATCH/POST /api/bookings/[id]/cancel` reads the booking, checks rules, then runs three separate Supabase calls (update booking, insert ledger, insert activity_log).
- Trade-offs: no migration and no new grants. But the three writes are not atomic: a refund could be written without the cancel, or the reverse; a concurrent double cancel can refund twice. It breaks CLAUDE.md rule 2 (same transaction).
- YAGNI cuts: no function, no locking.

### Option B: `cancel_booking` SQL function called with the service role

- Approach: a new migration defines `cancel_booking(...)` (SECURITY DEFINER, `search_path = public, pg_temp`, EXECUTE only to service_role). It locks the booking row (FOR UPDATE), checks the version and status, computes the refund, updates the booking, inserts the Refund ledger row and the activity_log row, and returns the result. The route checks the role and ownership, maps errors to the envelope, and calls the function. The same pattern as `create_booking`.
- Trade-offs: atomic and safe under parallel cancels (the second one gets ALREADY_CANCELLED with no second refund). Costs a migration and a grants sign-off, and the rounding rule exists in TS and SQL (kept in sync by a unit test and an API test with the same numbers).
- YAGNI cuts: no manager UI button, no partial refunds, no new error codes, no new tables.

### Option C: Optimistic update with a compensating step

- Approach: the route updates the booking with `WHERE version = ...`, then inserts ledger and log rows, and undoes the update if an insert fails.
- Trade-offs: no migration, but a failed rollback leaves inconsistent data, and there is a window where a booking is cancelled with no refund. More code than B for weaker guarantees.
- YAGNI cuts: none of note.

## Recommendation

Chosen: Option B

It is the only option that makes cancel, refund and activity event succeed or fail together and safely refuses a second refund; it matches how `create_booking` already works, and the user chose it.
- Option A lost: non-atomic writes and a double-refund risk.
- Option C lost: compensating steps are fragile and still leave a window of inconsistency.

## Design

### Architecture

Browser (My bookings, Cancel dialog) calls `POST /api/bookings/[id]/cancel` with the booking version in If-Match. The route checks the session and role, loads the booking owner, and calls the `cancel_booking` RPC with the service-role client and the injected "now". The function does all writes in one transaction. The pure refund helper in `quote-pricing.ts` (floor of 50%) is used by the UI for the dialog text and mirrored in SQL.

### Components

- Migration `supabase/migrations/NEXT_us006_cancel_booking.sql`: `CREATE OR REPLACE FUNCTION cancel_booking`; REVOKE from public, anon, authenticated; GRANT to service_role. Additive and repeatable. Depends on bookings, credit_ledger, activity_log.
- `utils/quote-pricing.ts`: add `refundFor(cost, startMs, nowMs)`: full at 24 h or more, else floor(cost / 2). Pure, no clock. Used by the UI and tests.
- `utils/booking-service.ts` (or a new `cancel-service.ts`): validates and calls the RPC, maps database errors to codes.
- `app/api/bookings/[bookingId]/cancel/route.ts`: role and ownership check, If-Match parse (428 when missing), envelope, request id.
- `components/bookings/index.tsx`: Cancel button (hidden for started, ended, Cancelled and Needs Reschedule bookings), confirm dialog with the refund text, row update without reload, `role=alert` on 412 plus list refresh.
- Tests: unit for the refund helper; API for AC-028 to AC-033; e2e for AC-034. Test data: G-US006-xx, U-US006-nn, BK-US006-nn.

### Data flow

Click Cancel, dialog shows the refund from `refundFor`, Confirm sends POST with If-Match. Route: 428 if the header is missing; 403 if not the owner or manager; RPC locks the row, then 412 if the version differs, 409 ALREADY_CANCELLED if the status is Cancelled or Needs Reschedule, 409 BOOKING_STARTED if start is not after now; else it sets Cancelled, bumps the version, writes the Refund row (period = start month) and the activity event, and returns the refund. The UI updates the row.

### Error handling

428 PRECONDITION_REQUIRED, 412 VERSION_MISMATCH, 403 FORBIDDEN_NOT_OWNER, 404 for an unknown booking, 409 BOOKING_STARTED, 409 ALREADY_CANCELLED (also for Needs Reschedule; open decision). All use the api_contract envelope with X-Request-Id. A database failure rolls everything back and returns 500 with no partial data.

### Testing

- Unit: AC-030 (24 h boundary, 23h59 gives 4, cost 9).
- API: AC-028, AC-029, AC-031, AC-032, AC-033, including a real parallel double cancel that gives exactly one refund; checks on ledger rows, balance and activity events using only our own rows.
- E2E: AC-034 (dialog text, row updates without reload, 412 alert).
