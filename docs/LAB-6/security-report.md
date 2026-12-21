# Security audit: LAB-6 (cancel a booking)

Verdict: **CLEAR**. No findings (P0 0, P1 0, P2 0, P3 0). No auto-escalation trigger fired.

Scope: `POST /api/bookings/[bookingId]/cancel`, `cancel-service.ts`, the `cancel_booking` RPC migration, the `listMyBookings` change, the My bookings UI and the tests.

## Checklist
- **Secrets:** pass. Tests read `SEED_USER_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from the environment. Seed e-mails use `@labbench.test`.
- **Input validation and injection:** pass. `If-Match` must match `^\d{1,9}$` after quotes are removed (missing header 428, other values 412). The RPC gets bound parameters; the UI encodes the id with `encodeURIComponent`; no `dangerouslySetInnerHTML`.
- **Authentication and authorisation:** pass. `requireRole(["Researcher","Lab Manager"])` runs on the server first (Auditor 403, no session 401). The owner check runs inside the RPC while the row is locked (`for update`), so there is no IDOR. The RPC is `security definer` with a fixed `search_path`; EXECUTE is revoked from `public, anon, authenticated` and granted only to `service_role`.
- **Dependencies:** no new package.
- **Error handling:** known RPC codes map to fixed messages; anything else is a generic 500 with only requestId, code and message logged.
- **Session and CSRF:** session handling unchanged. The custom `If-Match` header requires a CORS preflight for cross-site calls.

## Project governance (CLAUDE.md)
Server-side role check: pass. `activity_log` row in the same transaction: pass. Refund ledger row: pass (written when the refund is above 0). No other researcher's id or name exposed: pass. Injectable clock (`p_now` from `getNow`): pass.

## Notes
- The new database permission (EXECUTE on one function for `service_role`) is signed off by THARUN at plan approval.
- No rate limiting on the endpoint; that is project-wide and not changed here.
- Earlier round, one P3: a non-owner gets 403 `FORBIDDEN_NOT_OWNER` for an existing booking id and 404 for an unknown id. This is the contract's error code for AC-032 and the data is synthetic.
