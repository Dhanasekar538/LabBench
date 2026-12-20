# Security audit: LAB-2 (GET /api/equipment, equipment table)

Verdict: **CLEAR**. 1 P3 hygiene finding; no P0, P1 or P2.

Scope: the 14 files in docs/LAB-2/.raw/change-files.txt. The auth, session and proxy files that show as modified in the worktree are not in this change set, so they were not audited and do not trigger escalation here.

## Checklist
### 1. Secrets and credentials
- Pass: the change set contains no credentials. The secret scan in checks-summary.json passed (0 findings, 46 files scanned). The seed migration holds only equipment rows, with no users or passwords.

### 2. Input validation and injection
- Pass: zod validates the query. `status` is limited to an enum. Filters use the parameterised PostgREST builder (`.eq`, `.ilike`), and `escapeLike` escapes LIKE wildcards in `q`. No raw SQL is built from user input.
- Pass (XSS): no `dangerouslySetInnerHTML`, `innerHTML` or `eval` in frontend/src. React escapes the output.
- N/A: no shell commands, no file paths, no FHIR.
- P3 F-001: `q` has no length cap.

### 3. Authentication and authorization
- Pass: the route calls `requireRole([...all four roles])` on the server before it reads any data. Unauthenticated callers get the guard's response.
- Pass: the query goes through the request-scoped server Supabase client, so RLS applies. The migration enables RLS, runs `revoke all` from anon and authenticated, and then grants only `select` to authenticated. The policy is `using (true)` for authenticated users. Equipment is shared catalogue data with no owner column, so there is no IDOR risk, and no researcher ids or names are returned (project rule 3).
- Note (THARUN sign-off): CLAUDE.md requires THARUN to sign off new grants and RLS policies during planning. This audit did not check that the sign-off is in the approved plan. That needs clarification by the dispatcher. It is not a security defect.

### 4. Dependencies
- Pass: the frontend dependency advisory is `clean`. No new packages appear in this change set.

### 5. Transport and API security
- Pass: error responses use the generic envelope. The 500 path swallows the internal error message (`catch {}` returns "The server could not complete the request"). The 400 path returns only field names.
- Needs clarification: no rate limiting is visible on the route. This applies to the whole project, not only this change.
- N/A: no CORS configuration is changed.

### 6. Cloud infrastructure
- Pass: the only database permission change is a least-privilege `select` grant to authenticated and a revoke from anon. No IAM or service accounts are touched.

### 7. Error handling
- Pass: no stack traces or internal details reach the client. The Supabase error text is thrown inside the service, but the route turns it into a generic 500.

### 8. Session management
- N/A: no session or cookie code is in this change set.

## Auto-escalation triggers
None fired. No auth or session handling, encryption, external integration, IAM, PHI dependency or FHIR change is in scope.
