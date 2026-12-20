# Plan: LAB-2 Browse the equipment catalog

## Goal

A signed-in researcher (any signed-in role) opens /equipment and sees the eight seeded instruments, each with name, category, location, credits per 30 min, a status badge and a "Certification required" badge where applicable. They can filter by category and status and search by name. The filters live in the URL (`?category=&status=&q=`). When nothing matches, the page says "No equipment matches your filters" and offers a "Clear filters" button. The same filtering is exposed by `GET /equipment`.

## Scope

In: equipment table with seed rows E-101..E-402 and a read policy (LAB-2 owns them), `GET /equipment` with `category`, `status`, `q`, the /equipment list page with filter bar and empty state, text badges (NFR-011), tests for AC-005..AC-008.

Out: next free slot in `GET /equipment` (not specified in the package), `GET /equipment/{equipmentId}` and availability (later stories), pagination, sorting, saved filters, any write to equipment, activity_log events (reads are not logged), per-role restriction beyond being signed in.

## Facts (recorded to state.json)

- has_ui: true (the /equipment page, filter bar, badges, empty state)
- has_schema: true (new `equipment` table, RLS read policy and seed rows; LAB-1 does not create it, it only ships a /equipment shell and `profiles`)
- has_phi: false (synthetic equipment data only; no personal health data)
- has_figma: false (no Figma link on the ticket)
- tiers_not_applicable: none (unit covers the query parser, api covers AC-007, e2e covers AC-005, AC-006, AC-008)

## Approach

Follows Option A of brainstorm.md (server-side filtering, URL-driven page). One refinement: the /equipment server page and `GET /equipment` call the same service function, so the filter logic exists once. The page does not make an HTTP call to its own API.

Depends on LAB-1 for the scaffold, Supabase server client, session middleware and the response envelope helper. Nothing is re-scaffolded. Paths below assume LAB-1's `frontend/src/` layout (`app/(private)`, `components`, `utils`, `types`); if LAB-1 lands different folder names, the same files move accordingly.

1. Add migration `supabase/migrations/20261219000000_us002_equipment.sql`: create the `equipment` table (equipment_id pk, name, category, location, credits_per_slot int, requires_cert bool, status enum Available / Out of Service, version int default 1), enable row level security, add a select policy for authenticated users, and insert the eight seed rows E-101..E-402 from the package equipment seed with `ON CONFLICT DO NOTHING`. Additive only (no DROP, TRUNCATE or DELETE). Run `supabase db push --dry-run`, read it, then apply.
2. Add `frontend/src/types/equipment-type.ts`: the `Equipment` type (equipmentId, name, category, location, creditsPerSlot, requiresCert, status, version) as in the contract.
3. Add `frontend/src/utils/equipment-query.ts`: zod schema for the query (`category` string, `status` enum Available | Out of Service, `q` trimmed string), the fixed category list (Imaging, Chromatography, Spectrometry, Sample Prep, Fabrication), and the status list. Empty values mean "no filter" ("All").
4. Add `frontend/src/utils/equipment-service.ts`: `listEquipment(filters)` selects only the contract columns from `equipment`, applies category equals, status equals and name `ilike %q%` (with `%` and `_` escaped), all combined with AND, ordered by equipment_id.
5. Add `frontend/src/app/api/equipment/route.ts`: `GET /equipment`. Requires a session (LAB-1 helper, 401 envelope otherwise), validates the query (400 VALIDATION_ERROR envelope on a bad status), calls `listEquipment`, returns `{ data, meta: { requestId } }` with `X-Request-Id`. No role restriction beyond signed in, no activity_log write, no clock use.
6. Add `frontend/src/components/ui/badge.tsx`: text badge primitive used for status and "Certification required", so state is never colour alone (NFR-011).
7. Add `frontend/src/components/equipment/index.tsx`: client component with the filter bar (category select with "All" default, status select with All / Available / Out of Service, search input), the equipment list with an accessible name, and the empty state with the exact text "No equipment matches your filters" and a "Clear filters" button that resets the URL. Search is debounced about 300 ms and also applies on Enter; selects apply immediately. Each change updates the URL with `router.replace`.
8. Modify `frontend/src/app/(private)/equipment/page.tsx` (the LAB-1 shell): an async server component that reads `searchParams`, parses them with the schema, calls `listEquipment`, and renders the equipment component with the rows and current filters. The LAB-1 header stays untouched.
9. Add tests, each title carrying `[TC-nnn][AC-nnn]`: `frontend/tests/unit/equipment-query.test.ts`, `frontend/tests/api/equipment.test.ts` (run with `vitest.api.config.ts`) and `frontend/playwright_tests/e2e/equipment.spec.ts`. Tests read the seed rows and create no rows. Fixed clock `2026-03-02T08:00:00Z` where a clock is needed (none expected).

