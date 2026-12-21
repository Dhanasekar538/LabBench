# Security audit: LAB-3 (equipment availability)

Verdict: **CLEAR**. 0 P0, 0 P1, 0 P2, 1 P3.

## Checklist
1. Secrets: Pass. `SUPABASE_SERVICE_ROLE_KEY` is read only in `frontend/src/utils/supabase/service.ts` (server code). The seed password comes from the `SEED_USER_PASSWORD` env in the tests. No hardcoded keys. P3: add a `server-only` guard (F-001).
2. Input validation and injection: Pass. `date` is validated by zod plus a strict regex and a round-trip check. `equipmentId` goes only into parameterized supabase-js `.eq()` filters and is `encodeURIComponent`-encoded in client URLs. React escapes output, with no `dangerouslySetInnerHTML`.
3. AuthN/AuthZ: Pass. The route calls `requireRole([...all four roles])` before any service-role query. Names are added only for Lab Manager and Auditor (`canSeeNames`). Researchers get the group code or "You". No user_id goes into the response (API and unit tests assert this). The page sits under `(private)`.
4. Dependencies: No new dependencies.
5. Transport/API: Pass. Errors use the envelope with generic messages. The 500 path hides the DB error text. Rate limiting is not in scope for this repo (pre-existing, project-wide).
6. Cloud/DB: Pass. The new `bookings` table has RLS enabled and the `bookings_select_own` policy maps through `profiles.auth_user_id = auth.uid()`. Grants: anon and authenticated revoked, then select granted to authenticated and full DML to service_role. The sign-off owner approved these at plan approval, so no escalation. The migration is additive: the seed uses `on conflict do nothing`.
7. Error handling: Pass. try/catch returns a generic INTERNAL_ERROR.
8. Session: not modified.

## Other checks
- Injectable clock: `getNow` honours `X-Test-Now` only when `NODE_ENV !== "production"`. Pass.
- No logging of sensitive values. No file upload or path handling.

## Findings
- F-001 (P3) `frontend/src/utils/supabase/service.ts:1`: the service-role client module is not guarded against client-bundle import. Evidence: `import { createClient } from "@supabase/supabase-js";`. Fix: add `import "server-only";` as the first line of `service.ts` (and `availability-service.ts`).

## Escalation triggers
None fired. Auth/session code was not changed. The new grants and RLS were signed off at plan approval.
