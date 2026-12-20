# Brainstorm: LAB-3 See equipment availability for a day

## Understanding

### Stated

Story US-003: as a researcher I want a day view of 30-minute slots so that I can see when an instrument is free (FR-003, NFR-003, NFR-011). Depends on US-002 (equipment list, already merged).

- AC-009 [API]: GET /equipment/E-101/availability?date=2026-03-03 returns 24 half-hour slots 08:00 to 20:00 UTC; the six slots covered by BK-1001 (10:00-12:00) and BK-1002 (14:00-15:00) are booked, the other eighteen free.
- AC-010 [E2E]: researcher U-02 sees other groups' bookings as group code only, own booking as "You", no other user's name; a Lab Manager sees booker names.
- AC-011 [API]: Out of Service equipment (E-302) returns every slot unavailable with reason EQUIPMENT_OUT_OF_SERVICE; UI shows a red banner and no slot is selectable.
- AC-012 [API]: with today 2026-03-02, date 2026-03-17 returns 422 OUTSIDE_BOOKING_WINDOW; a past date such as 2026-02-27 returns slots all marked past.

Answers: Q1a a slot is past when its start is before now. Q2a window is date-level: today through today+14 calendar days (UTC) allowed, beyond is 422 OUTSIDE_BOOKING_WINDOW. Q3a only Confirmed bookings make a slot booked. Q4a Lab Manager and Auditor see booker names. Q5a refined: decided slot by slot, past (start before now) wins, then Out of Service marks the remaining slots unavailable with the reason; a fully past date has no reason and no banner.

Corrections: missing or malformed date returns 400 VALIDATION_ERROR (422 is only OUTSIDE_BOOKING_WINDOW); unknown equipment returns 404 NOT_FOUND. All time comes from the injectable clock (X-Test-Now outside production), never Date.now(); tests use the fixed clock 2026-03-02T08:00Z. Slot accessible names follow NFR-011, e.g. "10:00 to 10:30, booked by group G-BIO", with status shown by text or icon, not color alone. The 1-hour lead time is enforced by US-005, not this view.

### Assumptions

- Slots are 08:00 to 20:00 UTC in 30-minute steps, all labelled "UTC" (source: AC-009, CLAUDE.md rule 8).
- A booking covers a slot when it overlaps it (start < slot end and end > slot start) (source: inference from AC-009).
- The booker's own booking shows "You"; other researchers show group code only; the response never carries another researcher's user id or name except to Lab Manager and Auditor (source: AC-010, CLAUDE.md rule 3).
- Reads write no activity_log event (source: CLAUDE.md decisions).
- Response uses the api_contract envelope with X-Request-Id and meta.requestId (source: CLAUDE.md rule 7).
- No migration is needed: bookings and equipment tables exist from earlier stories (source: code; to be confirmed in planning).
- Selecting a free slot to start a booking is out of scope; US-005 owns booking creation (source: ticket).

## Scope

bounded: one new read endpoint and one new page that follow the existing equipment list route, service and role-guard patterns; no new tables or permissions.

## Options

### Option A: Server-computed slots in a service, thin route, client grid

- Approach: a pure slot builder in src/utils (availability-service) takes equipment, bookings for the date, viewer role and group, and the clock, and returns the 24 slots with status, label and reason. Route src/app/api/equipment/[equipmentId]/availability/route.ts validates date, calls the service, wraps the envelope. A page and grid component render the response.
- Trade-offs: matches the existing equipment-service pattern; slot logic is unit-testable without a database; name masking happens on the server so it cannot leak. Slightly more files than inlining.
- YAGNI cuts: no caching, no multi-day range, no slot selection behavior.

### Option B: Compute in the route handler and let the client derive status

- Approach: route returns raw bookings and equipment status; the client builds the slots.
- Trade-offs: less server code, but the client receives booking data it must not show (leaks names and ids), AC-009 and AC-012 would not be provable at the API tier, and the logic is duplicated for tests.
- YAGNI cuts: no service layer.

### Option C: Database function returning the slots

- Approach: a SQL function generates the series and joins bookings.
- Trade-offs: one round trip, but needs a migration, moves clock logic into SQL (conflicts with the injectable clock rule) and is harder to test with the fixed clock.
- YAGNI cuts: none gained.

## Recommendation

Chosen: Option A
It keeps the clock injectable, masks names on the server, and lets unit and API tiers prove AC-009 to AC-012. Option B lost because it leaks booker data and weakens API proof; Option C lost because it needs a migration and pushes time logic into SQL.

## Design

Bounded scope: slot status is decided per slot in this order: start before now gives past (no reason); otherwise equipment Out of Service gives unavailable with reason EQUIPMENT_OUT_OF_SERVICE; otherwise a Confirmed booking overlap gives booked (label is "You" for the viewer's own, group code for others, name added for Lab Manager and Auditor); otherwise free. The page shows a red banner with text when any slot carries the reason, and renders no selectable slot when unavailable or past. Each slot has an accessible name such as "10:00 to 10:30, booked by group G-BIO" and a text or icon status. Date validation: missing or malformed gives 400 VALIDATION_ERROR; beyond today+14 days gives 422 OUTSIDE_BOOKING_WINDOW; unknown equipment gives 404 NOT_FOUND. Testing: unit tier covers slot builder and boundaries (last day of window, start equals now); API tier proves AC-009, AC-011, AC-012 and the error codes; e2e proves AC-010, the banner of AC-011 and the accessible names (NFR-011).
