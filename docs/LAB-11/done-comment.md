Evidence page: https://bitcot-team-fxa09g1l.atlassian.net/wiki/spaces/LB/pages/4489279/LAB-11+Review+utilization+and+activity

Pull request: https://github.com/Dhanasekar538/LabBench/pull/13

Known gaps (no waivers):
- The header row does not wrap and is expected to overflow on narrow screens.
- A loaded report is not announced to screen readers, and the date error is not linked to its inputs; smaller accessibility points are also open.
- A range ending in year 9999 and a failed CSV download are handled poorly.
- A date helper is duplicated, border colours are hard-coded and some mockup ids are missing.
- Layouts at phone and tablet widths were not checked, and there is no CI.

All requirements verified and tests passed. Open follow-ups: 5, listed above.
