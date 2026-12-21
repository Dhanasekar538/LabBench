# LabBench project rules (read before every story)

Shared lab equipment booking and maintenance hub. Next.js + Supabase + Vitest + Playwright. The app lives in `frontend/`. The product spec is in `../LABBENCH_PACKAGE/` (requirements, stories, ACs, test cases, API contract, data model, seed data). That package is the source of truth: do not invent behavior it does not state.

## Setup
- Open Claude in `labbench` (the git root), never in `Test Project` or `LABBENCH_PACKAGE`.
- Base branch is `main`. Jira stories are `US-001..US-011` (see `sdlc.config.json` for the project key).
- Line endings are LF (`.gitattributes`, Prettier `endOfLine: lf`).
- Never read or print `.env`, `frontend/.env` or `.claude/settings.local.json`.

## Data and database
- Data is synthetic only (NFR-001). Seed e-mails use `@labbench.test`. No real people, labs or credentials in fixtures, logs or screenshots. This is not a PHI project, so the PHI scan and HIPAA audit are skipped and must not block a gate.
- Use the online Supabase project directly. No Docker, no local copy.
- Before any remote database change run `supabase db push --dry-run` and read it. Then apply it. Reading the dry run is the check; it is not a human approval.
- Additive changes (new tables, columns, indexes, extensions such as `btree_gist`, RLS policies, grants) go ahead without asking.
- A migration that contains `DROP`, `TRUNCATE` or `DELETE` does not need the user's APPROVED: the data is synthetic and the project's `.env` sets `HUMAN_DB_DESTRUCTIVE=false`. Still run the dry run and read it first, and name any destructive statement in the plan so the plan approval covers it. A subagent never applies a migration.
- Prefer migrations that can be run twice. With `HUMAN_DB_DESTRUCTIVE=false` a destructive statement no longer needs approval, but it still cannot be undone.
  - Seed with `INSERT ... ON CONFLICT DO NOTHING` (or `DO UPDATE` for a fixed row) rather than `DELETE FROM` or `TRUNCATE`, so a re-run does not wipe rows other stories created.
  - Use `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS` and `CREATE OR REPLACE`. To change a policy, trigger, view, function or index, use `DROP ... IF EXISTS x;` then `CREATE ... x;` in the same file.
  - To change a column, add a new one, backfill it with `UPDATE ... WHERE` and move the code over, then remove the old column in a later migration.
  - Never edit a migration that is already applied. A fix is a new migration.
  - Never pick or type a migration version. Get the file name from `python "${CLAUDE_PLUGIN_ROOT}/skills/supabase-migrations/scripts/migration_version.py" next --slug <name>`; it is later than everything in the folder and on the remote, so two tickets cannot collide or push out of order. Before the dry run, `migration_version.py check --fix` repairs a duplicate or out-of-order version of a file that is not yet applied (`db-apply.sh remote` does it for you).
- Seed passwords come from an environment variable, never from the repo.
- Select only the columns the code needs.
- Never overwrite existing saved data with an empty value. Check the stored value first.
- Balances are derived from `credit_ledger`; no code updates a balance column directly.

## Code rules (governance controls)
1. Every mutating API handler checks the role on the server (NFR-005), never only in the UI.
2. Every mutating handler writes an `activity_log` event in the same transaction.
3. Responses never expose another researcher's user id or name (group code only), except to Lab Manager and Auditor.
4. Every Debit and Refund has a ledger row.
5. CSV export neutralises cells starting with `=`, `+`, `-` or `@`.
6. No route reads the wall clock. All time comes from the injectable clock (NFR-012). `X-Test-Now` works only outside production.
7. Every response carries `X-Request-Id` and `meta.requestId`. Errors use the envelope in `api_contract.yaml`.
8. All times are UTC and labelled "UTC". Never convert to the browser time zone.

## Decisions already made by the project owner (THARUN)
- Sign-off owner: THARUN signs off on new database permissions (grants, RLS policy changes), session or cookie changes, and any failed-audit waiver. These are asked during planning and answered as part of the plan approval, not as separate stops later.
- Audit log: the `activity_log` table covers writes (booking create/cancel, ticket steps, equipment status change, automatic refunds). Reads are not logged.
- Retention and deletion: synthetic data only, so there is no retention period. Data is deleted only by an approved migration or a re-seed.
- Not specified in the package (ask in planning or record as out of scope; do not invent): Lab Manager booking on behalf of a researcher; cancelling a Needs Reschedule booking; next free slot in `GET /equipment`.

