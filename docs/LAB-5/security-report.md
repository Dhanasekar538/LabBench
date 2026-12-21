# Security audit: LAB-5

Verdict: **CLEAR**. No findings and no escalation triggers.

## Does the migration implement the approved permission model?
Yes.
- Row level security is on for `certifications`, `lab_groups`, `credit_ledger` and `activity_log`.
- `revoke all ... from anon, authenticated` is applied on each table. `authenticated` gets only SELECT on `certifications`, `lab_groups` and `credit_ledger`. `activity_log` has no `authenticated` grant. Writes go to `service_role` only.
- Read policies map the user through `profiles.auth_user_id = auth.uid()`. A researcher can read only their own group's ledger, their own group and their own certifications.
- `create_booking` is `security definer` with `set search_path = public, pg_temp`. Execute is revoked from public, anon and authenticated and granted to `service_role` only.
- A per-group advisory lock is taken before the balance is read, so parallel bookings by one group are serialised. An exclusion violation maps to `SLOT_CONFLICT`.

## Checklist
1. Secrets: pass. Tests read `SEED_USER_PASSWORD` and `SUPABASE_SERVICE_ROLE_KEY` from the environment only.
2. Injection: pass. No dynamic SQL; parameterised queries; zod validation; `Idempotency-Key` required and limited to 255 characters.
3. Authentication and authorization: pass. POST and GET both check the Researcher role on the server. The user id comes from the session, credits are priced on the server, the replay lookup is scoped to the caller, and the bookings list filters on the caller's user id.
4. Dependencies: no new packages.
5. Transport and API: pass for error leakage. Unknown errors return a generic 500; details are logged on the server only.
6. Cloud and database privileges: pass, least privilege as approved.
7. Error handling: pass. `SLOT_CONFLICT` details contain only the conflicting time window, so no other researcher's identity is exposed.
8. Session: not applicable; no session or cookie change.

## Needs clarification (not findings)
- Rate limiting on `POST /bookings` and CORS configuration are not part of this change.
