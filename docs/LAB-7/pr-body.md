## LAB-7: See group credit balance and ledger

### What does this PR do?
A lab manager (and a researcher for their own group) could not see a group's monthly credit balance or the ledger behind it. This adds a read-only GET /api/groups/{groupId}/credits (allocated, used = sum of debits, balance = allocated - debits + refunds, newest-first entries with signed amount, bookingId and running balance; no user id or name) and a /credits page with group and period selectors plus a Credits header link. No migration, grants or activity_log write. Open items: the group picker lists G-BIO, G-CHEM and G-PHYS only because RLS limits lab_groups on the session client; accessibility (2 P2, 2 P3) and design (3 P2, 1 P3) findings are listed below as open; on 403 FORBIDDEN_GROUP the page hides Retry and omits the mockup's 'Back to my group' button.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-035 [API] Given G-BIO has allocation 400 and debits 36, 18 and 6 in 2026-03, when GET /groups/G-BIO/credits?period=2026-03, then allocated 400, used 60, balance 340.
- ✅ PASS: AC-036 [API] Given the same group and period, when the ledger is listed, then entries are newest first with type, signed amount, booking reference and a running balance after each; the balance always equals allocation minus debits plus refunds.
- ✅ PASS: AC-037 [API] Given U-01 is in G-BIO, when U-01 requests G-CHEM credits, then the manager and the auditor do, then U-01 gets 403 FORBIDDEN_GROUP; manager and auditor get 200.
- ✅ PASS: AC-038 [E2E] Given a manager opens /credits and picks group G-CHEM, period 2026-03, when the page loads, then a balance card shows 150 of 250 and a ledger table lists the five March G-CHEM rows, with a period selector that reloads the data.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 158/158 passed |
| API_TESTS_PASSED | ✅ PASS | 107/107 passed |
| E2E_PASSED | ✅ PASS | 27/27 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-7/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-001: parseCreditsQuery(groupId, period, now) returns {ok, data|message} instead of throwing - task names only the symbol, matches route mapping to 400 - T-002/T-003 must call with this signature
- T-001: Added CreditsEntry and CreditsEntryType types - plan's entries[] shape needs a named type - none
- T-002: Select entry_id/entry_type (applied migration) not ledger_id/type from plan - migration is the source of truth - none
- T-002: Debits stored signed; used = sum abs(Debit) - matches quote-service - none
- T-002: Adjustment rows count toward balance only; CreditsEntryType cast - T-003/T-001 may widen type - low
- T-002: Unknown group throws CreditsGroupNotFoundError mapped to 404 by T-003 - follows QuoteNotFoundError pattern - none
- T-003: Researcher group check runs after validation, before group lookup, so a researcher on an unknown group gets 403 not 404 - avoids leaking group existence - none
- T-003: Researcher group read from profiles.group_id via session client - same table requireRole reads - none
- T-004: Group picker hardcoded G-BIO/G-CHEM/G-PHYS - RLS blocks listing lab_groups and no groups endpoint exists; mockup shows fixed picker - picker may need a data source later
- T-004: Period options built by arithmetic from the route-returned period, no wall clock - no-wall-clock rule - none
- T-004: 403 FORBIDDEN_GROUP hides Retry and omits the mockup's 'Back to my group' button - retry cannot succeed - deviation from bound mockup, plan should declare it

Evidence: `docs/LAB-7/evidence/`  ·  Traceability: `docs/LAB-7/traceability-report.md`

## Known open items (not blocking, from review and audits)
- Group picker (P2, both reviewers): lists only G-BIO, G-CHEM and G-PHYS. Reading `lab_groups` on the session client is limited by RLS to the user's own group; a group added later cannot be picked until this is fixed.
- Accessibility (2 P2, 2 P3): the Period select label drops "(UTC month)"; the balance `div` has an `aria-label` that screen readers may ignore; the whole result card is a live region; the table `aria-label` overrides its caption.
- Design (3 P2, 1 P3): hardcoded colors that do not match the mockup tokens; text-only loading state.
- Mockup deviations: on 403 FORBIDDEN_GROUP the page hides Retry and omits the mockup's "Back to my group" button.
- HIPAA audit: not required for this synthetic-data project (CLAUDE.md); it ran only because `phi_scan.py` matched the word "phi" in `plan.md`, and came back CLEAR.
- API tier: the capability scan wrongly reports `api_tests: false`; the tier was run directly (107/107 pass).
