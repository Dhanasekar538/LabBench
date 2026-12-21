## LAB-5: Book equipment

### What does this PR do?
Researchers could not book equipment. This adds POST and GET /api/bookings, a create_booking RPC that writes the booking, its Debit ledger row and the activity_log event in one transaction under a per-group lock, a booking panel with a live quote on the availability grid, and a My bookings page. The quote and the booking use the same pricing function, so the price shown is the price charged.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-017 [API] Given U-01 (G-BIO, balance 340) holds a valid Imaging certification, when POST /bookings for E-101 Wed 2026-03-04 10:00-12:00, then 201 Confirmed, credits 36, a Debit ledger row of -36 and an activity event are written, and the G-BIO balance becomes 304.
- ✅ PASS: AC-018 [API] Given E-101 is booked 10:00-12:00 on 2026-03-03 by BK-1001, when U-02 requests 11:00-12:30 the same day, then 409 SLOT_CONFLICT is returned with the conflicting window but not the other booker's identity, and nothing is debited.
- ✅ PASS: AC-019 [API] Given E-101 is booked until 12:00 on 2026-03-03, when U-01 requests 12:00-13:00, then 201 Confirmed (an end time equal to a start time is not an overlap).
- ✅ PASS: AC-020 [Unit] Given slots are 30-minute aligned, 30 min minimum, 4 h maximum, when bookings are requested starting 10:15, lasting 20 min, and lasting 4h30, then each returns 422 INVALID_SLOT with a message naming the broken rule.
- ✅ PASS: AC-021 [API] Given U-02's Imaging certification expired on 2026-01-31, when U-02 books E-101, then 422 CERT_REQUIRED is returned; U-02 can still book E-102, which needs no certification.
- ✅ PASS: AC-022 [Unit] Given now is 2026-03-02T08:00Z, when a booking starts at 08:30 the same day (under 1 h) and another on 2026-03-17 (over 14 days), then both return 422 OUTSIDE_BOOKING_WINDOW; a booking starting exactly at 09:00 today is accepted.
- ✅ PASS: AC-023 [API] Given G-PHYS has balance 18 in 2026-03 and U-07 holds a valid Imaging certification, when U-07 books E-101 Thu 2026-03-12 for 1h (cost 18) and then, in a fresh state, for 1h30 (cost 27), then the 1h booking succeeds and leaves balance 0; the 1h30 booking returns 422 INSUFFICIENT_CREDITS and changes nothing.
- ✅ PASS: AC-024 [API] Given E-302 is Out of Service, when a researcher books it, then 409 EQUIPMENT_UNAVAILABLE is returned.
- ✅ PASS: AC-025 [API] Given a client sends POST /bookings with Idempotency-Key K, when the same request is repeated with key K, then once with key K but a different time range, then the repeat returns the original booking with the same id and only one debit exists; the changed payload returns 422 IDEMPOTENCY_KEY_REUSED.
- ✅ PASS: AC-026 [API] Given two requests for the same slot are fired concurrently, when both are processed, then exactly one returns 201 and the other 409 SLOT_CONFLICT, enforced by the database exclusion constraint.
- ✅ PASS: AC-027 [E2E] Given a researcher selects free slots on the grid, when they pick 10:00-11:00 and press 'Book', then a live quote and 'Balance after' are shown before submit, Book is disabled when the balance would go negative, and on success a toast 'Booking confirmed' appears and the booking is listed in My bookings.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 134/134 passed |
| API_TESTS_PASSED | ✅ PASS | 93/93 passed |
| E2E_PASSED | ✅ PASS | 23/23 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-5/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-001: File name 20261221102029_us005_booking_ledger.sql from migration_version.py - tasks.md name did not exist - later docs must use new name
- T-001: L-14 not in seed CSV so not seeded - seed has L-01..L-13 - none
- T-008: BOOKINGS placed in AUTHENTICATED_PATH; link hidden when signed out - /bookings is private - none
- T-003: Window upper bound inclusive at exactly 14 days - task says reject only over 14 days - none
- T-004: Parsers return {ok,data}|{ok:false,fields} so the route builds the 400 envelope - fits errorResponse - none
- T-005: createBooking takes requestId as 4th arg for activity_log - T-006 must pass it - route breaks if omitted
- T-005: Unknown equipment maps to 404 NOT_FOUND - RPC raises EQUIPMENT_UNAVAILABLE for unknown id but service checks first - none
- T-006: GET mine=true is Researcher-only - task silent on GET roles, matches POST and quote route - a manager cannot list via this route
- T-006: GET without mine=true returns 400 - listing others' bookings not in package - none
- T-011: Equipment column first showed the id only - superseded by FIX-004, which shows 'Name (id)' from a batched name lookup - none
- FIX-001: Toast is fixed-position role=status, auto-hides after 5s - AC-027 wants a toast - none
- FIX-003: Boundary message says Start and end - code reports THIRTY_MINUTE_BOUNDARY for either field - none
- FIX-004: cap GET /bookings at 100 - api_contract.yaml defines no paging - users with over 100 bookings see only the newest 100 until paging is specified
- FIX-004: no colour tokens added - globals.css has only --background and --foreground - hex colours stay hard-coded (design P2 left open)

### Open items (not fixed in this PR)
P2:
- `GET /api/bookings` has no derived `phase` (upcoming, in_progress, completed) that `api_contract.yaml` lists. No acceptance criterion asks for it. Needs the injectable clock in the route.
- Accessibility: the stacked mobile My bookings table uses `display:block`, so browsers may drop the table, row and cell roles. Fix: add explicit ARIA roles.
- Design: colours are hard-coded hex values. `globals.css` has only `--background` and `--foreground`, so there are no tokens to use yet.

P3 and notes:
- Badge reads "Status: Confirmed"; mobile cell labels are read twice by screen readers; the disabled Book button is half-opacity rather than the mockup grey.
- Suggested later index: `bookings (user_id, start_at desc)`.
- Test helper `createFixture` swallows cleanup errors; an unknown RPC error is rethrown as a plain Error and loses its SQLSTATE; `activity_log.actor_role` is hard-coded to Researcher; the conflict window is read in a second query; `created_at` uses database `now()` rather than the injectable clock.
- Contract question: unknown equipment returns 404 `NOT_FOUND`, which `api_contract.yaml` does not list for `POST /bookings`.
- Deviation: `GET /api/bookings` is capped at 100 rows because the contract defines no paging.

### Database
The migration `20261221102029_us005_booking_ledger.sql` is additive and repeatable. It was applied to the LAB-BENCH project (after a dry run) with the grants and RLS model the sign-off owner approved at plan approval.

Evidence: `docs/LAB-5/evidence/`  ·  Traceability: `docs/LAB-5/traceability-report.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
