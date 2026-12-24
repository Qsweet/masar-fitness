# Test Results

Exact results of recorded runs. Add a row per run; never overwrite an old one. "Local" means a development container with a fake payment provider and an isolated database. No run here touched production or a payment provider.

## 1. Runs

| #   | Date       | Commit                                    | Where                                | Unit                                                                                   | Integration                                        | E2E                                                      | Lint / format / types / build                 | Source                                                                 |
| --- | ---------- | ----------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | 2026-12-22 | `3016e2a` (before the audit)              | Local                                | 23 failed: 3 payments, 20 web                                                          | 3 failed, after a manual workaround for migrations | Not run                                                  | Lint 21 errors; types 1 error; build passed   | [TEST_REPORT.md](../audit/TEST_REPORT.md)                              |
| 2   | 2026-12-22 | Audit batch 1                             | Local                                | 9 failed, all web                                                                      | 680 passed, 12 skipped, 0 failed; run twice        | Not run                                                  | All passed                                    | [TEST_REPORT.md](../audit/TEST_REPORT.md)                              |
| 3   | 2026-12-23 | **`6c75049` (baseline)**                  | Local                                | **4,121 passed, 9 failed** (4,130)                                                     | Not run                                            | Not run; 732 listed                                      | Lint passed; the rest not run locally         | [BASELINE_METRICS.md](00-discovery/BASELINE_METRICS.md)                |
| 4   | 2026-12-23 | `6c75049`                                 | CI                                   | Failed                                                                                 | Skipped                                            | Skipped                                                  | Lint, format, types passed; **build skipped** | [BASELINE_METRICS.md](00-discovery/BASELINE_METRICS.md) §12            |
| 5   | 2026-12-23 | **`72ac3aa`** (Codex)                     | Local                                | **4,133 passed, 0 failed**                                                             | **680 passed, 12 skipped**                         | Partial, see §4                                          | Types and build passed                        | `PROJECT_HANDOFF.md` on that branch, and the coordinator's local check |
| 6   | 2026-12-23 | Plan-grid batch on `72ac3aa`, uncommitted | Local                                | 4,147 passed; one guard file could not run until deleted files were staged, then 4,149 | Not recorded                                       | See §4                                                   | All passed                                    | `PROJECT_HANDOFF.md` in that worktree                                  |
| 7   | 2026-12-23 | `dce96ac`                                 | CI                                   | 4,352 passed                                                                           | 833 passed, 1 skipped                              | 64 passed, 15 failed, 6 skipped, 654 did not run         | All passed                                    | Second scorecard, 2026-12-23                                           |
| 8   | 2026-12-24 | `b40e41e`                                 | CI, audit branch, run 51514020676    | Passed                                                                                 | Passed                                             | Failed: 7 home page tests, and `admin-a11y:79` timed out | All passed                                    | `docs/PROGRESS.md`. The run on `preview-v2` was cancelled              |
| 9   | 2026-12-24 | `cf9519e`                                 | CI, `preview-v2`                     | Passed                                                                                 | Passed                                             | **Failed; 733 tests did not run**                        | All passed                                    | GitHub Actions                                                         |
| 10  | 2026-12-24 | `fc1b059`                                 | CI, `preview-v2`                     | Passed                                                                                 | Passed                                             | Failed                                                   | All passed                                    | GitHub Actions                                                         |
| 11  | 2026-12-24 | `017116e`                                 | CI, `preview-v2`                     | Passed                                                                                 | Passed                                             | Failed: 7 home page tests                                | All passed                                    | GitHub Actions                                                         |
| 12  | 2026-12-24 | `f5e9f30`                                 | CI, runs 51534395702 and 51539291034 | Passed                                                                                 | Passed                                             | Passed                                                   | All passed                                    | GitHub Actions                                                         |
| 13  | 2026-12-24 | **`cf51d4e`**                             | CI, run 51582120673                  | **5,102 passed, 0 failed**                                                             | **1,023 passed, 1 skipped**                        | **810 passed, 0 failed, 45 skipped**                     | All passed                                    | GitHub Actions log                                                     |
| 14  | 2026-12-24 | `95ac2d7`                                 | CI, `preview-v2`, run 51599332539    | Passed                                                                                 | Passed                                             | Still running at the time of writing                     | All passed                                    | GitHub Actions. Production already served it                           |

Run 5, integration: the total comes from two executions. A receipt test failed when `SITE_URL` was unset; the web package was re-run with the CI value and passed. The 12 skipped tests need backup and PostgreSQL client tools that were absent.

Run 6 was merged and is live since `b40e41e`; later runs replace it.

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
- Automatic rollback on real Docker. Staging: no release was verified there.
- On production: a real payment, a refund, sign-in e-mail delivery and any signed-in screen.
- The wallet reconciliation query on real data. (Migrations: applied on production 2026-12-24, 53 of 53.)
- Lighthouse, field performance and load.
- Safari, Firefox, physical devices, a real camera, assistive technology.
- E2E for the member area, partner portal, store and account: the specs do not exist (EA-036).

## 6. Checks on production, 2026-12-24

These are observations, not a test run.

| Check                                                                                 | Result                       | Who              |
| ------------------------------------------------------------------------------------- | ---------------------------- | ---------------- |
| Health endpoint after each release                                                    | Expected commit, database up | Public read      |
| 16 external items after `b40e41e` (hosts, redirects, sign-in pages, security headers) | Passed                       | Public read      |
| Restore drill on the server                                                           | Passed: 60 tables, 589 rows  | Owner's terminal |
| Migrations                                                                            | 53 applied, 0 pending        | Owner's terminal |
