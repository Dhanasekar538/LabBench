# Plan: LAB-3 See equipment availability for a day

## Goal

A researcher (and Lab Manager, Lab Technician, Auditor) opens an instrument and sees a day view of 24 half-hour slots from 08:00 to 20:00 UTC showing which are free, booked, past or unavailable, so they can tell when the instrument is free. Booker identity is masked on the server: other groups show group code only, the viewer's own booking shows "You", and only Lab Manager and Auditor see booker names.

## Scope

In: `GET /equipment/{equipmentId}/availability?date=YYYY-MM-DD` (US-003, FR-003, NFR-003, NFR-011); an availability page with a slot grid, date picker and red Out of Service banner; the injectable clock helper; a service-role Supabase client for server-side reads; the `bookings` table with RLS and the seed bookings the ACs rely on (additive migration, see below).
Out: selecting a free slot to start a booking and the 1-hour lead time (US-005); booking create, cancel and quote; caching; multi-day range; activity_log (reads are not logged); a next-free-slot field in `GET /equipment` (not in the package).

## Facts (recorded to state.json)

has_ui: true (new availability page and slot grid) · has_schema: true (the `bookings` table does not exist in `supabase/migrations/` yet; this story adds it with the seed rows BK-1001..BK-1009) · has_phi: false (synthetic lab data, not a PHI project) · has_figma: false (no Figma link on the ticket) · tiers_not_applicable: none (unit, api and e2e all apply)

## Approach

Follows Option A of brainstorm.md: server-computed slots in a pure service, a thin route, a client grid. Brainstorm assumptions and the user's answers (Q1a to Q5a) are carried in.

1. Clock: create `frontend/src/utils/clock.ts`. `getNow(request)` returns the `X-Test-Now` header value when `NODE_ENV` is not `production`, otherwise the current time. It is the only place that reads the wall clock (rule 6, NFR-012). Tests use the fixed clock 2026-03-02T08:00:00Z.
2. Query validation: create `frontend/src/utils/availability-query.ts` with a zod schema for `date` (required, `YYYY-MM-DD`, a real calendar date) and a `isInsideBookingWindow(date, now)` helper: allowed from today (UTC) through today plus 14 calendar days; past dates are allowed. Missing or malformed gives 400 VALIDATION_ERROR; beyond the window gives 422 OUTSIDE_BOOKING_WINDOW.
3. Types: create `frontend/src/types/availability-type.ts` (`SlotState` free | booked | past | unavailable, `Slot` { start, end, state, bookedBy?, reason? }, `Availability` { equipmentId, date, slots, reason? }).
4. Migration: create `supabase/migrations/20261220000100_us003_bookings.sql`. The real file name comes from `migration_version.py next --slug us003_bookings` at implementation time. It is additive and re-runnable: `create extension if not exists btree_gist`, a `booking_status` enum guarded by a DO block, `create table if not exists public.bookings` with the columns in data_model.md (`user_id` and `group_id` plain text, no foreign key to profiles so the seed does not depend on profile row order; `equipment_id` references `equipment`), the gist exclusion constraint on Confirmed bookings, `end_at > start_at`, the unique (`user_id`, `idempotency_key`) index, RLS enabled, policy `bookings_select_own` for authenticated (own rows only), `grant select` to authenticated and `grant select, insert, update, delete` to service_role, and `insert ... on conflict do nothing` for BK-1001..BK-1009 from the seed CSV. No DROP, TRUNCATE or DELETE. A subagent never applies it; the dispatcher runs `supabase db push --dry-run`, reads it, then applies it.
5. Service client: create `frontend/src/utils/supabase/service.ts` with a server-only client using `SUPABASE_SERVICE_ROLE_KEY` (never exposed to the browser). The availability service needs every Confirmed booking for the equipment and day, which the researcher RLS policy hides; names and ids are masked in code instead.
6. Service: create `frontend/src/utils/availability-service.ts`. `buildSlots({ date, now, equipmentStatus, bookings, viewer })` is pure: 24 slots 08:00 to 20:00 UTC; per slot, in order: start before now gives `past` (no reason); else equipment Out of Service gives `unavailable` with reason EQUIPMENT_OUT_OF_SERVICE; else a Confirmed booking with start < slot end and end > slot start gives `booked`; else `free`. `bookedBy` is "You" when the booking's user is the viewer, the group code otherwise, and for Lab Manager and Auditor the booker display name is added. No user id is ever in the response. `getAvailability(equipmentId, date, now, viewer)` reads the equipment row (status), returns null for unknown equipment, reads only the needed booking columns for that day (status Confirmed only; Cancelled and NeedsReschedule are not booked), reads `profiles.display_name` only for managers and auditors, then calls `buildSlots`.
7. Route: create `frontend/src/app/api/equipment/[equipmentId]/availability/route.ts` (GET). Order: `requireRole` for all four roles (401/403), validate date (400 VALIDATION_ERROR), equipment lookup (404 NOT_FOUND), booking window (422 OUTSIDE_BOOKING_WINDOW), then 200 through `successResponse`. Every response carries `X-Request-Id` and `meta.requestId` via `api-envelope.ts`. The route holds no slot logic.
8. UI: create `frontend/src/app/(private)/equipment/[equipmentId]/availability/page.tsx` (heading, equipment name, date picker defaulting to today UTC) and `frontend/src/components/availability/index.tsx` (client component that fetches the route, renders the slot grid, loading, empty and error states). Each slot is a list item with an accessible name such as "10:00 to 10:30, booked by group G-BIO" and a visible text or icon status (not colour alone); free slots are "10:00 to 10:30, free". All times are labelled "UTC". When the response carries the reason, a red banner with the text "Out of Service" explains it and no slot is selectable (slots are not interactive in this story at all). A fully past date shows no banner. Add a link from `frontend/src/components/equipment/index.tsx` to the page for each item (modify).
9. Tests (titles carry `[TC-nnn][AC-nnn]`): unit `frontend/tests/unit/availability-service.test.ts` and `frontend/tests/unit/availability-query.test.ts`; API `frontend/tests/api/availability.api.test.ts`; e2e `frontend/playwright_tests/e2e/LAB-3.spec.ts`. Rows a test creates use ids `BK-US003-01`, `BK-US003-02` and are removed by the test; seed rows are read-only.

