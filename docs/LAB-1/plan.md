# Plan: LAB-1 Sign in with a lab role

## Goal

A lab member signs in with e-mail and password and is limited to what their role allows. A visitor who is not signed in cannot see equipment. The server applies the BR-013 role matrix on three guarded stub endpoints: a forbidden role gets `403 FORBIDDEN_ROLE` and nothing is written; an allowed role gets `501 NOT_IMPLEMENTED` in the error envelope (the real logic arrives in later stories). This story also creates the `frontend/` scaffold and the shared role guard that every later mutating handler reuses (NFR-005).

## Scope

In: the `frontend/` scaffold; Supabase e-mail/password sign-in with `@supabase/ssr` cookie sessions; auth proxy (redirect pages to /login, 401 envelope for /api); `profiles` table, its grants and RLS; seed of auth users U-01..U-07 and their profiles; login page; header with name and role; guarded /equipment shell; shared `requireRole` guard and response envelope helper; three guarded stub handlers (POST /bookings, POST /equipment/{equipmentId}/faults, PATCH /tickets/{ticketId}/status) applying the BR-013 role matrix.

Out (recorded, not built): sign-out, password reset, session lifetime tuning, real booking, fault and ticket logic, `activity_log` writes (stubs write nothing, the table arrives with the first real write story), equipment data on /equipment, ownership rules ("own" bookings, "any user and group" for Lab Manager) which only matter once real handlers exist.

## BR-013 role matrix on the stubs

This supersedes the earlier answer "enforce only the rules the story states". Source: BR-013 (Researcher: create and cancel own bookings, report faults, read own group credits. Lab Manager: everything a Researcher can for any user and group, plus reports and activity. Lab Technician: report faults and move tickets, read equipment. Auditor: read-only).

| Endpoint | Researcher | Lab Manager | Lab Technician | Auditor |
| --- | --- | --- | --- | --- |
| POST /bookings | 501 | 501 | 403 | 403 |
| POST /equipment/{id}/faults | 501 | 501 | 501 | 403 |
| PATCH /tickets/{id}/status | 403 | 501 (see open question) | 501 | 403 |

- 403 = `FORBIDDEN_ROLE` envelope, nothing written. 501 = `NOT_IMPLEMENTED` error envelope for an allowed role (the stub does nothing), with `X-Request-Id` and `meta.requestId`. 401 `UNAUTHENTICATED` when there is no session, checked before the role.
- Allowed roles per endpoint in code: bookings [Researcher, Lab Manager]; faults [Researcher, Lab Manager, Lab Technician]; tickets [Lab Technician, Lab Manager]. Anything not listed is denied (allow list, so a new role is denied by default).
- Lab Manager on PATCH /tickets: BR-013 does not list moving tickets for the Manager, but the Manager "can do everything a Researcher can ... plus reports and activity". The plan allows the Manager (501) as an assumption; if the strict reading is wanted (Technician only), only the allow list in `tickets/.../route.ts` and one test row change. Confirm at plan approval.

## Facts (recorded to state.json)

has_ui: true (login page, header, /equipment shell) · has_schema: true (new `profiles` table, grants and RLS, additive) · has_phi: false (synthetic data only, NFR-001; PHI scan and HIPAA audit skipped per CLAUDE.md) · has_figma: false (no Figma link on the ticket) · tiers_not_applicable: none (unit, api and e2e all apply)

## Approach

Follows Option A of brainstorm.md: one shared `requireRole` guard plus thin stub routes. Middleware only authenticates; handlers authorize.

