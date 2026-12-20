# Implementation report: LAB-2

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | supabase/migrations/20261219000100_us002_equipment.sql | Equipment migration file written, not applied |
| T-002 | done | frontend/src/types/equipment-type.ts | Equipment interface and EquipmentStatus union added |
| T-006 | done | frontend/src/components/ui/badge.tsx | Badge primitive with visible text label |
| T-003 | done | frontend/src/utils/equipment-query.ts | Query schema and constants added (implementer reply said failed only because Bash was denied; dispatcher verified) |
| T-004 | done | frontend/src/utils/equipment-service.ts | listEquipment service added |
| T-007 | done | frontend/src/components/equipment/index.tsx | EquipmentList added (implementer reply said failed only because Bash was denied; dispatcher verified) |
| T-005 | done | frontend/src/app/api/equipment/route.ts | GET /api/equipment added (implementer reply said failed only because Bash was denied; dispatcher verified) |
| T-008 | done | frontend/src/app/(private)/equipment/page.tsx | /equipment server page wired (implementer reply said failed only because Bash was denied; dispatcher verified) |

## Rulings

- T-001: Policy name equipment_select_authenticated, using(true), created in DO block checking pg_policies - spec silent on name - none
- T-001: status CHECK limited to Available/Out of Service - matches contract enum - none
- T-001: Seed uses ON CONFLICT DO NOTHING without target - idempotent re-run - skips any unique conflict
- T-002: Added exported EquipmentStatus union - contract enum makes it the accurate type - one-line change if wrong
- T-003: category accepts any non-empty trimmed string - task says only status errors - one-line enum change if wrong
- T-003: exported EquipmentQuery type - convenience for T-004 - harmless if unused
- T-004: listEquipment takes parsed EquipmentQuery and creates its own server Supabase client - signature unspecified - callers need a client arg if wrong
- T-007: props are {equipment, filters} - task names none and T-008 renders rows and filters - T-008 adapts if wrong
- T-007: All option has empty value - empty value drops the param from the URL - low cost if wrong
- T-007: router.replace uses usePathname - avoids a hard-coded route string - low cost if wrong
- T-005: requireRole with all four roles gives 401 and any-role access - reuses the LAB-1 guard - auth check changes if wrong
- T-005: 500 INTERNAL_ERROR envelope when listEquipment throws - contract needs an error envelope - low cost if wrong
- T-008: searchParams typed as Promise and awaited - Next 16 requires it - typecheck fails if wrong
- T-008: invalid status falls back to no filters - keeps page rendering on a hand-edited URL - invalid status shows the unfiltered list

## Pre-flight

- T-004 consumes `Equipment`: ok
- T-004 consumes `equipmentQuerySchema`: ok
- T-005 consumes `equipmentQuerySchema`: ok
- T-005 consumes `listEquipment`: ok
- T-007 consumes `Badge`: ok
- T-007 consumes `EQUIPMENT_CATEGORIES`: ok
- T-007 consumes `EQUIPMENT_STATUSES`: ok
- T-007 consumes `Equipment`: ok
- T-008 consumes `EquipmentList`: ok
- T-008 consumes `equipmentQuerySchema`: ok
- T-008 consumes `listEquipment`: ok
