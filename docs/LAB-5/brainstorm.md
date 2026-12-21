# Brainstorm: LAB-5 Book equipment

<!-- Machine-checked by skills/brainstorming/scripts/check_brainstorm.py. -->

## Understanding

### Stated

US-005: as a researcher I want to book an instrument for a time range so that I have guaranteed access without clashing with others (FR-005, FR-013, NFR-004, NFR-006; depends on US-003 and US-004).

- AC-017: U-01 (G-BIO, balance 340) with a valid Imaging cert books E-101 Wed 2026-03-04 10:00-12:00 and gets 201 Confirmed, 36 credits, a Debit ledger row of -36, an activity event, balance 304.
- AC-018: overlap with BK-1001 returns 409 SLOT_CONFLICT with the conflicting window and no other booker identity; nothing debited.
- AC-019: back-to-back 12:00-13:00 returns 201 (end equal to start is not an overlap).
- AC-020: unit rules: 30 min aligned, 30 min minimum, 4 h maximum; start 10:15, 20 min and 4h30 each return 422 INVALID_SLOT naming the broken rule.
- AC-021: U-02's expired Imaging cert gives 422 CERT_REQUIRED on E-101; E-102 still bookable.
- AC-022: unit rules at now 2026-03-02T08:00Z: 08:30 same day and 2026-03-17 return 422 OUTSIDE_BOOKING_WINDOW; exactly 09:00 accepted.
- AC-023: G-PHYS balance 18: 1h (cost 18) succeeds leaving 0; 1h30 (cost 27) returns 422 INSUFFICIENT_CREDITS and changes nothing.
- AC-024: E-302 Out of Service returns 409 EQUIPMENT_UNAVAILABLE.
- AC-025: Idempotency-Key replay returns the original booking, one debit; changed payload returns 422 IDEMPOTENCY_KEY_REUSED.
- AC-026: two concurrent requests for the same slot: one 201, one 409 SLOT_CONFLICT, enforced by the database exclusion constraint.
- AC-027: E2E: grid pick 10:00-11:00 shows quote and Balance after, Book disabled on negative balance, toast "Booking confirmed", booking listed in My bookings.

Answers (defaults 1a 2a 3a 4a 5a): one story with ordered tasks (migration, API, UI); THARUN signs off grants and RLS on certifications, lab_groups, credit_ledger, activity_log on condition that writes are service-role-only through the RPC and researchers read only their own group's ledger; replay returns 200 with the original booking, first create 201; POST /bookings is Researcher-only, other roles get 403 FORBIDDEN_ROLE; shared fixtures seeded with ON CONFLICT DO NOTHING; balance-changing tests create their own G-US005-xx groups and U-US005-xx users and delete only those rows. Extra notes: additive repeatable migration; remove LAB-4's "missing table gives balance 0" fallback and its marked tests; quote and booking share quote-pricing.ts.

### Assumptions

- btree_gist and the bookings exclusion constraint already exist from LAB-3 (source: supabase/migrations/20261220172817_us003_bookings.sql), so this migration only re-declares the extension with IF NOT EXISTS.
- The four new tables are certifications, lab_groups, credit_ledger, activity_log (source: answer 2a); none exist yet (source: code search).
- Operating hours 08:00-20:00 UTC are enforced as INVALID_SLOT (source: requirements.md and BR-001, per user note).
- Balance is the sum of credit_ledger rows for the group and month; no balance column is updated (source: CLAUDE.md).
- The booking, ledger Debit and activity_log rows are written in one database transaction via an RPC (source: CLAUDE.md governance rules 2 and 4).
- Lab Manager on-behalf booking is out of scope (source: answer 4a).
- All time comes from the injectable clock, not the wall clock (source: CLAUDE.md rule 6).

## Scope

architectural: new tables, an RPC and grants/RLS that later stories (cancel, refunds, ledger view) depend on, plus a change to the existing POST /bookings stub and quote service.

## Options

### Option A: Postgres RPC does the write, TypeScript validates

- Approach: Next.js handler checks role (Researcher only), runs pure validation (slot rules, booking window, using the injected clock), then calls one SECURITY DEFINER RPC via service role. The RPC inserts the booking, the Debit ledger row and the activity_log row in a single transaction, checks balance and cert, and relies on the exclusion constraint for conflicts (SQLSTATE 23P01 maps to 409 SLOT_CONFLICT). Idempotency uses the existing unique (user_id, idempotency_key) index plus request_hash.
- Trade-offs: true atomicity and concurrency safety (AC-026, AC-023); one round trip; logic split between TS validation and SQL. Needs a careful RPC and migration.
- YAGNI cuts: no cancel or refund paths, no on-behalf booking, no overbooking queue.

