# Security audit: LAB-4 (POST /api/bookings/quote)

Verdict: **CLEAR**. No findings. No auto-escalation trigger fired.

## Scope
These files: frontend/src/app/api/bookings/quote/route.ts, frontend/src/utils/quote-service.ts, quote-query.ts, quote-pricing.ts, frontend/src/types/quote-type.ts, and the unit and API tests. The direct caller frontend/src/utils/require-role.ts was also read.

## Checklist
### 1. Secrets
- Pass. The tests read credentials only from env: `process.env.SEED_USER_PASSWORD!`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. No literal passwords, keys or tokens. The seed e-mails are synthetic `@labbench.test` addresses (NFR-001).

### 2. Input validation and injection
- Pass. A zod schema checks the body: `equipmentId` must be a non-empty string, and `start`/`end` must be ISO UTC strings matching a strict regex. `validateSlotShape` then applies BR-001.
- Pass. A body that is not JSON returns 400 VALIDATION_ERROR. The details list only field paths, not values.
- Pass. `equipmentId` reaches the database only through the Supabase query builder `.eq("equipment_id", input.equipmentId)`, which is parameterised by PostgREST. No SQL is built from strings, and there is no shell, file path or HTML output.

### 3. Authentication and authorization
- Pass. The first statement of the handler is `requireRole(["Researcher"])`, which checks the role on the server (NFR-005). The API tests show 401 when signed out and 403 FORBIDDEN_ROLE for Lab Manager and Auditor.
- Pass. `createServiceClient()` is called only inside `getQuote`, which runs after the role check and after validation.
- Pass (no IDOR). `userId` comes from `guard.user.userId`, which `requireRole` takes from the profile of the session user it gets with `supabase.auth.getUser()`, never from the request body. The ledger read is limited to the caller's own `profile.group_id` and the period. The client cannot choose a group or user.
- Pass (governance control 3). The response holds only `credits`, `breakdown` (slotStart, rate, multiplier), `balance` and `balanceAfter`. There is no user id, name or group id, and a test asserts this.

### 4. Dependencies
- No new dependencies (zod and @supabase/* were already there).
- Note from the auditor: the dependency advisory in `docs/LAB-4/checks-summary.json` was not part of the audit input and was not reviewed here.

### 5. Transport and API security
- Pass. Error bodies use the envelope with fixed messages and carry no stack or internal paths.
- Note from the auditor: there is no rate limiting on this endpoint. The checklist asks for it, but nothing in the package or project rules sets it up for any route. It is project-wide and not added by this change.
- N/A: CORS and HTTPS are not changed.

### 6. Cloud infrastructure
- No grants, RLS, IAM or migrations changed.
- The service-role client is used for read-only selects of the columns the route needs (`credits_per_slot`, `group_id`, `amount`).

### 7. Error handling
- Pass. Unexpected database errors become a generic 500 INTERNAL_ERROR with "The server could not complete the request". A unit test asserts that the body leaks neither the error code nor its message.
- Pass. The server-side log is `{ requestId, code, message }` only, with no user id, e-mail or token.
- Pass. Only the missing-table errors (42P01, PGRST205 or the schema-cache message) fall back to balance 0, and only on the credit_ledger read. Every other error is rethrown, so it is not swallowed.

### 8. Session management
- N/A. No session, cookie or auth-flow changes.

## Auto-escalation triggers
None fired. There are no auth or session changes, no encryption, no new external service, no IAM changes and no PHI.
