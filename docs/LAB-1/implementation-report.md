# Implementation report: LAB-1

| Task | Status | Files | Summary |
| --- | --- | --- | --- |
| T-001 | done | frontend/package.json, frontend/package-lock.json, frontend/tsconfig.json, frontend/next.config.ts, frontend/eslint.config.mjs, frontend/.prettierrc, frontend/vitest.config.ts, frontend/vitest.api.config.ts, frontend/.env.example, frontend/src/app/layout.tsx, frontend/src/app/globals.css | frontend scaffolded: Next 16.5.3, full package set, lockfile, vitest unit/api configs (playwright config deferred per user, Option 4) |
| T-002 | done | frontend/src/utils/routes.ts, frontend/src/utils/api-envelope.ts | route constants and envelope helpers (success, error, 401, 403, 501) |
| T-003 | done | supabase/migrations/20261219000001_profiles.sql | additive profiles migration, guarded policy, REVOKE then GRANT SELECT; not applied |
| T-004 | done | frontend/src/utils/supabase/server.ts, frontend/src/utils/supabase/browser.ts, frontend/src/utils/supabase/proxy-client.ts | supabase ssr clients, cookie defaults |
| T-005 | done | frontend/scripts/seed-users.ts | seed script U-01..U-07, idempotent, env secrets, not run |
| T-006 | done | frontend/src/utils/require-role.ts | requireRole and pure decideRole |
| T-007 | done | frontend/src/proxy.ts | auth proxy: redirect pages to /login, 401 envelope for /api |
| T-009 | done | frontend/src/components/login/index.tsx, frontend/src/app/(public)/login/page.tsx | login page and form |
| T-010 | done | frontend/src/app/(private)/layout.tsx, frontend/src/components/hoc/header.tsx, frontend/src/app/(private)/equipment/page.tsx | authenticated shell, header with name and role, equipment shell |
| T-008 | done | frontend/src/app/api/bookings/route.ts, frontend/src/app/api/equipment/[equipmentId]/faults/route.ts, frontend/src/app/api/tickets/[ticketId]/status/route.ts | guarded stubs per BR-013 matrix: 401/403/501, nothing written |
| FIX-001 | done | supabase/migrations/20261219000002_profiles_service_role.sql, frontend/scripts/seed-users.ts | grant select,insert on profiles to service_role (user-approved); seed script prints error message and code |

## Rulings

- T-001: Next 16.5.3 so src/proxy.ts (not middleware.ts), export function proxy - matches installed Next - none
- T-001: globals.css plain CSS, no postcss.config.mjs - not in T-001 Files - a later task wanting Tailwind adds it
- T-001: Playwright config removed from T-001 at the user's direction (Option 4); e2e test-writer creates it later per CLAUDE.md settings (2 workers, long waits) - avoids test-file scope flag - CLAUDE.md lists it in the US-001 scaffold, deviation to note in PR
- T-001: Next 16.5.3 so src/proxy.ts export function proxy - installed version - none
- T-002: 401 UNAUTHENTICATED and 501 NOT_IMPLEMENTED code strings not in package - follow plan proposal - rename is one-line
- T-003: group_id nullable text, no FK, lab_groups does not exist yet - later story adds FK - none
- T-003: role enum user_role created in pg_type-guarded DO block - idempotent re-run - none
- T-004: createProxyClient returns {supabase,getResponse} so proxy returns refreshed cookies - T-007 must call getResponse() after getUser() - none
- T-005: CSV located by walking up to LABBENCH_PACKAGE/seed - worktree is deeper than main checkout - SEED_PROFILES_CSV overrides
- T-005: only U-01..U-07 seeded - profiles.csv over CLAUDE.md U-08 mention - none
- T-009: inline styles copied from mockup tokens - no stylesheet in Files - none
- T-009: noValidate so zod messages show - mockup copy - none
- T-010: inline styles from mockup tokens - globals.css outside Files - none
- T-010: empty strings if no profile row - no fallback invented - none

## Pre-flight

- T-005 consumes `table profiles`: ok
- T-006 consumes `createServerClient helper`: ok
- T-006 consumes `errorResponse`: ok
- T-006 consumes `forbiddenRole`: ok
- T-006 consumes `table profiles`: ok
- T-006 consumes `unauthenticated`: ok
- T-007 consumes `AUTHENTICATED_PATH`: ok
- T-007 consumes `PUBLIC_PATH`: ok
- T-007 consumes `createProxyClient helper`: ok
- T-007 consumes `unauthenticated`: ok
- T-008 consumes `notImplemented`: ok
- T-008 consumes `requireRole`: ok
- T-009 consumes `AUTHENTICATED_PATH`: ok
- T-009 consumes `PUBLIC_PATH`: ok
- T-009 consumes `createBrowserClient helper`: ok
- T-010 consumes `createServerClient helper`: ok
- T-010 consumes `table profiles`: ok
- T-011 consumes `decideRole`: ok
- T-011 consumes `errorResponse`: ok
- T-012 consumes `PATCH /api/tickets/{ticketId}/status handler`: ok
- T-012 consumes `POST /api/bookings handler`: ok
- T-012 consumes `POST /api/equipment/{equipmentId}/faults handler`: ok
- T-013 consumes `Header`: ok
- T-013 consumes `LoginForm`: ok
- T-013 consumes `equipment shell page`: ok
