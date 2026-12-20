# Implementation report: LAB-3

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | frontend/src/utils/clock.ts, frontend/src/types/availability-type.ts, frontend/src/utils/availability-query.ts | clock, types, query validation |
| T-002 | done | supabase/migrations/20261220172817_us003_bookings.sql | bookings migration written, not applied |
| T-004 | done | frontend/src/utils/supabase/service.ts, frontend/src/utils/availability-service.ts | service-role client, buildSlots, getAvailability with masking |
| T-003 | done | supabase/migrations/20261220172817_us003_bookings.sql | dry run read (one additive migration), applied to LAB-BENCH after user confirmed the CLI prompt |
| T-005 | done | frontend/src/app/api/equipment/[equipmentId]/availability/route.ts | availability route |
| T-006 | done | frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx, frontend/src/components/availability/index.tsx, frontend/src/components/equipment/index.tsx | availability page, slot grid, equipment link |

## Rulings

- T-001: getNow falls back to new Date() only inside clock.ts, the one allowed wall-clock read; invalid X-Test-Now ignored - plan requires an injectable clock - low cost
- T-002: file name 20261220172817_us003_bookings.sql from migration_version.py (tasks.md name is a placeholder) - tool rule - none
- T-002: profiles text key is profiles.user_id, not id; policy uses user_id in (select p.user_id from profiles p where p.auth_user_id = auth.uid()) - matches schema and approval note 1 - none
- T-002: FKs to profiles(user_id) and equipment; seed inserts only rows whose profile exists - avoids apply failure - skipped rows if profiles unseeded, check nine rows landed
- T-004: buildSlots/getAvailability take viewer {userId, role} and now from getNow so the service reads no clock; userId never returned - keeps the clock rule - none
- T-004: display names read from profiles.display_name via service role for Lab Manager/Auditor only - masking rule - a missing service_role select grant on profiles would need a new migration and THARUN sign-off
- T-005: params awaited as a Promise - Next 16 requires it - none
- T-005: 404 check runs before the 422 window check - service lookup detects unknown equipment, as tasks.md orders - none
- T-006: 422 message says 'Choose a date up to <today+14>' not the mockup's between range - API allows past dates - minor copy difference
- T-006: banner appends data.reason after fixed text; mockup role-switch notes and Viewing-as line not built - response has no viewer info - cosmetic only
- T-006: link href uses AUTHENTICATED_PATH.EQUIPMENT plus suffix - routes.ts is outside Files and structure check forbids raw paths - none

## Pre-flight

- T-003 consumes `table bookings`: ok
- T-004 consumes `Availability`: ok
- T-004 consumes `Slot`: ok
- T-004 consumes `getNow`: ok
- T-005 consumes `availabilityQuerySchema`: ok
- T-005 consumes `getAvailability`: ok
- T-005 consumes `getNow`: ok
- T-005 consumes `isInsideBookingWindow`: ok
- T-006 consumes `GET /api/equipment/[equipmentId]/availability`: ok
