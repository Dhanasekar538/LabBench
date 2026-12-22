# Security audit: LAB-10

**Verdict: CLEAR - no security issues found in the change.**

Method: read-only review of the 8 changed files, the fault and booking routes that call them, and the earlier migrations that defined `report_fault`, `create_booking` and `cancel_booking`. Nothing was executed; the live database was not queried.

## Checklist

| Area | Result | Basis |
| --- | --- | --- |
| 1. Secrets | Pass | Tests read `SEED_USER_PASSWORD` and `SUPABASE_SERVICE_ROLE_KEY` from the environment. `checks-summary.json` reports the secret scan as pass (101 files). Git history was not checked separately. |
| 2. Input validation and injection | Pass | The fault route validates the body with `parseFaultReport`. Values reach the database as RPC parameters and the functions use no dynamic SQL. The Rebook link applies `encodeURIComponent` to the equipment id and React escapes the text. No shell or file path use. |
| 3. Authentication and authorization | Pass | `POST /api/equipment/{equipmentId}/faults` requires Researcher, Lab Manager or Lab Technician on the server; `POST` and `GET /api/bookings` require Researcher. Reporter id and role come from the session, not the body. None of these checks changed. |
| 3. Direct object references | Pass | `affectedBookings` returns booking ids only, with no user id, name or group, as `api_contract.yaml` specifies. Knowing an id does not allow cancelling: `cancel_booking` checks the owner, or the Lab Manager role. |
| Database functions | Pass | Both are `security definer` with a fixed `search_path`. Signatures are unchanged, and execute is revoked from public, anon and authenticated and granted only to `service_role`, the same as before. The only logic change in `create_booking` is the `for share` lock on the equipment row. |
| RLS on new tables | N/A | No new table; no policy change. |
| Credit integrity | Pass | Only Confirmed bookings are selected, under a row lock, so repeat reports do not refund twice. `cancel_booking` locks the same booking row and refuses NeedsReschedule. |
| Audit trail | Pass | Each flagged booking gets an `activity_log` row with the reporter, role and request id in the same transaction. |
| 4. Dependencies | Pass | None added. The frontend advisory is `clean`. The backend advisory is `skipped` (no requirements.txt); the change has no Python files. |
| 5 and 7. Error handling | Pass | Unexpected errors return a fixed 500 message; details are logged on the server with the request id. |
| Test clock | Pass | `X-Test-Now` is ignored when `NODE_ENV` is production, so a caller there cannot move `p_now` to flag started bookings. |
| 6. Cloud and IAM | N/A | No infrastructure change. |
| 8. Sessions | N/A | Not modified. |
| FHIR, SMART, PHI | N/A | Synthetic, non-health data. |

## Needs clarification (not passes, not caused by this change)

- **Rate limiting:** none seen in the fault or booking routes; a platform-level limit cannot be judged from the code. It matters somewhat more now, because one Critical report by any permitted role flags and refunds all future bookings on that equipment. That effect is what the story specifies.
- **CSRF and cookie flags:** the session cookie configuration was outside the changed files and was not inspected.
- **Live database state:** grants and function bodies were judged from the migration files, not from the remote project.

## Auto-escalation triggers

None fired. There is no authentication, session, encryption, external service, IAM or dependency change. The migration repeats the existing revoke and grant statements for the same function signatures and does not widen access.
