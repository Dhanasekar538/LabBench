# Security audit: LAB-11

**Verdict: CLEAR.** No P0, P1 or P2 findings. One P3 in test tooling. This was a read-only code review; nothing was executed.

## Finding

- **F-001 (P3)** `frontend/tests/api/helpers/session.ts:76`: live session cookies for synthetic users are cached in plaintext in the OS temp folder and never cleaned up. File modes give no protection on Windows. Fix: remove the cache on teardown, or do not store the refresh token.

## Checklist

| Area | Result | Basis |
| --- | --- | --- |
| Secrets and credentials | Pass | Keys and the seed password come from environment variables. The secret scan passed. `.env` and `.env.*` are in `.gitignore`. Git history was not inspected. |
| Input validation and injection | Pass | The activity cursor is decoded, then `at` and `id` are checked against zod datetime and GUID patterns before they enter the PostgREST `.or()` filter. Report dates and enums are validated and the range is limited to 92 days. |
| XSS | Pass | React escapes all output; no raw HTML rendering. |
| CSV formula injection | Pass | Cells starting with `=`, `+`, `-` or `@` get an apostrophe, then CSV quoting. |
| Authentication and authorization | Pass | Both routes call `requireRole(["Lab Manager", "Auditor"])` before parsing input or using the service-role client. |
| Data exposure | Pass | `actor_id` is not selected from `activity_log`. The report returns equipment or group totals only. |
| Dependencies | Pass | No manifest or lockfile is in the change. |
| Error handling | Pass | Clients get a generic 500 with a request id. |
| RLS and database permissions | N/A | No migration, table, grant or policy in this change. |
| Session management and CSRF | N/A | No application session code changed; both new endpoints are read-only GETs. |
| File upload, path traversal, deserialisation | Pass | No uploads or user-built file paths. |

## Auto-escalation triggers

None fired. The nearest is session handling: `frontend/tests/api/helpers/session.ts` and API test sign-in code changed, in test code only.

## Needs clarification (not judged as passes)

- Rate limiting: none is visible in the two new handlers.
- Transport and cloud configuration are not visible in this change.
- The CSV response sets no `Cache-Control` header. If a shared cache or CDN will sit in front of the app, confirm it does not store authenticated responses.