## Data / API changes

- New table `bookings` (migration above, additive). New permissions: RLS policy `bookings_select_own`, `grant select` to authenticated, full grants to service_role. Per CLAUDE.md these need THARUN's sign-off, asked at plan approval (see open questions).
- New endpoint `GET /equipment/{equipmentId}/availability?date=` returning `{ data: { equipmentId, date, reason?, slots: [{ start, end, state, bookedBy?, reason? }] }, meta: { requestId } }`. Errors: 400 VALIDATION_ERROR, 401, 403, 404 NOT_FOUND, 422 OUTSIDE_BOOKING_WINDOW. The api_contract.yaml lists only 200 and 422 for this path; 400 and 404 follow the user's corrections and the shared envelope.
- New env var `SUPABASE_SERVICE_ROLE_KEY` (server only, value not committed).

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-009 | `buildSlots` returns 24 slots 08:00 to 20:00 UTC; overlap with BK-1001 (10:00-12:00) and BK-1002 (14:00-15:00) gives 6 booked, 18 free | unit (builder, overlap boundaries, Cancelled and NeedsReschedule not booked) and api: [TC-009][AC-009] E-101 on 2026-03-03 |
| AC-010 | Server masking: group code for others, "You" for own (U-02 sees BK-1002 as "You", BK-1001 as G-BIO), names only for Lab Manager and Auditor, no user id in any response | unit (masking per role) and e2e: [TC-010][AC-010] U-02 and Lab Manager U-04 on E-101 2026-03-03, asserts exact text and that "Rina Shah" is absent for U-02 |
| AC-011 | Out of Service (E-302) gives every non-past slot `unavailable` with reason EQUIPMENT_OUT_OF_SERVICE; page shows red text banner and no selectable slot | unit (precedence with past), api: [TC-011][AC-011] E-302 on a bookable date, e2e: banner text and no selectable slot |
| AC-012 | Window check: 2026-03-17 (15 days ahead of 2026-03-02) gives 422 OUTSIDE_BOOKING_WINDOW; 2026-03-16 is allowed; past date 2026-02-27 gives 24 `past` slots; start equal to now is not past | unit (window boundary, start equals now 08:00) and api: [TC-012][AC-012] 422, last allowed day, past date; also 400 for missing or malformed date and 404 for unknown equipment |

NFR-011 (accessible names, non-colour status) is checked in the e2e spec with role and name queries and an axe scan.

## Risks and open questions

- Assumptions carried from the brainstorm: slots 08:00 to 20:00 UTC in 30-minute steps; a booking covers a slot on overlap; only Confirmed bookings make a slot booked; reads write no activity_log; no next-free-slot work; slot selection is out of scope (US-005); the 1-hour lead time is enforced by US-005, not this view.
- Sign-off for THARUN at plan approval: new table `bookings` with RLS policy and grants (authenticated select own, service_role full). Alternative considered and rejected: an RLS policy letting every authenticated user read all Confirmed bookings, which would expose user ids through direct PostgREST calls.
- The brainstorm assumed no migration; reading the code showed the `bookings` table does not exist yet, so this plan adds it. If US-005 is planned in parallel it must reuse the same table (`create table if not exists`).
- `bookings.user_id` and `group_id` have no foreign key to `profiles` so the seed cannot fail on profile order; US-005 may add one later.
- Past dates have no lower bound (the package states none).
- Playwright and API tests need the service-role key and `SEED_USER_PASSWORD` in the environment; if missing the specs skip, as LAB-2 does.

## Approval notes

Added by the approving user with the plan approval. Both are binding on implementation.

1. The `bookings_select_own` policy must map the signed-in user to the profile id. `bookings.user_id` is the text id ("U-02"); the signed-in user is `profiles.auth_user_id` (a uuid). Comparing `bookings.user_id` to `auth.uid()` would match nothing and "You" would never show. The policy therefore uses `user_id in (select id from public.profiles where auth_user_id = auth.uid())`. A test must prove that a researcher reading `bookings` directly sees only their own rows.
2. The availability route uses the service-role client, which ignores row security. The route checks session and role first and returns 401 before touching that client when signed out; it never puts a user id or name in a researcher's response.
