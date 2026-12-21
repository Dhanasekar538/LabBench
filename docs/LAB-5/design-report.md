# Design audit: LAB-5 (after FIX-004)

Verdict: **CLEAR**. 0 P0, 0 P1, 1 P2.

## FIX-004 design items
- Equipment name in My bookings: fixed. The column shows "Name (id)" and falls back to the id when no name exists.
- Table on narrow screens: fixed. Below 767px each row becomes a labelled card; the header row stays available to screen readers.
- Design tokens: not done on purpose. `globals.css` has only `--background` and `--foreground`, so no colour tokens exist.

## Open
- P2: hard-coded hex colours repeat across the booking components (for example #c3ccd8 and #1d4ed8). They are candidates for new tokens such as `--color-border`, `--color-primary` and `--color-danger`.
- Known P3, left as is: the badge reads "Status: Confirmed"; the disabled Book button is half-opacity instead of the mockup's grey.

All times are labelled UTC. The UI covers every state in the approved mockup.
