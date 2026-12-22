# Design audit: LAB-11

**Verdict: CLEAR** (0 P0, 0 P1, 1 P2, 3 P3). Checked by reading code and mockup and viewing two 1280px screenshots. Nothing was rendered at 375px or 768px.

| Id | Severity | Location | Issue | Fix |
| --- | --- | --- | --- | --- |
| F-001 | P2 | `components/hoc/header.tsx:41` | The link group does not wrap, so it should overflow at 375px for Lab Manager and Auditor. The mockup wraps it. | Add `flexWrap: "wrap"` |
| F-002 | P3 | `components/hoc/header.tsx:68` | No current-page state on the new links; the mockup has `aria-current` and bold. | Set it from the pathname on all header links |
| F-003 | P3 | `components/reports/index.tsx:17` | Controls wrap instead of stacking below 768px. | Add the mockup's mobile rules |
| F-004 | P3 | `components/reports/index.tsx:46` | Border colours are hard-coded, as across the app. | Add border tokens |

Checked with no finding: all report and activity states with the mockup's copy, chart not relying on colour, labelled date inputs, tables scrolling in their own container.
