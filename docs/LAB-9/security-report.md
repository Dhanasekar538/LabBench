# Security audit: LAB-9

Verdict: **CLEAR**. P0: 0, P1: 0, P2: 0, P3: 1.

Method: read-only review of the saved diff and its direct helpers. Nothing was run by this audit.

## Checklist

| Area | Result | Basis |
| --- | --- | --- |
| Secrets and credentials | Pass | No secrets in the diff. Tests read the password and keys from environment variables. Git history was not scanned by this audit. |
| Input validation and injection | Pass, one P3 (F-001) | `status` is checked against an allow list, a non-numeric or oversized `If-Match` becomes null (stale), values go through the query builder or bound RPC parameters, no dynamic SQL. |
| Authentication and authorization | Pass | GET allows Lab Technician, Lab Manager and Auditor. PATCH allows Lab Technician only. `requireRole` runs before data access; actor id and role come from the session. |
| Direct object references | Pass | Tickets are shared work items; there is no per-user ownership to bypass. |
| Identity exposure (code rule 3) | Pass | `reported_by` is returned only for Lab Manager and Auditor; the RPC result omits it. |
| Dependencies | Pass | No dependency added; the dependency advisory check is clean. |
| Errors and logging | Pass | Fixed client messages; logs hold the request id and database code or message. |
| CSRF | Pass | PATCH requires `If-Match`, which forces a preflight cross-origin. |
| Test clock | Pass | `X-Test-Now` is ignored in production. |
| Rate limiting | Needs clarification | None found in the app; not introduced by LAB-9. |
| TLS, cookie flags, session expiry | Needs clarification | Not changed here. |

## Database permissions

- `ticket_events`: row level security on, no policy; `service_role` gets select and insert only. Deleting a ticket removes its steps through `on delete cascade`.
- `advance_ticket`: security definer with fixed `search_path`; execute granted to `service_role` only.
- The function trusts `p_actor_id` and `p_actor_role`, acceptable because only the service role can call it.

## Escalation triggers

None recorded. The new grants are on this story's own objects and were signed off by THARUN at plan approval.

## Findings

- **F-001 (P3)** `frontend/src/app/api/tickets/[ticketId]/status/route.ts:73`: a ticket id containing `%00` should give a generic 500 instead of 404. Nothing is saved or leaked. Found by reading, not reproduced.
