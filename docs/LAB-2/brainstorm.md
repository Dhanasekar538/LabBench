# Brainstorm: LAB-2 Browse the equipment catalog

## Understanding

### Stated

Story US-002 (FR-002): as a researcher I want to browse, filter and search lab equipment so that I can find an instrument I can use. LAB-2 depends on LAB-1 (scaffold, auth, response envelope).

- AC-005 (TC-005, E2E): with seed data loaded, a signed-in user opening /equipment sees eight items, each with name, category, location, credits per 30 min, a status badge, and a "Certification required" badge where applicable.
- AC-006 (TC-006, E2E): selecting category = Imaging shows only E-101 and E-102.
- AC-007 (TC-007, API): status=Out of Service returns only E-302; q=laser (any case) returns only E-402 (Laser Cutter).
- AC-008 (TC-008, E2E): category = Imaging plus search "laser" shows the text "No equipment matches your filters" and a "Clear filters" button.

User answers: (1) filter state lives in URL query params `?category=&status=&q=`; (2) search is debounced as you type (about 300 ms) and also applies on Enter; (3) category choices are a fixed set from the seed (Imaging, Chromatography, Spectrometry, Sample Prep, Fabrication) with "All" as default; status choices are All, Available, Out of Service per the contract enum.

### Assumptions

- The equipment table, its seed rows and the auth/envelope helpers are delivered by LAB-1 (source: dependency LAB-1 and CLAUDE.md, US-001 scaffolds everything).
- The list endpoint is `GET /equipment` with query params `category`, `status`, `q`, returning the contract envelope with `meta.requestId` (source: CLAUDE.md rule 7, api_contract.yaml).
- Search `q` is a case-insensitive substring match on equipment name (source: AC-007 "laser (any case)"; inference).
- Filters combine with AND (source: AC-008 inference).
- "Next free slot" in `GET /equipment` is out of scope (source: CLAUDE.md lists it as not specified in the package).
- The endpoint is read-only: no activity_log event and no role restriction beyond being signed in (source: CLAUDE.md, reads are not logged).
- No new table, no new permissions, no migration (source: inference; read of existing equipment rows).
- Status and certification are shown as text badges, not colour alone (source: NFR-011).

## Scope

bounded: a read-only list endpoint plus one page on top of the existing equipment data and LAB-1 auth and envelope; no new table, permission or interface other code depends on.

## Options

### Option A: Server-side filtering in the API, URL-driven client page

- Approach: `GET /equipment` applies category, status and q in the database query and returns only matches. The /equipment page reads the query params, fetches from the API, and updates the URL as the user changes filters (debounced search, Enter applies immediately).
- Trade-offs: matches AC-007, which is an API-tier test of filtering; one source of truth; scales beyond eight rows. Costs one request per filter change.
- YAGNI cuts: no pagination, no sorting, no next-free-slot, no saved filters.

### Option B: Fetch all equipment once, filter in the browser

- Approach: API returns all rows; the page filters in memory and mirrors state to the URL.
- Trade-offs: instant filtering and fewer requests, but AC-007 requires the API itself to filter, so the filter logic would be built twice or the API test would not hold. Duplicates logic.
- YAGNI cuts: same as A.

## Recommendation

Chosen: Option A
It satisfies AC-007 at the API tier directly, keeps filter logic in one place, and the URL-driven page covers AC-005, AC-006 and AC-008 with no extra state store. Option B lost because it duplicates filtering and does not make the API meet AC-007.

## Design

Bounded: one `GET /equipment` route handler with a zod-validated query (category, status, q) that requires a signed-in session and returns the envelope with `X-Request-Id`. One /equipment page with a filter bar (category select, status select, search input) bound to the URL query, a list of cards or rows showing the AC-005 fields as text badges, and an empty state with the exact text "No equipment matches your filters" and a "Clear filters" button that resets the URL. Tests: API test for AC-007 (TC-007), E2E for AC-005, AC-006, AC-008 (TC-005, TC-006, TC-008), each titled with [TC-nnn][AC-nnn] and using the fixed clock.