### Option B: Multi-step writes from the route handler

- Approach: The handler issues separate Supabase inserts for booking, ledger and activity_log, with compensating deletes on failure.
- Trade-offs: all logic in TypeScript, but no real transaction; a crash between inserts leaves a booking without a Debit, breaking CLAUDE.md rules 2 and 4; balance check race lets two requests overdraw.
- YAGNI cuts: same as A.

### Option C: All validation and pricing inside the RPC

- Approach: Move slot rules, window, cert, pricing into SQL; handler only maps errors.
- Trade-offs: single source of truth in the DB, but duplicates quote-pricing.ts (the quote would drift from the charge), and unit-testing AC-020/AC-022 needs a database.
- YAGNI cuts: same as A.

## Recommendation

Chosen: Option A
It gives one transaction for booking, Debit and activity event and lets the database exclusion constraint settle races, while the pure TypeScript validators and quote-pricing.ts stay unit-testable and shared with the quote.
- Option B lost: not atomic, races on balance, violates ledger and audit rules.
- Option C lost: duplicates pricing logic so the quote could differ from the charge, and moves unit-testable rules into SQL.

## Design

### Architecture

Layers: route `POST /api/bookings` (role guard, request envelope, X-Request-Id), service `booking-service.ts`, pure validators `booking-rules.ts`, shared `quote-pricing.ts`, RPC `create_booking`, tables. UI: slot grid selection panel with quote and "Balance after", Book button, toast, My bookings refresh. Ordered tasks: migration, API, then UI (answer 1a).

### Components

- Migration (additive, repeatable): `CREATE EXTENSION IF NOT EXISTS btree_gist`; `CREATE TABLE IF NOT EXISTS` certifications, lab_groups, credit_ledger, activity_log; `CREATE OR REPLACE FUNCTION create_booking`; RLS enabled, writes service-role-only, researchers select only their own group's ledger and own certifications; seed fixtures (U-01 cert, U-02 expired cert, G-PHYS balance 18, G-BIO 340) with ON CONFLICT DO NOTHING. THARUN signs off these grants and RLS as part of plan approval.
- booking-rules.ts: 30 min alignment, 30 min to 4 h length, 08:00-20:00 UTC hours (INVALID_SLOT), 1 h to 14 day window (OUTSIDE_BOOKING_WINDOW), taking now from the clock.
- quote-pricing.ts: existing pricing function, reused by quote service and booking so the charge equals the quote.
- booking-service.ts: calls the RPC, maps errors (SLOT_CONFLICT with window only, CERT_REQUIRED, INSUFFICIENT_CREDITS, EQUIPMENT_UNAVAILABLE, IDEMPOTENCY_KEY_REUSED) to the contract envelope.
- quote-service.ts: remove the missing-table fallback and `isMissingTableError`; read the ledger directly.
- UI: booking panel using the existing grid, with accessible names and non-color status, UTC labels.

### Data flow

Request with optional Idempotency-Key: role guard (403 FORBIDDEN_ROLE for non-Researcher) then rule validation then RPC: replay lookup by (user, key) comparing request_hash (200 original, or 422 IDEMPOTENCY_KEY_REUSED), equipment status, certification, balance from ledger, insert booking (exclusion constraint), insert Debit and activity_log, return booking. 201 on first create.

### Error handling

Contract envelope with requestId. 409 SLOT_CONFLICT returns the conflicting window only, never the other booker's identity; 409 EQUIPMENT_UNAVAILABLE; 422 for INVALID_SLOT, OUTSIDE_BOOKING_WINDOW, CERT_REQUIRED, INSUFFICIENT_CREDITS, IDEMPOTENCY_KEY_REUSED; any RPC failure rolls everything back so nothing is debited.

### Testing

- Unit: AC-020 and AC-022 (booking-rules, boundaries 09:00, exact 1 h, 30 min, 4 h); pricing shared with the quote; quote-service tests updated to drop the missing-table cases.
- API (vitest.api.config.ts): AC-017, AC-018, AC-019, AC-021, AC-023, AC-024, AC-025, and AC-026 as a real parallel test. Balance-changing tests create their own G-US005-xx groups and U-US005-xx users with the criteria's starting balances and delete only those rows. The LAB-4 placeholder API test is removed or updated.
- E2E (Playwright): AC-027 grid pick, quote and Balance after, disabled Book, toast, My bookings.
