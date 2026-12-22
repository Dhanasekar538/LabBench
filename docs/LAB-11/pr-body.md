## LAB-11: Review utilization and activity

### What does this PR do?
Lab managers and auditors had no utilization report or view of the activity log. This adds GET /api/reports/utilization (JSON and CSV), GET /api/activity, and the /reports and /activity pages. It reads existing tables only, with no migration, grant or policy change.

### Type of change
- [x] feat
- [ ] fix
- [ ] docs
- [ ] chore
- [ ] refactor
- [ ] test

### Acceptance criteria
- ✅ PASS: AC-049 [API] Given operating hours are 12 h a day, and cancelled or Needs Reschedule bookings are excluded, when the manager requests the report for 2026-03-03 to 2026-03-03 grouped by equipment, then eight rows are returned; E-101 shows 2 bookings, 180 minutes, 54 credits and 25.0 percent, and every other row shows zeros.
- ✅ PASS: AC-050 [API] Given the same rules apply, when the report covers 2026-03-03 to 2026-03-04 grouped by group, then G-BIO shows 180 minutes and 54 credits, G-CHEM shows 120 minutes and 20 credits, and G-PHYS shows zeros.
- ✅ PASS: AC-051 [API] Given from is after to, or the range exceeds 92 days, when the report is requested, and also by a researcher and by the auditor, then the bad range returns 400 VALIDATION_ERROR, the researcher gets 403 and the auditor gets 200.
- ✅ PASS: AC-052 [Unit] Given the report is exported with format=csv, when a cell would start with =, +, - or @, then the response is text/csv with a header row, the same rows as the JSON, and such cells are prefixed with an apostrophe.
- ✅ PASS: AC-053 [E2E] Given a manager opens /reports, when they set a date range and press 'Run report', then a table, a horizontal bar chart of utilization percent per equipment and a 'Download CSV' button appear, and the chart has a text alternative listing the values.
- ✅ PASS: AC-054 [API] Given bookings, cancellations, ticket moves and status changes have written events, when a manager or auditor opens GET /activity, then events are returned newest first, 20 per page with a cursor, each with actor role, action, entity and requestId; a researcher gets 403.

### Gates
| Gate | Status | Note |
| --- | --- | --- |
| CHECKS_PASSED | ✅ PASS |  |
| BUILD_PASSED | ✅ PASS |  |
| CODE_REVIEW_PASSED | ✅ PASS |  |
| UNIT_TESTS_PASSED | ✅ PASS | 250/250 passed |
| API_TESTS_PASSED | ✅ PASS | 161/161 passed |
| E2E_PASSED | ✅ PASS | 55/55 passed |
| TRACEABILITY_PASSED | ✅ PASS |  |
| AUDITS_PASSED | ✅ PASS |  |
| FIGMA_CHECK_PASSED | ➖ N/A | no Figma link |
| PR_REVIEW_PASSED | ⏳ PENDING | the opened PR has not been reviewed yet |
| DOCS_PUBLISHED | ⏳ PENDING | docs not published |

### Decisions
- Approach: Option A (see `docs/LAB-11/brainstorm.md`)
- Plan review: approved by a person

### Implementation rulings
- T-001: typed actorRole and requestId as string or null - activity_log columns are nullable and the plan shows System for no actor - a narrower type would be a small edit
- T-002: range errors name from and to - the task names no field - a one-line change
- T-003: toUtilizationCsv takes groupBy - header needs it for empty lists - T-004 passes it
- T-003: CRLF line endings, no trailing newline - RFC 4180 - a one-line change
- T-007: denied roles see the API 403 message on load with the form hidden - mockup shows no form - one extra profile read if wrong
- T-007: date inputs start empty - no screen reads the wall clock - a default range must be chosen if wrong
- T-007: bars are aria-hidden with a text list as alternative - mockup layout - markup change if a test expects role=img
- T-007: flex and CSS columns instead of media queries - globals.css not in Files - narrow layout may differ
- T-008: non-403 failure shows retry, 403 shows the API message - follows mockup - copy change if wrong

Evidence: `docs/LAB-11/evidence/`  ·  Traceability: `docs/LAB-11/traceability-report.md`

### Deviations from the approved plan
- Omitted `groupBy` and `format` default to `equipment` and `json`, as `api_contract.yaml` declares. The plan said 400.
- API tests now share one signed-in session per seed user (`frontend/tests/api/helpers/session.ts`), including the earlier stories' test files, because the Supabase sign-in rate limit was skipping whole suites. Session tokens of the synthetic users are cached in the OS temp folder (`labbench-api-sessions`) and are not deleted after a run.

### Open findings (none blocking)
- Header link row does not wrap; with the two new links it is expected to overflow on narrow screens for Lab Manager and Auditor (from reading the code, not tried in a browser).
- Accessibility: a loaded report is not announced; the date-range error is not linked to its inputs; focus, row headers, nav landmark and `aria-current` points are in `docs/LAB-11/a11y-report.md`.
- `utcStamp` is now duplicated in four components.
- Activity screen omits some mockup ids.
- The HIPAA audit ran only because the PHI keyword scan matched `has_phi: false` in the plan; it found nothing.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
