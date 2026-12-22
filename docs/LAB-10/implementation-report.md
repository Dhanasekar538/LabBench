# Implementation report: LAB-10

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-002 | done | frontend/src/utils/booking-query.ts, frontend/src/utils/booking-service.ts | Added toBookingStatus (NeedsReschedule to Needs Reschedule), used by booking list and create/replay responses |
| T-001 | done | supabase/migrations/20261222110839_us010_out_of_service.sql | Migration replaces report_fault and create_booking; not applied |
| T-003 | done | frontend/src/utils/fault-service.ts | reportFault returns affectedBookings from report_fault; stale comment removed |
| T-004 | done | frontend/src/components/bookings/index.tsx | Out-of-service status text and Rebook link on Needs Reschedule rows |

## Rulings

None.

## Pre-flight

- T-003 consumes `report_fault.affectedBookings`: ok
- T-004 consumes `toBookingStatus`: ok