## Data / API changes

- New table `equipment` (columns as in data_model.md plus `version` default 1). RLS on, one select policy for authenticated users, no insert/update/delete policy. Seed ids E-101, E-102, E-201, E-202, E-301, E-302, E-401, E-402 only; this story creates no other ids.
- `GET /equipment?category=&status=&q=` per `api_contract.yaml`: 200 `{ data: Equipment[], meta: { requestId } }`; 401 when no session; 400 VALIDATION_ERROR for a status outside the enum. Every response carries `X-Request-Id`. No `nextFreeSlot` field. The response contains no user ids or names.
- Sign-off needed from THARUN (CLAUDE.md): the new RLS select policy and the grant on `equipment` are new database permissions. Ask at plan approval.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-005 | Page renders all eight rows with name, category, location, credits per 30 min, status badge and "Certification required" badge where requires_cert is true | e2e TC-005 in `frontend/playwright_tests/e2e/equipment.spec.ts`: sign in as U-01, assert eight items and the exact text of each field for E-101 and E-302, badge present on E-101, E-201, E-202, E-402 and absent on the others |
| AC-006 | Category select writes `?category=Imaging`; server filters | e2e TC-006: select Imaging, assert exactly E-101 and E-102 and the URL query |
| AC-007 | `listEquipment` filters by status and by case-insensitive name substring | api TC-007 in `frontend/tests/api/equipment.test.ts`: `status=Out of Service` returns only E-302; `q=laser`, `q=LASER`, `q=Laser` return only E-402; asserts envelope and `X-Request-Id`. Unit TC-007 covers the zod parser and `%`/`_` escaping |
| AC-008 | No match renders the empty state with the exact text and a button that clears the URL | e2e TC-008: category Imaging plus search "laser" shows "No equipment matches your filters" and "Clear filters"; clicking it restores all eight items |

## Risks and open questions

- Brainstorm assumed LAB-1 delivers the equipment table and seed. LAB-1's brainstorm creates only `profiles` and a /equipment shell, so LAB-2 owns the table, RLS policy and seed rows. This is stated here for the approver.
- CLAUDE.md says a story that adds a table, new permissions and screens at once is split. Here the table is tiny and read-only (one select policy, no writes) and the screen is not usable without it. Proposed: keep as one story with the migration as its own first task. If the approver wants a split, the migration becomes a separate story before LAB-2.
- Assumption: any signed-in role (Researcher, Technician, Lab Manager, Auditor) can read equipment. The package states no restriction.
- Assumption: `q` is a case-insensitive substring match on name only; filters combine with AND (inference from AC-007 and AC-008).
- Assumption: an unknown `category` value returns an empty list rather than a 400 (the contract types it as a plain string). `status` outside the enum returns 400.
- Not specified, recorded out of scope: next free slot, and Lab Manager booking on behalf of a researcher (not relevant here).
- Dependency risk: file paths and the Supabase server client and envelope helper names come from LAB-1, whose plan is not written yet. Task breakdown must bind to the real LAB-1 names.
- Debounced search relies on 300 ms timing in e2e; tests use Enter or wait for the URL to update, not fixed sleeps. Browser tests run as configured; a timeout is re-run once before reporting.
