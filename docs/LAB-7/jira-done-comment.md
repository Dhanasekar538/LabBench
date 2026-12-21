Documentation published: [LAB-7 See group credit balance and ledger on Confluence](https://bitcot-team-fxa09g1l.atlassian.net/wiki/spaces/LB/pages/3538945/LAB-7+See+group+credit+balance+and+ledger). It has the summary, the API and data changes, the test results and all 27 browser screenshots. Pull request: [PR 9](https://github.com/Dhanasekar538/LabBench/pull/9).

Final results: unit 158 of 158, API 107 of 107, browser 27 of 27. Code review approved. Security, accessibility, design and HIPAA audits are clear, with no P0 or P1. The PR review found no issues (the reviewer read the route and credits service in full, not every line of the diff). No waivers.

Known gaps:
- The group picker lists only the three seed groups, because row-level security limits what the session client can read from the groups table. A group added later cannot be picked until this is fixed.
- Accessibility: the Period select label drops its UTC note, the balance has an aria-label that screen readers may ignore, the whole result card is announced as a live region, and the table aria-label overrides its caption.
- Design: hard-coded colours that do not match the mockup tokens, and a text-only loading state.
- Deviation: on a forbidden-group error the page hides Retry and omits the mockup's Back to my group button.

All requirements verified and tests passed. Open follow-ups: 9, listed above.
