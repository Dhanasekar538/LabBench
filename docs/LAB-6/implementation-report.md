# Implementation report: LAB-6

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | supabase/migrations/20261221131852_us006_cancel_booking.sql | cancel_booking migration written and applied to remote by user instruction (dry run read clean) |
| T-002 | done | frontend/src/utils/quote-pricing.ts, frontend/src/types/booking-type.ts | added refundFor and Booking/CancelResult types |
| T-005 | done | frontend/src/utils/booking-service.ts, frontend/src/app/api/bookings/route.ts | bookings list returns version, cancellable, refundPreview via injectable clock |
| T-003 | done | frontend/src/utils/cancel-service.ts | cancelBooking service with RPC error mapping |
| T-004 | done | frontend/src/app/api/bookings/[bookingId]/cancel/route.ts | POST cancel route with role check, If-Match, envelope |
| T-006 | done | frontend/src/components/bookings/index.tsx | Cancel button and confirm dialog on My bookings |

## Rulings

- T-002: Booking.version/cancellable/refundPreview optional until T-005 - toBooking outside task files - T-005 can tighten
- T-002: CancelResult.refund typed {credits:number} - shape not in plan - T-003/T-004 adjust
- T-005: refundPreview 0 for non-cancellable rows - no value given - UI reads only when cancellable
- T-005: listMyBookings takes now: Date from getNow - keeps wall clock out - other callers must pass it
- T-003: RPC refund int mapped to CancelResult.refund {credits} per T-002 ruling - shape not in plan - adjust if contract differs
- T-004: If-Match accepts bare integer or quoted tag, else 412 - task says non-numeric 412 - costs nothing if wrong
- T-004: Role check before If-Match so forbidden roles get 403 - matches existing POST pattern - missing header from forbidden role shows 403 not 428
- T-006: On 200 row updated in local state (Cancelled, cancellable false, refundPreview 0), no refetch - AC says no reload - row may differ from server until next load
- T-006: Cancel button aria-label is 'Cancel booking <id>' with visible text Cancel - distinct accessible name per row (NFR-011) - tests must look up by that name

## Pre-flight

- T-003 consumes `CancelResult`: ok
- T-003 consumes `cancel_booking function`: ok
- T-004 consumes `CancelServiceError`: ok
- T-004 consumes `cancelBooking`: ok
- T-005 consumes `Booking.cancellable`: ok
- T-005 consumes `Booking.refundPreview`: ok
- T-005 consumes `Booking.version`: ok
- T-005 consumes `refundFor`: ok
- T-006 consumes `Booking.cancellable`: ok
- T-006 consumes `Booking.refundPreview`: ok
- T-006 consumes `Booking.version`: ok
- T-006 consumes `POST /api/bookings/{bookingId}/cancel`: ok