1. Scaffold `frontend/` (first task, nothing else runs before it). Files are listed under "Scaffold files" below. Install the whole project package set now: `next`, `react`, `react-dom`, `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `vitest`, `@playwright/test` (then `npx playwright install chromium`), `eslint`, `eslint-config-next`, `prettier`, plus `tailwindcss` and `@axe-core/playwright` (styling and accessibility helper, for NFR-011 in later stories). `supabase` CLI is used for migrations and not installed globally.
2. Route constants and envelope helper: `frontend/src/utils/routes.ts` (PUBLIC_PATH.LOGIN, AUTHENTICATED_PATH.EQUIPMENT) and `frontend/src/utils/api-envelope.ts` (success and error envelope, `X-Request-Id`, `meta.requestId`, per `api_contract.yaml`; error helpers for 401, 403 and 501).
3. Supabase clients: `frontend/src/utils/supabase/server.ts` (cookie-bound server client), `frontend/src/utils/supabase/browser.ts` (login form) and `frontend/src/utils/supabase/proxy-client.ts` (session read inside the proxy). `@supabase/ssr` cookie defaults, no custom flags or lifetime.
4. Database: `supabase/migrations/20261219000001_profiles.sql` (additive, no DROP, TRUNCATE or DELETE):
   - Creates `profiles` with `user_id text primary key` (the package id, for example `'U-01'`, matching `data_model.md` and seed ids), `auth_user_id uuid not null unique references auth.users(id)` (link to the Supabase auth user), `email`, `display_name`, `role` enum Researcher / Lab Manager / Lab Technician / Auditor, `group_id` nullable. `group_id` has no foreign key yet because `lab_groups` belongs to a later story. Later tables keep using the text `user_id`.
   - `alter table profiles enable row level security`.
   - The select-own-row policy ("a signed-in user can select their own row", `using (auth_user_id = auth.uid())`) is created inside an idempotent `DO` block that first checks `pg_policies` for the policy name on `public.profiles` and only then runs `CREATE POLICY`. There is no `DROP POLICY` anywhere, so the migration needs no destructive approval and can be re-run.
   - Grants: `REVOKE ALL ON public.profiles FROM anon, authenticated;` then `GRANT SELECT ON public.profiles TO authenticated;`. Result: anon has no access, authenticated can only select (and RLS limits it to the own row); no insert, update or delete grants for app users.
   - Run `supabase db push --dry-run`, read it, then apply (additive, no approval stop).
5. Seed: `frontend/scripts/seed-users.ts` creates auth users and `profiles` rows for U-01..U-07 from the package seed file profiles.csv through the Supabase admin API (service role, from an environment variable, never committed), using the password from `SEED_USER_PASSWORD`. Each row stores `user_id` = the csv id (`U-01`) and `auth_user_id` = the created auth user id. Idempotent: existing users and profile rows are skipped, nothing is overwritten.
6. Auth proxy: `frontend/src/proxy.ts` (Next.js 16 name). Page request without session: redirect to /login. `/api` request without session: 401 envelope. Signed-in visit to /login redirects to /equipment. Matcher excludes `_next` and static assets. No auth logic in layouts.
7. Role guard: `frontend/src/utils/require-role.ts` exports `requireRole(allowedRoles)` that resolves the session user, reads `profiles.role` where `auth_user_id` = the authenticated user id (never a client value), and returns either the user (with text `user_id`) or a 401 / 403 `FORBIDDEN_ROLE` envelope. It is an allow list: a role not listed is denied. The pure decision function lives in the same file so it is unit tested.
8. Stub handlers (write nothing). Each calls `requireRole` first; a role that passes gets `501 NOT_IMPLEMENTED` through the error envelope helper:
   - `frontend/src/app/api/bookings/route.ts` (POST, allow Researcher and Lab Manager).
   - `frontend/src/app/api/equipment/[equipmentId]/faults/route.ts` (POST, allow Researcher, Lab Manager, Lab Technician).
   - `frontend/src/app/api/tickets/[ticketId]/status/route.ts` (PATCH, allow Lab Technician and Lab Manager; Researcher denied).
9. Login UI: `frontend/src/app/(public)/login/page.tsx` renders `frontend/src/components/login/index.tsx` (client component: e-mail and password form validated with zod, because CLAUDE.md names zod as the project validator; minimal inline generic error "Invalid e-mail or password"; redirect to /equipment on success).
10. Authenticated shell: `frontend/src/app/(private)/layout.tsx` (structure only) renders `frontend/src/components/hoc/header.tsx` (display name and role as separate text, for example "Rina Shah" and "Researcher"; reads `profiles` server-side by `auth_user_id`), and `frontend/src/app/(private)/equipment/page.tsx` is a shell with no equipment data. The root layout and global styles come from the scaffold.
11. Tests (titles carry `[TC-nnn][AC-nnn]`; fixed clock `2026-03-02T08:00:00Z`; tests that change data create their own `U-US001-nn` rows): `frontend/tests/unit/require-role.test.ts` (full 4 roles x 3 endpoints decision matrix) and `frontend/tests/unit/api-envelope.test.ts` (unit, includes 501 `NOT_IMPLEMENTED` envelope); `frontend/tests/api/role-guard.api.test.ts` (AC-003, AC-004, via `vitest.api.config.ts`); `frontend/playwright_tests/e2e/login.spec.ts` (AC-001, AC-002).

## Scaffold files

Files: `frontend/package.json` and `frontend/package-lock.json` (`npm ci`-ready), `frontend/tsconfig.json`, `frontend/next.config.ts`, `frontend/eslint.config.mjs`, `frontend/.prettierrc` (`endOfLine: lf`), `frontend/vitest.config.ts` (unit, `frontend/tests/unit`), `frontend/vitest.api.config.ts` (API tier required by `sdlc.config.json`), `frontend/playwright_tests/playwright.config.ts` (2 workers, long waits), `frontend/.env.example` (variable names only). Root layout `frontend/src/app/layout.tsx` and `frontend/src/app/globals.css` come from the scaffold. Seed input is `../LABBENCH_PACKAGE/seed/profiles.csv`.

## Data / API changes

Table `profiles` (new, additive): `user_id` text pk (e.g. `U-01`), `auth_user_id` uuid unique (FK to `auth.users`), `email`, `display_name`, `role`, `group_id`. RLS on; one select-own-row policy created via an idempotent DO-block existence guard (no `DROP POLICY`); `REVOKE ALL` from `anon` and `authenticated`, then `GRANT SELECT` to `authenticated`. No insert/update/delete grants for app users (seed uses the service role from an environment variable, never committed). Note: `data_model.md` says `user_id` is "= auth user"; this plan keeps the package text id in `user_id` and adds `auth_user_id` for the auth link, a small additive deviation.

Endpoints (stubs, contract paths unchanged): `POST /api/bookings`, `POST /api/equipment/{equipmentId}/faults`, `PATCH /api/tickets/{ticketId}/status`. Errors use the `api_contract.yaml` envelope: 401 `UNAUTHENTICATED` (no session), 403 `FORBIDDEN_ROLE` (role not allowed), 501 `NOT_IMPLEMENTED` (role allowed, logic arrives later). The contract names 401 but no code strings for 401 or 501; `UNAUTHENTICATED` and `NOT_IMPLEMENTED` are proposed here. Every response carries `X-Request-Id` and `meta.requestId`.

THARUN sign-off items (covered by plan approval, not separate stops):
- New database permissions: `profiles` RLS policy (select own row via `auth_user_id = auth.uid()`), `REVOKE ALL` from `anon` and `authenticated`, and `GRANT SELECT ON profiles TO authenticated`.
- Session and cookie handling: `@supabase/ssr` library defaults, no custom cookie flags or lifetime.

## Acceptance criteria coverage

| AC | How it is satisfied | How it is tested (unit/api/e2e) |
| --- | --- | --- |
| AC-001 | `frontend/src/proxy.ts` redirects a signed-out page request for /equipment to /login before any page renders | e2e `login.spec.ts` [TC-001][AC-001]: URL is /login and the DOM holds no equipment content |
| AC-002 | Login form signs in U-01 through Supabase, lands on /equipment, header shows display name and role from `profiles` (looked up by `auth_user_id`) | e2e `login.spec.ts` [TC-002][AC-002]: URL /equipment, header text exactly "Rina Shah" and "Researcher" |
| AC-003 | `requireRole` denies Auditor on all three stub handlers with 403 `FORBIDDEN_ROLE`; stubs write nothing | api `role-guard.api.test.ts` [TC-003][AC-003]: Auditor U-06 gets 403 on all three: status, code `FORBIDDEN_ROLE`, envelope, `X-Request-Id`, row counts unchanged; unit `require-role.test.ts` Auditor column |
| AC-004 | `requireRole` denies Lab Technician on POST /bookings with 403 `FORBIDDEN_ROLE`; stub writes nothing | api `role-guard.api.test.ts` [TC-004][AC-004]: Technician U-05 gets 403 on POST /bookings; unit `require-role.test.ts` |
| AC-003/AC-004 extension (BR-013 matrix, beyond the two stated ACs) | Same guard on the full matrix above | api (tagged with the nearest AC, [TC-003][AC-003] for denials, [TC-004][AC-004] for the Technician rows): Researcher U-01 gets 403 on PATCH /tickets; Researcher gets 501 `NOT_IMPLEMENTED` on POST /bookings and POST /faults; Lab Manager gets 501 on all three; Technician gets 501 on POST /faults and PATCH /tickets; each 501 asserts exact code, message envelope, `X-Request-Id` and no rows written. Unauthenticated gets 401 `UNAUTHENTICATED`. Unit: all 12 role x endpoint decisions asserted as 403 vs allowed |

## Risks and open questions

Assumptions carried from the brainstorm:
- Seed users come from `profiles.csv` (U-01..U-07); the U-08 mention in CLAUDE.md is ignored because the file has no U-08.
- The ticket says "Technician"; the data model role is `Lab Technician`. The plan uses `Lab Technician` in code and tests.
- Stubs write nothing; allowed roles get 501 `NOT_IMPLEMENTED`; no `activity_log` row is written because nothing is written. The log rule applies once real writes arrive.
- Role comes from `profiles` by authenticated user id (`auth_user_id`), never from the client.
- The BR-013 matrix is applied now (user decision, supersedes "enforce only stated rules").
- Seed passwords come from an environment variable; sign-out is out of scope.
- No time display in the header, so no clock use in this story.

Open at plan approval:
- Lab Manager on PATCH /tickets/{id}/status: assumed allowed (501); BR-013 is silent. Confirm or restrict to Technician only.
- `UNAUTHENTICATED` (401) and `NOT_IMPLEMENTED` (501) code strings are not in the package; confirm or rename.
- 501 for allowed roles is not in the contract; it is a deliberate placeholder removed when each real handler lands.

Risks:
- Scaffold is large and blocks everything; it is its own first task and later tasks depend on it.
- API tests need real sessions for Researcher (U-01), Lab Manager, Technician (U-05) and Auditor (U-06) on the online Supabase project; they need the seed step run first and `SEED_USER_PASSWORD` set. The Lab Manager user id is taken from `profiles.csv`.
- Later stories that join on `user_id` must use the text id, not the auth uuid.
- Next.js 16 `proxy.ts` naming follows the project structure rules; if the installed Next version still expects `middleware.ts`, the scaffold task adjusts the file name and notes the deviation.
