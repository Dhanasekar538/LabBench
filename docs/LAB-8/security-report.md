# Security audit: LAB-8 Report an equipment fault

Verdict: **CLEAR**. 0 P0, 0 P1, 0 P2, 1 P3.

Scope: the 15 changed files plus the direct helpers `require-role.ts`, `clock.ts`, `api-envelope.ts`, `supabase/service.ts`, `supabase/server.ts` and `proxy.ts`. This was a read-only code review; nothing was executed.

## Checklist

1. **Secrets: pass.** Tests read `SEED_USER_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY` and the anon key from the environment. The recorded secret scan passed. `.env` files are ignored by git. Git history was not searched by this audit.
2. **Input validation and injection: pass, with one P3.** Severity is an allow list and the description is 10 to 500 characters, enforced in the route and again by database checks. Values go to the RPC as parameters, and the function has no dynamic SQL. React escapes the text, and the change has no raw HTML, shell command or file path built from input.
3. **Authentication and authorisation: pass.** `requireRole(["Researcher", "Lab Manager", "Lab Technician"])` runs on the server before the body is read. No session gives 401 and an Auditor gives 403. The reporter id and role come from the session profile, never from the body. `reportedBy` in the response is always the caller's own id.
4. **Dependencies: pass.** No package is added. The frontend dependency advisory is `clean`; backend is `skipped` (no Python code).
5. **Transport and API: pass for this change.** Errors use the envelope with generic messages.
6. **Database permissions: pass.** `maintenance_tickets` has row level security on, no policy, and `revoke all` from `anon` and `authenticated`. `report_fault` is `security definer` with `set search_path = public, pg_temp`; execute is revoked from `public`, `anon` and `authenticated` and granted to `service_role` only.
7. **Error handling and logging: pass.** The 500 response hides the database message. The server log holds the request id, error code and error message.
8. **Session and CSRF: pass for this change.** Session handling is unchanged. CSRF protection relies on the session cookie being `SameSite=Lax`, the `@supabase/ssr` default.

## Findings

- **F-001 (P3)** `frontend/src/utils/fault-rules.ts:35`: a description containing `\u0000` passes the parser and should fail in Postgres, giving 500 instead of 400. Nothing is saved or leaked. Not reproduced.

## Auto-escalation triggers

None fired. The change grants the existing `service_role` access to one new table and one new function; it changes no cloud IAM role and no existing grant. THARUN's sign-off is recorded with the plan approval, and the migration matches the grants listed in the approved plan.

## Needs clarification (not defects of this change)

- Rate limiting: none is visible for any route. Any signed-in non-Auditor can create unlimited tickets, and one Critical report takes an instrument offline (required by AC-040).
- `HttpOnly`: the `@supabase/ssr` default is `httpOnly: false`; unchanged here.
- TLS, CORS and cloud settings cannot be judged from the diff.
- The applied grants on the remote database were not checked; only the migration text was read.