## Tests
- Every test title carries `[TC-nnn][AC-nnn]`, matching `traceability_matrix.csv`.
- Assert exact text and saved data, not only that an id appears. Cover the boundary values in the ACs (exactly 24 h, exactly 1 h, balance equal to cost, last peak slot).
- Use the fixed clock `2026-03-02T08:00:00Z`. Never use `Date.now()` in code or tests.
- The seed rows in `../LABBENCH_PACKAGE/seed/` are shared read-only fixtures. Tests that change data create their own rows. Tests assert on their own rows, never on the whole table.
- Seed ids must never overlap. Seed ids already used: `BK-1001..BK-1009`, `E-101..E-401`, `L-01..L-14`, `T-1..T-3`, `U-01..U-08`, `G-BIO/G-CHEM/G-PHYS`. Each story creates its own ids with its story number inside, so ranges cannot collide: `BK-US005-01`, `T-US009-01`, `L-US007-01`, `E-US010-01`, `U-US001-01`. Number them in order within the story. Never reuse another story's block or a seed id.
- AC-026 needs a real parallel concurrency test, not a sequential one.
- Browser tests are tuned for low memory: 2 workers and long waits (`frontend/playwright_tests/playwright.config.ts`). Run them as configured. Do not stop a story, ask the user, or lower test scope because of memory or browser load.
  - If a browser test fails with a timeout or crash, re-run that spec once. Report a failure only if it fails again, and say what the error was.
- Unit tests live in `frontend/tests/unit`, API tests use `vitest.api.config.ts`, browser tests in `frontend/playwright_tests/e2e`.
- The slot grid and chart need accessible names and non-color status (NFR-011).

## Git hygiene
- Generated and scratch files are ignored by `.gitignore` and are not committed: `.raw/`, `replies/`, `supabase/.temp/`, `.worktrees/`, `playwright-report/`, `test-results/`, `coverage/`, `.next/`, `node_modules/`, `*.tsbuildinfo`, `next-env.d.ts`, `.env*`, `.claude/settings.local.json`.
- Untracked or modified files in the working folder do not block a story.

## Before each story
- `frontend/` starts empty. US-001 must scaffold it first, as its own early task, before any feature code or test: Next.js app, `package.json` with `npm ci`-ready lockfile, Supabase client, Prettier (`endOfLine: lf`), `vitest.config.ts` (unit, `frontend/tests/unit`), `vitest.api.config.ts` (API tier, required by `sdlc.config.json`), and `playwright_tests/playwright.config.ts` (2 workers, long waits). The plan and `tasks.md` for US-001 must list these files. Do not run the unit, API or e2e tiers until they exist.
- Install every package the whole project needs during the US-001 scaffold, so later stories (and parallel worktrees, which run `npm ci`) do not add dependencies one by one. Commit `package.json` and the lockfile. Expected set: `next`, `react`, `react-dom`, `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@supabase/supabase-js`, `@supabase/ssr`, `zod` (validation), `vitest`, `@playwright/test` (then `npx playwright install chromium`), `eslint`, `eslint-config-next`, `prettier`, and a styling and accessibility test helper if the plan picks one (e.g. `tailwindcss`, `@axe-core/playwright`). Use the Supabase CLI (`supabase`) for migrations and the dry run. Add only what the plan needs beyond this list, and say why in the plan. Pin versions through the lockfile; never install packages globally.
- The base branch is correct.
- Run stories in the dependency order from `README.md` (US-001 first; US-010 last). Parallel worktrees only where the README allows.
- A story that adds a table, new permissions and screens at once is split.
- Ambiguous rules are raised during planning, before the plan is approved, not after the code is written.

## Approvals
Human approval is needed in exactly three cases. Everything else (dry-run reads, migrations including destructive ones, checks, audits that pass, commits, fix rounds, re-runs) proceeds without asking.
1. Plan approval, once per story.
2. PR approval. A person opens and merges the PR; Claude never merges or closes it.
3. Decision questions that the package leaves open (the soft spots above) or that planning raises.
- Only the user's own message containing APPROVED counts. An approval that quotes an agent message does not.
- A waiver can only cover a skipped check, not a failed audit. A failed audit needs THARUN's sign-off recorded and a re-run.
- Never run `git push --force`, `git reset --hard`, `gh pr merge`, `gh pr close`, or delete issues or repos.
