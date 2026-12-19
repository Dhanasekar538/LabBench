# Brainstorm: LAB-1 Sign in with a lab role

## Understanding

### Stated

Story US-001 (FR-001, NFR-005): a lab member signs in and is limited to what their role allows, so equipment, credits and tickets are protected.

- AC-001 [E2E]: a visitor who is not signed in and opens /equipment is redirected to /login, and no equipment data is rendered.
- AC-002 [E2E]: seeded user U-01 (Researcher) submits correct credentials, lands on /equipment, and the header shows "Rina Shah" and the role "Researcher".
- AC-003 [API]: an Auditor sending POST /bookings, POST /equipment/{id}/faults or PATCH /tickets/{id}/status gets 403 FORBIDDEN_ROLE on each, and nothing is written.
- AC-004 [API]: a Technician sending POST /bookings gets 403 FORBIDDEN_ROLE.

Answers from the user:

1. Thin guarded stub routes for POST /bookings, POST /equipment/{id}/faults and PATCH /tickets/{id}/status that only run auth and the role check.
2. Enforce only the stated rules (Auditor denied on all three, Technician denied on POST /bookings). Other roles stay allowed. The remaining role matrix is a later story's decision.
3. Middleware redirects pages to /login. API routes return 401 in the error envelope. Handlers re-check the role on the server.
4. @supabase/ssr defaults for cookies, with no custom flags or lifetime.
5. Minimal inline login error only. No sign-out; recorded as out of scope.

This story also scaffolds `frontend/` first (CLAUDE.md "Before each story"): Next.js app, lockfile, Supabase client, Prettier (lf), `vitest.config.ts`, `vitest.api.config.ts`, and `playwright_tests/playwright.config.ts`.

### Assumptions

- Seed users come from `profiles.csv` (U-01..U-07). That file wins over the U-08 mention in CLAUDE.md (source: answer note).
- The stub routes write nothing and return a placeholder success body for allowed roles. Real behavior comes in later stories (source: answer 1).
- Allowed roles on the stubs are not further restricted, for example Lab Manager or Researcher on POST /bookings (source: answer 2).
- Error responses use the `api_contract.yaml` envelope with `X-Request-Id` and `meta.requestId` (source: CLAUDE.md rule 7).
- Role is read from the `profiles` table by the authenticated user id, not from a client-supplied value (source: inference from NFR-005).
- Auth is Supabase email and password. Seed passwords come from an environment variable (source: CLAUDE.md).
- Header time or date display is not needed in this story (source: inference).
- The mutating stubs write no `activity_log` row because they write nothing. The log rule applies when later stories add real writes (source: inference).

## Scope

architectural: it creates the app scaffold, the auth session, the middleware and the shared role-guard that every later mutating handler depends on.

## Options

### Option A: Shared guard helper plus thin stub routes

- Approach: Scaffold `frontend/`. Add a Supabase SSR client helper and Next.js middleware that redirects unauthenticated page requests to /login and returns a 401 envelope for /api paths. Add a reusable `requireRole(allowedRoles)` helper that handlers call after resolving the session user and their `profiles.role`. Add the login page, a header showing name and role, a protected /equipment shell, and the three stub route handlers that call the guard.
- Trade-offs: The guard is built once and reused by US-002 onward, so NFR-005 is enforced on the server in one place. It needs a little more design now. The stubs add throwaway code that later stories replace.
- YAGNI cuts: no full role matrix, no sign-out, no password reset, no session refresh tuning, no real booking, fault or ticket logic.

### Option B: Role checks inline in each handler

- Approach: Same scaffold, middleware and login page. Each of the three stub handlers reads the session and compares the role itself.
- Trade-offs: This is the least code today. The role logic is duplicated and will drift across handlers, which risks the NFR-005 control the story exists to protect.
- YAGNI cuts: same as Option A, plus no shared helper.

### Option C: Middleware-only role enforcement

- Approach: Middleware also checks the role against a route table and blocks 403 before a handler runs. Handlers do not re-check.
- Trade-offs: Enforcement is central and simple. It breaks the project rule that every mutating handler checks the role itself (CLAUDE.md rule 1, answer 3) and makes the handler unsafe if the matcher is misconfigured. Middleware also has awkward access to the profile role lookup.
- YAGNI cuts: no helper, no handler checks.

## Recommendation

Chosen: Option A

A single shared guard satisfies the server-side role rule from NFR-005 with the least duplication, and later stories can reuse it with different role lists. Middleware keeps its narrow job of authentication only.

- Option B lost: duplicated checks drift and weaken the control.
- Option C lost: it contradicts the required handler-level role check.

## Design

### Architecture

Next.js App Router under `frontend/`. Supabase Auth with `@supabase/ssr` cookie sessions at library defaults. Middleware authenticates. Route handlers authorize. Roles live in `profiles` (Researcher, Technician, Lab Manager, Auditor, per the package).

### Components

- Scaffold: `package.json` with the full expected dependency set, lockfile, `tsconfig`, Prettier (`endOfLine: lf`), ESLint, `vitest.config.ts` (unit, `frontend/tests/unit`), `vitest.api.config.ts`, `playwright_tests/playwright.config.ts` (2 workers, long waits). It is the first task and nothing else runs before it.
- Supabase clients (server and browser): create sessions from environment variables, and are used by middleware, login and handlers.
- Middleware: for page routes without a session, redirect to /login. For /api routes without a session, return 401 in the envelope. It depends on the Supabase client.
- `requireRole` guard: resolves the user and role, returns 403 FORBIDDEN_ROLE in the envelope when the role is not allowed, and sets `X-Request-Id`. Used by all three stubs.
- Response and envelope helper: builds the error envelope and `meta.requestId` for every response.
- Login page: email and password form with a minimal inline error message. Redirects to /equipment on success.
- Header: shows the user's display name and role. Rendered on /equipment.
- /equipment page: authenticated shell with no equipment data beyond what AC-002 needs.
- Stub handlers: POST /bookings (deny Auditor and Technician), POST /equipment/{id}/faults (deny Auditor), PATCH /tickets/{id}/status (deny Auditor). They write nothing.
- Seed step: creates auth users for U-01..U-07 with a password from an environment variable. Any new tables or grants are additive and are checked with `supabase db push --dry-run` first.

### Data flow

Login submit goes to Supabase sign-in, which sets the session cookie, and the browser lands on /equipment. On each request, middleware checks the session. The handler then calls `requireRole`, which loads `profiles.role` for the user id and either returns 403 or continues to the stub response.

### Error handling

- No session, page request: 302 to /login, with no data in the body.
- No session, API request: 401 envelope.
- Wrong role: 403 `FORBIDDEN_ROLE` envelope, with nothing written.
- Bad credentials: inline login error with generic text that does not reveal whether the e-mail exists.
- Every response carries `X-Request-Id` and `meta.requestId`.

### Testing

- AC-001 (TC-001): e2e (Playwright) opens /equipment signed out, asserts the redirect to /login and that no equipment content is in the DOM.
- AC-002 (TC-002): e2e logs in as U-01, asserts the URL is /equipment and the header text is exactly "Rina Shah" and "Researcher".
- AC-003 (TC-003): API tier (`vitest.api.config.ts`) signs in as an Auditor, calls all three endpoints, and asserts 403, the code `FORBIDDEN_ROLE`, the envelope, and that no rows changed.
- AC-004 (TC-004): API tier signs in as a Technician, calls POST /bookings, and asserts 403 `FORBIDDEN_ROLE`.
- Unit tier covers the guard decision function and envelope builder. Test titles carry `[TC-nnn][AC-nnn]`.
