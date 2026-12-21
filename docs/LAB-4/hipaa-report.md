# HIPAA audit: LAB-4 (POST /api/bookings/quote)

**Verdict: CLEAR.** No health data or patient identifiers are handled, logged or stored. There are no findings.

## Why this audit ran
The PHI scan matched only the word 'phi' in docs/LAB-4/plan.md, in the sentence where the plan says there is no PHI. CLAUDE.md says this is not a PHI project: the data is synthetic lab-equipment booking data.

## What data the change handles
- Equipment id and `credits_per_slot` (from `equipment`)
- The caller's `group_id` (from `profiles`, read by `user_id`)
- `credit_ledger.amount` for that group and month
- Slot times (UTC)

None of these is a patient name, DOB, MRN, diagnosis, medication, lab result or clinical note. The user id is an internal staff or researcher identifier. It is used only for the server-side lookup and is not returned. A test checks this: "the 200 body exposes no user id, name or e-mail".

## Active scan of the diff
- **Test fixtures:** frontend/tests/api/quote.api.test.ts uses synthetic seed e-mails in the reserved `.test` domain (NFR-001). No medical data comes with them. Not PHI.
- **Passwords:** the seed password comes from `process.env.SEED_USER_PASSWORD` and is not hard-coded.
- **Logging:** the route logs only `{ requestId, code, message }` from a database error. There is no user id, name or e-mail in the log. Database error messages can name tables but carry no row data. Not PHI.
- **Hard-coded identifiers:** no MRN, SSN, DOB, phone numbers or diagnosis codes anywhere in the diff.

## Checklist
| Section | Result |
|---|---|
| 1 PHI inventory | N/A: no PHI fields. Only the minimum columns are selected (`credits_per_slot`, `group_id`, `amount`). |
| 2 Encryption | N/A: no PHI. The Supabase platform default applies. |
| 3 Leakage prevention | Pass: the scan above found nothing. The 500 body is generic, and the URL carries no identifiers (POST body only). |
| 4 Access control | N/A for PHI. For reference: `requireRole(["Researcher"])` is enforced on the server, and there are tests for 401 and 403. |
| 5 Audit logging | N/A: this read-only endpoint touches no PHI. Project policy is that reads are not logged. |
| 6 Third parties | N/A: no PHI leaves the system. |
| 7 API security | N/A for PHI. Authentication and Zod validation are present. |
| 8 De-identification | N/A. |
| 9 Incident response | N/A: not a PHI system. |

No item needs clarification.
