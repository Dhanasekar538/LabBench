# Tasks: LAB-3

<!-- Format is machine-checked by skills/task-breakdown/scripts/check_tasks.py. [P] = safe to run in parallel with siblings.
     Produces/Consumes are optional: name the functions, components, routes or tables a task creates or uses from another task. -->

- [ ] T-001 Add injectable clock, availability types and date query validation
  - Files: frontend/src/utils/clock.ts, frontend/src/types/availability-type.ts, frontend/src/utils/availability-query.ts
  - Covers: AC-012
  - Acceptance: getNow(request) returns the X-Test-Now value outside production and never calls Date.now() or new Date() without an argument elsewhere; the zod date schema rejects missing or malformed dates; isInsideBookingWindow allows today through today+14 UTC (2026-03-16 yes, 2026-03-17 no) and allows past dates
  - Produces: getNow, availabilityQuerySchema, isInsideBookingWindow, SlotState, Slot, Availability
- [ ] T-002 [P] Write the bookings migration SQL file
  - Files: supabase/migrations/20261220000100_us003_bookings.sql
  - Covers: AC-009, AC-010
  - Acceptance: file name comes from migration_version.py next --slug us003_bookings; additive and re-runnable (btree_gist, guarded booking_status enum, create table if not exists, gist exclusion on Confirmed, RLS on, grants, insert on conflict do nothing for BK-1001..BK-1009); no DROP, TRUNCATE or DELETE; policy bookings_select_own maps user_id through profiles (user_id in (select id from public.profiles where auth_user_id = auth.uid())) and never compares user_id to auth.uid(); a researcher selecting from bookings directly sees only their own rows (proved by the API test)
  - Produces: table bookings, policy bookings_select_own
- [ ] T-003 (depends: T-002) DISPATCHER ONLY (migrate step, not an implementer task): dry-run and apply the bookings migration
  - Files: supabase/migrations/20261220000100_us003_bookings.sql
  - Covers: AC-009
  - Acceptance: supabase db push --dry-run is read and shows only the additive statements, then the dispatcher applies it; bookings holds BK-1001..BK-1009; a subagent never runs this
  - Consumes: table bookings
- [ ] T-004 (depends: T-001) Add service-role client and availability service with masking
  - Files: frontend/src/utils/supabase/service.ts, frontend/src/utils/availability-service.ts
  - Covers: AC-009, AC-010, AC-011, AC-012
  - Acceptance: buildSlots gives 24 slots 08:00-20:00 UTC (E-101 on 2026-03-03: 6 booked, 18 free); per slot past wins, then Out of Service gives unavailable with reason EQUIPMENT_OUT_OF_SERVICE, then Confirmed overlap gives booked; start equal to now is not past; bookedBy is "You" for the viewer and the group code for others; display names only for Lab Manager and Auditor; no user id appears in any result; the service client is server-only and reads SUPABASE_SERVICE_ROLE_KEY; getAvailability selects only needed columns and returns null for unknown equipment
  - Consumes: getNow, Slot, Availability
  - Produces: createServiceClient, buildSlots, getAvailability
- [ ] T-005 (depends: T-001, T-004) Add the availability route
  - Files: frontend/src/app/api/equipment/[equipmentId]/availability/route.ts
  - Covers: AC-009, AC-010, AC-011, AC-012
  - Acceptance: order is requireRole for all four roles (401 signed out, returned before the service-role client is created or used; 403), date validation 400 VALIDATION_ERROR, unknown equipment 404 NOT_FOUND, window 422 OUTSIDE_BOOKING_WINDOW, then 200; every response has X-Request-Id and meta.requestId; a researcher response contains no user id or name; the route holds no slot logic and reads time only through getNow
  - Consumes: getNow, availabilityQuerySchema, isInsideBookingWindow, getAvailability
  - Produces: GET /api/equipment/[equipmentId]/availability
- [ ] T-006 (depends: T-005) Add availability page, slot grid and equipment link
  - Files: frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx, frontend/src/components/availability/index.tsx, frontend/src/components/equipment/index.tsx
  - Covers: AC-009, AC-010, AC-011
  - Acceptance: page shows heading, equipment name, date picker defaulting to today UTC; slots are list items named like "10:00 to 10:30, booked by group G-BIO" or "10:00 to 10:30, free" with visible text or icon status; times labelled UTC; red Out of Service banner with text when the response has a reason, none for a fully past date; slots are not interactive; loading, empty and error states; each equipment item links to its availability page
  - Consumes: GET /api/equipment/[equipmentId]/availability
