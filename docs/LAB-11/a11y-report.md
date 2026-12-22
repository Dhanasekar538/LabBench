# Accessibility audit: LAB-11

**Verdict: CLEAR.** 0 P0, 0 P1, 3 P2, 4 P3. Judged by reading the code only; nothing was run in a browser.

## Findings

| Id | Severity | Criterion | Where | Problem |
| --- | --- | --- | --- | --- |
| F-001 | P2 | 1.4.10 | `components/hoc/header.tsx:76` | Two more links in a header row that does not wrap; estimated to overflow at 320px for Lab Manager and Auditor. |
| F-002 | P2 | 4.1.3 | `components/reports/index.tsx:319` | A successfully loaded report is not announced. |
| F-003 | P2 | 3.3.1 / 1.3.1 | `components/reports/index.tsx:287` | The date-range error is not linked to the From and To inputs. |
| F-004 | P3 | 3.3.2 | `components/reports/index.tsx:278` | The 92-day limit is not stated before submission. |
| F-005 | P3 | 2.4.3 | `components/activity/index.tsx:201` | Focus can be lost when Load more or Retry is disabled or removed. |
| F-006 | P3 | 1.3.1 | `components/reports/index.tsx:136` | Report table has no row headers. |
| F-007 | P3 | 1.3.1 / 4.1.2 | `components/hoc/header.tsx:68` | Header links have no nav landmark or aria-current. |

## Met, from the code

Labelled native date inputs; chart values also given as text (NFR-011); captioned tables in named, keyboard-focusable scroll regions; errors use role=alert, loading and empty states role=status; one h1 and a main landmark per page.

## Outside this change

- The global focus outline `#f59e0b` is roughly 2:1 on white, below 3:1.
- Every page has the title "LabBench".

## Needs a manual check

Header width at 320px, behaviour at 200% zoom, screen-reader announcements, and focus position after Load more, Run report and Retry.
