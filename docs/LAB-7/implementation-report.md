# Implementation report: LAB-7

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | frontend/src/types/credits-type.ts, frontend/src/utils/credits-query.ts | Added CreditsResponse type and zod credits query validation |
| T-002 | done | frontend/src/utils/credits-service.ts | Added credits service with totals and running balance |
| T-003 | done | frontend/src/app/api/groups/[groupId]/credits/route.ts | Added GET /api/groups/[groupId]/credits route |
| T-004 | done | frontend/src/app/(private)/credits/page.tsx, frontend/src/components/credits/index.tsx | Added credits page and component |
| T-005 | done | frontend/src/utils/routes.ts, frontend/src/components/hoc/header.tsx | Added Credits nav link |

## Rulings

- T-001: parseCreditsQuery(groupId, period, now) returns {ok, data|message} instead of throwing - task names only the symbol, matches route mapping to 400 - T-002/T-003 must call with this signature
- T-001: Added CreditsEntry and CreditsEntryType types - plan's entries[] shape needs a named type - none
- T-002: Select entry_id/entry_type (applied migration) not ledger_id/type from plan - migration is the source of truth - none
- T-002: Debits stored signed; used = sum abs(Debit) - matches quote-service - none
- T-002: Adjustment rows count toward balance only; CreditsEntryType cast - T-003/T-001 may widen type - low
- T-002: Unknown group throws CreditsGroupNotFoundError mapped to 404 by T-003 - follows QuoteNotFoundError pattern - none
- T-003: Researcher group check runs after validation, before group lookup, so a researcher on an unknown group gets 403 not 404 - avoids leaking group existence - none
- T-003: Researcher group read from profiles.group_id via session client - same table requireRole reads - none
- T-004: Group picker hardcoded G-BIO/G-CHEM/G-PHYS - RLS blocks listing lab_groups and no groups endpoint exists; mockup shows fixed picker - picker may need a data source later
- T-004: Period options built by arithmetic from the route-returned period, no wall clock - no-wall-clock rule - none
- T-004: 403 FORBIDDEN_GROUP hides Retry and omits the mockup's 'Back to my group' button - retry cannot succeed - deviation from bound mockup, plan should declare it

## Pre-flight

- T-002 consumes `CreditsResponse`: ok
- T-002 consumes `parseCreditsQuery`: ok
- T-003 consumes `getGroupCredits`: ok
- T-003 consumes `parseCreditsQuery`: ok
- T-004 consumes `GET /api/groups/{groupId}/credits`: ok
- T-005 consumes `CreditsPage`: ok
