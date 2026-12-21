# Implementation report: LAB-5

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | supabase/migrations/20261221102029_us005_booking_ledger.sql | Migration written, not applied |
| T-002 | done | frontend/src/types/booking-type.ts | Booking types added |
| T-007 | done | frontend/src/utils/quote-service.ts | Removed missing-table fallback |
| T-008 | done | frontend/src/utils/routes.ts, frontend/src/components/hoc/header.tsx | BOOKINGS route and header link |
| T-003 | done | frontend/src/utils/booking-rules.ts | Pure validators |
| T-004 | done | frontend/src/utils/booking-query.ts | Zod schema, idempotency key check, request hash |
| T-005 | done | frontend/src/utils/booking-service.ts | createBooking and listMyBookings |
| T-006 | done | frontend/src/app/api/bookings/route.ts | POST and GET bookings route |
| T-009 | done | frontend/src/components/booking/index.tsx | BookingPanel |
| T-011 | done | frontend/src/app/(private)/bookings/page.tsx, frontend/src/components/bookings/index.tsx | My bookings page |
| FIX-001 | done | frontend/src/components/availability/index.tsx, frontend/src/components/booking/index.tsx | Toast moved to availability view; error clears on range change |

## Rulings

- T-001: File name 20261221102029_us005_booking_ledger.sql from migration_version.py - tasks.md name did not exist - later docs must use new name
- T-001: L-14 not in seed CSV so not seeded - seed has L-01..L-13 - none
- T-008: BOOKINGS placed in AUTHENTICATED_PATH; link hidden when signed out - /bookings is private - none
- T-003: Window upper bound inclusive at exactly 14 days - task says reject only over 14 days - none
- T-004: Parsers return {ok,data}|{ok:false,fields} so the route builds the 400 envelope - fits errorResponse - none
- T-005: createBooking takes requestId as 4th arg for activity_log - T-006 must pass it - route breaks if omitted
- T-005: Unknown equipment maps to 404 NOT_FOUND - RPC raises EQUIPMENT_UNAVAILABLE for unknown id but service checks first - none
- T-006: GET mine=true is Researcher-only - task silent on GET roles, matches POST and quote route - a manager cannot list via this route
- T-006: GET without mine=true returns 400 - listing others' bookings not in package - none
- T-011: Equipment column shows equipmentId - Booking type has no name and the API was out of scope - cosmetic
- FIX-001: Toast is fixed-position role=status, auto-hides after 5s - AC-027 wants a toast - none

## Pre-flight

- T-003 consumes `BookingErrorCode`: ok
- T-004 consumes `BookingRequest`: ok
- T-005 consumes `Booking`: ok
- T-005 consumes `BookingRequest`: ok
- T-005 consumes `RPC create_booking`: ok
- T-005 consumes `hashBookingRequest`: ok
- T-006 consumes `checkBookingWindow`: ok
- T-006 consumes `createBooking`: ok
- T-006 consumes `listMyBookings`: ok
- T-006 consumes `parseBookingBody`: ok
- T-006 consumes `requireIdempotencyKey`: ok
- T-006 consumes `validateBookingSlot`: ok
- T-009 consumes `Booking`: ok
- T-009 consumes `POST /api/bookings`: ok
- T-010 consumes `BookingPanel`: ok
- T-011 consumes `BOOKINGS route constant`: ok
- T-011 consumes `GET /api/bookings?mine=true`: ok
