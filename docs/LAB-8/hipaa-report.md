# HIPAA audit: LAB-8 Report an equipment fault

**Verdict: CLEAR** (0 findings, 0 escalation triggers)

## Basis

CLEAR here means no PHI was found in the change. It does not certify the system for handling PHI. The project is synthetic-data only (CLAUDE.md, NFR-001), and the plan approval in state.json records "has_phi false confirmed(synthetic data only)".

Reviewed by reading only: the full diff (15 files), `frontend/src/utils/require-role.ts`, `docs/LAB-8/plan.md`, and a health-term search over `frontend/src`, `supabase/migrations` and the top-level LAB-8 docs. The search's only hits were the `has_phi: false` statements in `plan.md` and `plan-decision-brief.html`. Nothing was executed.

## Data in scope

| Data | Where | PHI? |
| --- | --- | --- |
| Reporter id and role (`U-07`, `Researcher`) | `maintenance_tickets.reported_by`, `activity_log` | No, synthetic staff id |
| Fault severity, status, times, equipment id | `maintenance_tickets`, API response | No, equipment data |
| Fault description (free text, 10 to 500 characters) | `maintenance_tickets.description`, API response | No, intended for equipment faults; seed and test values describe equipment only |
| Sign-in e-mails in tests (`@labbench.test`) | API and e2e tests | No, synthetic accounts |

## Checklist

| Section | Result | Notes |
| --- | --- | --- |
| 1. PHI inventory | N/A | No PHI fields. No retention period applies to synthetic data (CLAUDE.md) |
| 2. Encryption | N/A | No PHI stored or sent. Hosting encryption cannot be judged from code and was not checked |
| 3. Leakage prevention | Pass | No patient names, MRN, SSN, DOB, phone numbers or diagnosis codes in code, comments, seed rows or tests. The new route logs only `requestId`, error `code` and `message`, not the description or user id. Unexpected errors return a generic 500. The URL carries only the equipment id. The change adds no localStorage, sessionStorage or analytics use. Git history was not scanned |
| 4. Access control | Pass for the code; session timeout and MFA N/A | `requireRole` runs before the body is read. The table has row level security on and is revoked from `anon` and `authenticated`; `report_fault` is executable by `service_role` only |
| 5. Audit logging | N/A for PHI | The write is still logged: `fault.report` and `equipment.status_change` are written in the same transaction as the ticket |
| 6. Third-party services | N/A | The change adds no new service. No PHI is sent, so no BAA is needed |
| 7. API security | N/A for PHI | Authentication, server-side role check and input validation are present. The diff adds no rate limiting; that item applies only to PHI endpoints |
| 8. De-identification | N/A | Data is synthetic, not de-identified |
| 9. Incident response | N/A | No PHI |

## Notes (not findings)

- The description is free text, so a user could type personal or health information into it. That is outside its purpose and not a concern while data is synthetic. If real data is ever used, set `has_phi` again and repeat this audit, including the N/A items.
- `plan-decision-brief.html` line 129 says no HIPAA audit runs. One has now run; the has_phi decision is unchanged.
