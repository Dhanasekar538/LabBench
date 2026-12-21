# LAB-7: See group credit balance and ledger

## Summary
As a lab manager I want to see a group's monthly balance and every credit movement so that I can explain spending (US-007, FR-007). A researcher can read their own group's credits. The story is read-only and needs no database change.

## What changed
- `GET /api/groups/{groupId}/credits?period=YYYY-MM` returns `allocated`, `used`, `balance` and a newest-first list of ledger entries (type, signed amount, booking reference, running balance after each entry).
- `used` is the sum of Debit entries. `balance` is allocated minus debits plus refunds.
- If `period` is omitted, it defaults to the current UTC month from the injectable clock. An invalid period returns 400.
- A researcher asking for another group gets 403 `FORBIDDEN_GROUP`. Lab Manager and Auditor can read any group. An unknown group returns 404 for manager and auditor.
- Ledger entries carry the booking reference and timestamp only, no user id or name.
- New `/credits` page: group picker (manager and auditor), period selector, balance card and ledger table. A Credits link was added to the header.

## How it works (diagram)
See `plan-diagram.svg`, `plan-sequence.svg`, `plan-component.svg` and `plan-journey.svg` in `docs/LAB-7/`.

## Acceptance criteria and evidence
Overall: ALL_VERIFIED (4/4 criteria verified, from `traceability-report.md`).

| Criterion | Tier | Result |
|---|---|---|
| AC-035 allocated 400, used 60, balance 340 for G-BIO 2026-03 | API | verified |
| AC-036 newest first, signed amounts, running balance | API | verified |
| AC-037 researcher 403 FORBIDDEN_GROUP on another group; manager and auditor 200 | API | verified |
| AC-038 manager picks G-CHEM 2026-03: balance card and five ledger rows; period selector reloads | E2E | verified |

Screenshots (from the evidence manifest):
- `24-ac-038-credits-page-tc-038-ac-038-signed-in-user-sees-the-cr.png`
- `25-ac-038-credits-page-tc-038-ac-038-manager-picks-g-chem-2026-.png`
- `26-ac-038-credits-page-tc-038-ac-038-changing-the-period-reload.png`
- `27-ac-038-credits-page-tc-038-ac-038-selectors-have-accessible-.png`

## API / data changes
- New read-only route `GET /api/groups/[groupId]/credits`. No migration, no new grants, no `activity_log` write (reads are not logged).
- Data is read from `credit_ledger` and `lab_groups` with the existing service-role grants from LAB-5.

## Testing
- Unit 158/158, API 107/107, e2e 27/27 (whole suite at the time of the run).
- Tests that change data create their own rows (`G-US007-xx`, `U-US007-nn`, `BK-US007-nn`) and delete only those.
- Code review approved with no blocking findings. Security, accessibility, design and HIPAA audits all CLEAR. PR review: no issues found (the reviewer read the route and credits service in full, not every line of the diff).

## Known gaps and waivers
No waivers. Open, non-blocking findings (also listed in the PR body):
- Group picker (P2): lists only G-BIO, G-CHEM and G-PHYS because RLS limits `lab_groups` on the session client. A group added later cannot be picked until this is fixed.
- Accessibility (2 P2, 2 P3): the Period select label drops "(UTC month)"; the balance `div` has an `aria-label` that screen readers may ignore; the whole result card is a live region; the table `aria-label` overrides its caption.
- Design (3 P2, 1 P3): hardcoded colors that do not match the mockup tokens; text-only loading state.
- On 403 `FORBIDDEN_GROUP` the page hides Retry and omits the mockup's "Back to my group" button.
- The HIPAA audit is not required for this synthetic-data project; it ran because the scan matched the word "phi" in `plan.md`, and was CLEAR.
- The capability scan wrongly reports `api_tests: false`; the API tier was run directly and passes.

## Links
- PR: https://github.com/Dhanasekar538/LabBench/pull/9
- Jira: https://bitcot-team-fxa09g1l.atlassian.net/browse/LAB-7
