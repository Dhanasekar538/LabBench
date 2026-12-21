# Security audit - LAB-7 (group credits view)

**Verdict: CLEAR**

I reviewed the 11 files listed in `docs/LAB-7/.raw/change-files.txt`, plus `frontend/src/utils/require-role.ts`, which the new route calls.

## 1. Secrets and credentials - Pass
There are no credentials, keys or tokens in the changed files. The Supabase clients come from the existing `utils/supabase/*` helpers.

## 2. Input validation and injection - Pass
- `credits-query.ts` checks `groupId` (must not be empty) and `period` (`^\d{4}-(0[1-9]|1[0-2])$`) with zod. A bad value returns 400 `VALIDATION_ERROR`.
- The queries use the Supabase builder (`.eq`), which is parameterised. There is no SQL built from strings, no shell call and no file path built from input.
- The UI builds the fetch URL with `encodeURIComponent(groupId)`. None of the changed UI files use `dangerouslySetInnerHTML`.

## 3. Authentication and authorization - Pass
- `requireRole(["Researcher","Lab Manager","Auditor"])` runs on the server before any data is read (NFR-005).
- IDOR: a Researcher's own `profiles.group_id` is compared with the requested `groupId`. A mismatch returns 403 `FORBIDDEN_GROUP` before the group lookup, so a Researcher cannot tell which groups exist from 404 versus 403. Only Lab Manager and Auditor can read any group.
- `getGroupCredits` uses the service client, which bypasses RLS. It runs only after the authorization check and only for the checked `groupId`.
- In the page, `fixedGroupId` is only a convenience for the UI. The server enforces the rule on its own.

## 4. Dependencies - Needs clarification
This change adds no new package (it uses `zod`, which is already in the project). The auditor did not read `advisory.dependencies` in `checks-summary.json`, so this item is not marked as a pass. (The dispatcher's check run showed the frontend dependency audit as clean.)

## 5. Transport and API security - Pass / N/A
- Responses use the shared envelope with `requestId`. The 500 response has a generic message and no stack trace.
- Rate limiting and CORS are set across the whole project and were not changed here: N/A for this diff.

## 6. Cloud infrastructure - N/A
There are no migrations, grants, RLS changes or IAM changes.

## 7. Error handling - Pass
Unexpected errors are logged on the server as `{ requestId, code, message }` only, with no user id, name, e-mail or token. The client gets `INTERNAL_ERROR` with a generic message.

## 8. Session management - N/A
Session and cookie handling was not changed. The header and page only call `supabase.auth.getUser()`.

## Data exposure (CLAUDE.md rule 3)
The ledger select is `entry_id, entry_type, amount, booking_id, created_at`. It has no user id or name columns, so another researcher's identity is not exposed.

## Other governance notes
- The time comes from `getNow(request)` (the injectable clock). No route reads the wall clock.
- No `activity_log` write is needed because this is a read.

## Auto-escalation triggers
None fired. There are no auth or session changes, no encryption, no new external services, no IAM changes and no PHI.
