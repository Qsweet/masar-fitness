# Test Results

Exact results of recorded runs. Add a row per run; never overwrite an old one. "Local" means a development container with a fake payment provider and an isolated database. No run here touched production or a payment provider.

## 1. Runs

| #   | Date       | Commit                                    | Where | Unit                                                                                   | Integration                                        | E2E                 | Lint / format / types / build                 | Source                                                                 |
| --- | ---------- | ----------------------------------------- | ----- | -------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------- | --------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | 2026-12-22 | `3016e2a` (before the audit)              | Local | 23 failed: 3 payments, 20 web                                                          | 3 failed, after a manual workaround for migrations | Not run             | Lint 21 errors; types 1 error; build passed   | [TEST_REPORT.md](../audit/TEST_REPORT.md)                              |
| 2   | 2026-12-22 | Audit batch 1                             | Local | 9 failed, all web                                                                      | 680 passed, 12 skipped, 0 failed; run twice        | Not run             | All passed                                    | [TEST_REPORT.md](../audit/TEST_REPORT.md)                              |
| 3   | 2026-12-23 | **`6c75049` (baseline)**                  | Local | **4,121 passed, 9 failed** (4,130)                                                     | Not run                                            | Not run; 732 listed | Lint passed; the rest not run locally         | [BASELINE_METRICS.md](00-discovery/BASELINE_METRICS.md)                |
| 4   | 2026-12-23 | `6c75049`                                 | CI    | Failed                                                                                 | Skipped                                            | Skipped             | Lint, format, types passed; **build skipped** | [BASELINE_METRICS.md](00-discovery/BASELINE_METRICS.md) §12            |
| 5   | 2026-12-23 | **`72ac3aa`** (Codex)                     | Local | **4,133 passed, 0 failed**                                                             | **680 passed, 12 skipped**                         | Partial, see §4     | Types and build passed                        | `PROJECT_HANDOFF.md` on that branch, and the coordinator's local check |
| 6   | 2026-12-23 | Plan-grid batch on `72ac3aa`, uncommitted | Local | 4,147 passed; one guard file could not run until deleted files were staged, then 4,149 | Not recorded                                       | See §4              | All passed                                    | `PROJECT_HANDOFF.md` in that worktree                                  |

Run 5, integration: the total comes from two executions. A receipt test failed when `SITE_URL` was unset; the web package was re-run with the CI value and passed. The 12 skipped tests need backup and PostgreSQL client tools that were absent.

Run 6 is still being verified together with the freeze change. Add the final numbers as a new row.

## 2. Unit coverage at `6c75049`

| Package             | Lines | Branches |
| ------------------- | ----- | -------- |
| `packages/domain`   | 96.9% | 87.8%    |
| `packages/payments` | 75.0% | 83.5%    |
| `packages/tracking` | 64.3% | 56.1%    |
| `packages/db`       | 3.6%  | 2.5%     |
| `apps/web`          | 31.5% | 26.8%    |

Unit tests only. `packages/db` is exercised mainly by integration tests. Combined coverage: **NOT VERIFIED** (ENG-015).

## 3. Mandatory scenarios

Of 22 scenarios, 19 apply: 11 fully covered, 7 partly, 1 not covered (refunds). See [BUSINESS_WORKFLOWS.md](00-discovery/BUSINESS_WORKFLOWS.md) §22. This is coverage by located tests, not a pass result.

## 4. End-to-end results recorded for the plan-grid batch

| Suite                                                                         | Result                            |
| ----------------------------------------------------------------------------- | --------------------------------- |
| Public text snapshots                                                         | 22 of 22 passed                   |
| Plan grid projects (three)                                                    | 30 of 30 passed                   |
| Quality gate                                                                  | 15 failed                         |
| Other projects, run without dependencies because the quality gate blocks them | 544 passed, 59 failed, 28 skipped |
| Content projects, run separately                                              | 20 passed, 2 failed               |

- The batch author compared the failures with an unmodified `72ac3aa`: all but one also fail there. The exception, an admin test, passed on retry and is unexplained.
- Failing specs include admin sales and manual settlement. They have **not been triaged** (ENG-005), so it is not known which are defects and which are outdated specs.
- Quality gate on `72ac3aa`: JS 656,662 B against 650,000; CSS 183,187 B against 150,000; layout shift 0.0024 against the repository's own 0.001 budget (the directive's target is 0.1).

## 5. Not run or not verified

- Any payment provider sandbox (Moyasar, Tabby, Tamara).
- Deploy and rollback scripts on real Docker; staging; production.
- Pending migrations and the wallet reconciliation query on real data.
- Migrations, integration, build and e2e in CI for the current branch head.
- Lighthouse, field performance and load.
- Safari, Firefox, physical devices, a real camera, assistive technology.
- E2E for the member area, partner portal, store and account: the specs do not exist (EA-036).
