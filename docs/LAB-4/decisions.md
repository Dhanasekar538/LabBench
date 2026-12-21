# LAB-4 decisions recorded after plan approval

These come from the user's own answers on 2026-12-21. They refine the approved plan; everything else in plan.md stands. task-breakdown, implementation and tests must follow them.

## 1. Balance when `credit_ledger` does not exist yet
- `credit_ledger` has no migration (US-007 creates it). There is no migration in this ticket and `has_schema` stays false.
- In `quote-service.ts`, treat ONLY "table does not exist" as balance 0: the Postgres undefined-table error (SQLSTATE `42P01`) or the PostgREST "relation not found" error (code `PGRST205` / message "Could not find the table ... in the schema cache"). Any other database error returns 500 with the standard error envelope. Never a silent 0.
- `balanceAfter = balance - credits`, so it is negative when the table is missing.
- Tests (in `frontend/tests/api/quote.api.test.ts` and/or unit tests of `quote-service.ts` with a stubbed client), each titled with `[TC-nnn][AC-nnn]`:
  - missing table gives balance 0 and balanceAfter = -credits;
  - a real database error (for example a permission or connection error) is not swallowed and returns 500.
- The PR description must list this as a known gap: the balance is a placeholder until US-007 creates `credit_ledger`.

## 2. Branch base
- `feature/LAB-4-get-a-price-quote-for` was created from `origin/main` after PR #4 (LAB-3) merged. `frontend/src/utils/supabase/service.ts`, `api-envelope.ts`, the bookings migration and `frontend/tests/api/availability.api.test.ts` are on main and are used as planned.
