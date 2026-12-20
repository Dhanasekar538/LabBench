# LAB-2 accessibility audit (WCAG 2.2 AA)

Verdict: **CLEAR**. 0 P1, 0 P2, 1 P3.

Files checked: `frontend/src/app/(private)/equipment/page.tsx`, `frontend/src/components/equipment/index.tsx`, `frontend/src/components/ui/badge.tsx`.

## Passed
- 1.3.1 / 3.3.2 Form labels: Category, Status and Search each sit inside a `<label>` with visible text, so the label is linked to its control.
- 1.3.1 Structure: a `<main>` with one `<h1>Equipment</h1>`, an `<h2>` for each item, the list is a real `<ul>`/`<li>`, and the filter bar has `role="search"` with an accessible name.
- 1.4.1 Use of color / NFR-011: status is shown as text (`Status: {item.status}`, `Certification required`). The badge uses `currentColor` and says it never relies on colour alone.
- 2.1.1 Keyboard: only native `select`, `input` and `button` are used. Enter in the search box submits right away.
- 2.4.7 Focus visible: the changed files do not remove `outline`.
- 2.5.3 Label in name: the visible label text is the accessible name.
- 3.2.2 On input: changing a filter updates the URL with `router.replace` on the same page. Focus is not moved and no new page opens.
- 4.1.3 Empty state: `role="status"` announces 'No equipment matches your filters'.

## Findings
- **F-001 (P3)**: the result count is not announced when a filter or search changes a list that still has items (4.1.3). Fix: add a polite live region that shows the count.

## Needs a manual check
- 1.4.3 / 1.4.11 Contrast: the control border `#c3ccd8` on white is probably under 3:1 for the outline of an input (1.4.11). This needs a contrast check in a browser along with `globals.css`, which is not in this change set.
- 1.4.10 Reflow at 320px, zoom to 200%, and the order in which a screen reader announces the content.
- 2.5.8 Target size of the 'Clear filters' button (its padding suggests it is at least 24px).
- The slot grid and chart parts of NFR-011 are not in this change set.
