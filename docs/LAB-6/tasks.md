# Tasks: LAB-6

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings. -->

- [ ] T-001 Add the cancel_booking migration
  - Files: supabase/migrations/20261221131852_us006_cancel_booking.sql
  - Covers: AC-028, AC-029, AC-031, AC-032, AC-033
  - Acceptance: file name comes from `migration_version.py next --slug us006_cancel_booking` (version not typed by hand); only `create or replace function public.cancel_booking(...)` (SECURITY DEFINER, search_path = public, pg_temp), revoke execute from public, anon, authenticated, grant execute to service_role; no DROP, DELETE or TRUNCATE; locks the booking row first, then checks owner, status (Cancelled or NeedsReschedule gives ALREADY_CANCELLED), If-Match version, started; refund full at 24 h or more else floor(credits/2.0); writes bookings update with version+1, a Refund ledger row only when refund > 0, and a booking.cancel activity_log row in one transaction; `supabase db push --dry-run` reads clean (the dispatcher applies it, never a subagent)
  - Produces: cancel_booking function
- [ ] T-002 [P] Add refundFor and booking types
  - Files: frontend/src/utils/quote-pricing.ts, frontend/src/types/booking-type.ts
  - Covers: AC-030
  - Acceptance: `refundFor(cost, startMs, nowMs)` returns full cost at exactly 24 h, Math.floor(cost / 2) otherwise (9 at 24h gives 9, 23h59 gives 4, 6 at 10 h gives 3, 1 under 24 h gives 0); `Booking` has version, cancellable, refundPreview and a `CancelResult` type exists
  - Produces: refundFor, CancelResult, Booking.version, Booking.cancellable, Booking.refundPreview
- [ ] T-003 (depends: T-001, T-002) Add the cancel service
  - Files: frontend/src/utils/cancel-service.ts
  - Covers: AC-028, AC-029, AC-031, AC-032, AC-033
  - Acceptance: `cancelBooking` calls the RPC through the service client and maps errors to 404 NOT_FOUND, 403 FORBIDDEN_NOT_OWNER, 409 ALREADY_CANCELLED, 409 BOOKING_STARTED, 412 VERSION_MISMATCH; unknown errors are rethrown
  - Produces: cancelBooking, CancelServiceError
  - Consumes: cancel_booking function, CancelResult
- [ ] T-004 (depends: T-003) Add the cancel route
  - Files: frontend/src/app/api/bookings/[bookingId]/cancel/route.ts
  - Covers: AC-028, AC-029, AC-031, AC-032, AC-033
  - Acceptance: POST allows Researcher and Lab Manager only (others 403 FORBIDDEN_ROLE), 428 without If-Match, non-numeric If-Match gives 412, time from getNow, 200 returns { booking, refund }, errors use the envelope with X-Request-Id and meta.requestId
  - Produces: POST /api/bookings/{bookingId}/cancel
  - Consumes: cancelBooking, CancelServiceError
- [ ] T-005 [P] (depends: T-002) Return version, cancellable and refundPreview in the bookings list
  - Files: frontend/src/utils/booking-service.ts, frontend/src/app/api/bookings/route.ts
  - Covers: AC-034
  - Acceptance: GET /api/bookings?mine=true returns version, cancellable (Confirmed and start after now) and refundPreview from refundFor using the injectable clock; Needs Reschedule, Cancelled, started and ended rows are not cancellable
  - Consumes: refundFor, Booking.version, Booking.cancellable, Booking.refundPreview
- [ ] T-006 (depends: T-004, T-005) Add Cancel button and confirm dialog on My bookings
  - Files: frontend/src/components/bookings/index.tsx
  - Covers: AC-034
  - Acceptance: Cancel button only when cancellable; dialog (role="dialog", accessible name) says "You will get N credits back" from refundPreview; Confirm posts with If-Match set to the row version; on 200 the row shows Status Cancelled without reload and no Cancel button; on 412 a role="alert" text shows and the list refetches; other errors show a role="alert" message; status is text, times labelled UTC
  - Consumes: POST /api/bookings/{bookingId}/cancel, Booking.cancellable, Booking.refundPreview, Booking.version
