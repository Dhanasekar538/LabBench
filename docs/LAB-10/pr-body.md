## LAB-10: Be protected when equipment goes out of service

### What does this PR do?
Bookings on equipment taken out of service stayed Confirmed and charged. A Critical fault now flags every future Confirmed booking Needs Reschedule, refunds it in full and logs it in the same transaction as the ticket. Running bookings are left alone and a repeat report refunds nothing twice. `create_booking` locks the equipment row so a booking cannot slip in during a report. My bookings shows the reason and a Rebook link.

The migration is already applied to the online database. Tests use their own rows rather than changing seed bookings BK-1007..1009. API tests may leave fixture users U-US010-91/92 and groups G-US010-91/92 there.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-046 [API] Given E-202 has future Confirmed bookings BK-1007 and BK-1008 costing 30 each, when a Critical fault is reported on E-202, then both become Needs Reschedule, a Refund of +30 per booking is written to G-CHEM and one activity event per booking exists; repeating the call does not refund twice.
- ✅ PASS: AC-047 [API] Given BK-1009 on E-202 is running now, when the same Critical fault is reported, then BK-1009 stays Confirmed and is not refunded.
- ✅ PASS: AC-048 [E2E] Given U-03 opens My bookings after the fault, when the page loads, and later the ticket is resolved, then the two flagged bookings show 'Needs reschedule - equipment out of service' with a 'Rebook' link to the equipment page; resolving the ticket does not turn them back into Confirmed.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS | typecheck failed once on missing `.next/dev` files, passed on re-run |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 257/257 passed |
| API_TESTS_PASSED | ✅ PASS | 173/173 passed |
| E2E_PASSED | ✅ PASS | 58/58 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS | one cosmetic P3 in the design audit |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-10/brainstorm.md`)
- Plan review: approved by a person
- Cancelling a Needs Reschedule booking is out of scope.

### Side-by-side
Approved mockup: `docs/LAB-10/mockup.html`. Screenshot: `docs/LAB-10/evidence/08-ac-048-flagged-bookings-on-my-bookings-tc-048-ac-048-after-a.png`.

Evidence: `docs/LAB-10/evidence/`  ·  Traceability: `docs/LAB-10/traceability-report.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
