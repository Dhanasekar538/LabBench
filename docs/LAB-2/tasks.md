# Tasks: LAB-2

<!-- Runs after LAB-1 (scaffold, auth, profiles, envelope helper). Bind to LAB-1's real helper names; paths assume LAB-1's frontend/src layout. -->
<!-- Tests for AC-005..AC-008 are written by the test-writer per tier (TC-005..TC-008), not listed here. -->

- [ ] T-001 Add equipment migration with REVOKE/GRANT, guarded RLS policy and seed rows
  - Files: supabase/migrations/20261219000100_us002_equipment.sql
  - Covers: AC-005, AC-006, AC-007, AC-008
  - Acceptance: timestamp sorts after LAB-1's 20261219000001_profiles.sql; creates table equipment (equipment_id pk, name, category, location, credits_per_slot int, requires_cert bool, status Available/Out of Service, version int default 1); enables RLS; REVOKE ALL ON equipment FROM anon, authenticated, then GRANT SELECT ON equipment TO authenticated; select policy for authenticated created inside an idempotent DO block that checks pg_policies first, with no DROP POLICY, DROP, TRUNCATE or DELETE; inserts seed rows E-101, E-102, E-201, E-202, E-301, E-302, E-401, E-402 only with ON CONFLICT DO NOTHING; `supabase db push --dry-run` is read, then applied; re-running the SQL does not error; anon select is denied, authenticated select returns 8 rows
  - Produces: table equipment, equipment select policy
- [ ] T-002 [P] (depends: T-001) Add Equipment type
  - Files: frontend/src/types/equipment-type.ts
  - Covers: AC-005
  - Acceptance: exports Equipment with equipmentId, name, category, location, creditsPerSlot, requiresCert, status, version matching api_contract.yaml
  - Produces: Equipment
- [ ] T-003 (depends: T-001) Add equipment query schema and constants
  - Files: frontend/src/utils/equipment-query.ts
  - Covers: AC-006, AC-007, AC-008
  - Acceptance: zod schema parses category, status (Available | Out of Service, else error) and trimmed q; empty values mean no filter; exports category list Imaging, Chromatography, Spectrometry, Sample Prep, Fabrication and status list
  - Produces: equipmentQuerySchema, EQUIPMENT_CATEGORIES, EQUIPMENT_STATUSES
- [ ] T-004 (depends: T-002, T-003) Add listEquipment service
  - Files: frontend/src/utils/equipment-service.ts
  - Covers: AC-005, AC-006, AC-007, AC-008
  - Acceptance: selects only contract columns, applies category equals, status equals and case-insensitive name ilike with % and _ escaped, combined with AND, ordered by equipment_id; maps rows to Equipment
  - Consumes: Equipment, equipmentQuerySchema
  - Produces: listEquipment
- [ ] T-005 [P] (depends: T-004) Add GET /equipment route
  - Files: frontend/src/app/api/equipment/route.ts
  - Covers: AC-007
  - Acceptance: 401 envelope without session; 400 VALIDATION_ERROR for status outside enum; 200 returns { data, meta: { requestId } } with X-Request-Id for any signed-in role; no activity_log write, no clock use, no user ids or names in the body
  - Consumes: listEquipment, equipmentQuerySchema
  - Produces: GET /api/equipment
- [ ] T-006 [P] (depends: T-001) Add text badge primitive
  - Files: frontend/src/components/ui/badge.tsx
  - Covers: AC-005
  - Acceptance: renders visible text label so state is never colour alone (NFR-011)
  - Produces: Badge
- [ ] T-007 (depends: T-002, T-003, T-006) Add equipment list component with filter bar and empty state
  - Files: frontend/src/components/equipment/index.tsx
  - Covers: AC-005, AC-006, AC-008
  - Acceptance: shows name, category, location, credits per 30 min, status badge and "Certification required" badge where requires_cert; category and status selects default All; search debounced about 300 ms and on Enter; each change updates URL via router.replace; list has accessible name; empty state shows exact text "No equipment matches your filters" and a "Clear filters" button that resets the URL
  - Consumes: Badge, EQUIPMENT_CATEGORIES, EQUIPMENT_STATUSES, Equipment
  - Produces: EquipmentList
- [ ] T-008 (depends: T-004, T-007) Wire /equipment server page
  - Files: frontend/src/app/(private)/equipment/page.tsx
  - Covers: AC-005, AC-006, AC-008
  - Acceptance: async server component parses searchParams, calls listEquipment, renders EquipmentList with rows and filters; LAB-1 header untouched; no HTTP call to own API
  - Consumes: listEquipment, EquipmentList, equipmentQuerySchema
