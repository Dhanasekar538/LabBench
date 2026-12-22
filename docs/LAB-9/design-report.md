# Design audit: LAB-9 maintenance ticket board

**Verdict: CLEAR** (0 P0, 0 P1, 2 P2, 1 P3)

The board follows the approved mockup (no Figma design). Compared in code and in five 1280 px screenshots. 375 px and 768 px were not rendered.

## Findings

| Severity | Category | Location | Finding | Fix |
| --- | --- | --- | --- | --- |
| P2 | Responsive | `frontend/src/components/hoc/header.tsx:59` (container at line 40) | F-001: the header row cannot wrap; calculated about 429 px wide with 343 px available at 375 px | Add `flexWrap: "wrap"` as in the mockup |
| P2 | Colour | `frontend/src/components/tickets/index.tsx:16` | F-002: raw `#c3ccd8`, now in seven component files | Add a `--border` token |
| P3 | Component state | `frontend/src/components/tickets/index.tsx:146` | F-003: no visible pending state during Advance; clicks on other cards are ignored | Show buttons as pending while a request runs |
