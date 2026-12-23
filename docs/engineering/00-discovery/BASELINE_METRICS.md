# Baseline Metrics — Phase Zero

|                |                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository     | `masar-fitness` (pnpm monorepo: `apps/web`, `packages/{db,domain,payments,tracking}`)                                                                                                                   |
| Branch, commit | `claude/engineering-audit-v1` @ `6c75049` (2026-12-23 03:27 UTC)                                                                                                                                        |
| Measured on    | 2026-12-23, 05:10–05:30 UTC, local dev container (Node 22.24.0, pnpm 10.28.0, 4 vCPU)                                                                                                                   |
| Working tree   | Tracked source identical to `6c75049`. Uncommitted at measurement time, by other agents: `CLAUDE.md` (+18 lines), untracked `.claude/` and `docs/engineering/00-discovery/`. None is TS/TSX/CSS source. |
| Scratch dir    | `$M` = session scratchpad `…/scratchpad/metrics` (outside the repo). Tools not in the repo's manifests were installed there only.                                                                       |

Rules: every figure below was produced by the command beside it, on the commit above. Nothing is estimated.
`NOT MEASURED` and `DEFERRED` are explicit. No integration, e2e, build or Lighthouse run was started for this document.

## Summary

| #   | Metric                                                 | Value                                                                         | Status                                     |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | Source size (TS + TSX + CSS, excl. tests and e2e)      | 1,373 files / 143,447 lines                                                   | MEASURED                                   |
| 1   | Test code (unit + integration + e2e TS)                | 442 files / 56,218 lines                                                      | MEASURED                                   |
| 1   | Pages / route handlers / Prisma models / migrations    | 92 / 12 / 59 / 44                                                             | MEASURED                                   |
| 2   | Unit tests executed                                    | 4,130 in 280 files: 4,121 pass, 9 fail (all in `apps/web`)                    | MEASURED                                   |
| 2   | Integration tests (static list)                        | 643 cases in 76 files                                                         | LISTED, not run                            |
| 2   | E2E tests (static list)                                | 732 tests in 67 spec files, 24 Playwright projects                            | LISTED, not run                            |
| 3   | Unit coverage, lines / branches — `packages/domain`    | 96.9% / 87.8%                                                                 | MEASURED                                   |
| 3   | Unit coverage — `packages/payments`                    | 75.0% / 83.5%                                                                 | MEASURED                                   |
| 3   | Unit coverage — `packages/tracking`                    | 64.3% / 56.1%                                                                 | MEASURED                                   |
| 3   | Unit coverage — `packages/db`                          | 3.6% / 2.5% (tested by integration suite, not included)                       | MEASURED                                   |
| 3   | Unit coverage — `apps/web`                             | 31.5% / 26.8%                                                                 | MEASURED                                   |
| 4   | Functions > 50 lines                                   | 132 (all 51–60; none above the repo limit of 60)                              | MEASURED                                   |
| 4   | Files > 300 lines (code lines) / physical lines        | 0 / 8 source files (max 338)                                                  | MEASURED                                   |
| 4   | Cyclomatic > 10 / cognitive > 15 / nesting > 3         | 0 / 1 / 1                                                                     | MEASURED                                   |
| 4   | `pnpm lint`                                            | exit 0                                                                        | MEASURED                                   |
| 5   | Duplication (jscpd, min-tokens 70)                     | 0.29% of lines, 28 clones                                                     | MEASURED                                   |
| 6   | `any` / `as unknown as` / `!` / ts-comments / disables | 0 / 2 / 0 / 0 / 0                                                             | MEASURED                                   |
| 6   | TODO-FIXME / `console.*` (non-test)                    | 0 / 3 (both files are the lint-exempted logger and dev warning)               | MEASURED                                   |
| 7   | Unused files / exports / types / dependencies (knip)   | 12 / 143 / 59 / 0 (default config, unreviewed)                                | MEASURED, needs triage                     |
| 8   | `pnpm audit --prod` / full                             | 0 / 1 low                                                                     | MEASURED                                   |
| 8   | Outdated packages / of which major                     | 16 / 3                                                                        | MEASURED                                   |
| 9   | First Load JS, home (uncompressed / gzip)              | 655,099 B / 205,123 B                                                         | MEASURED from existing build               |
| 9   | Largest tracked static asset                           | 6.63 MB video; 2 PNGs of 2.09 MB and 1.86 MB                                  | MEASURED                                   |
| 10  | Lighthouse (lab)                                       | —                                                                             | DEFERRED                                   |
| 10  | Field Core Web Vitals                                  | —                                                                             | NOT AVAILABLE (no RUM in repo)             |
| 11  | Automated accessibility checks                         | axe-core WCAG 2.2 AA in 17 e2e files                                          | INVENTORIED, not run                       |
| 12  | CI on PR head `6c75049`                                | FAILURE at step "Unit tests"; 9 later steps skipped                           | MEASURED (GitHub API)                      |
| 13  | Security hygiene                                       | Secret scan, CSP nonce, headers, in-memory rate limits, cookie flags: see §13 | INVENTORIED; depth review is a later phase |

## 1. Size

Command: `python3 $M/size.py` — walks `git ls-files`, counts newline bytes per file, classifies by suffix
(`.integration.test.ts` → integration; `.test.ts(x)` → unit; `.d.ts`; `.tsx`; `.ts`; `.css`).

| Scope                     | TS files / lines | TSX files / lines | CSS files / lines | Unit-test files / lines | Integration-test files / lines |
| ------------------------- | ---------------- | ----------------- | ----------------- | ----------------------- | ------------------------------ |
| **Whole repo**            | 908 / 87,567     | 408 / 42,137      | 141 / 25,878      | 280 / 28,266            | 78 / 15,817                    |
| `apps/web` (all)          | 538 / 51,797     | 408 / 42,137      | 141 / 25,878      | 165 / 16,497            | 5 / 782                        |
| `apps/web/src/app`        | 16 / 409         | 106 / 9,153       | 17 / 4,037        | 3 / 301                 | 0                              |
| `apps/web/src/components` | 55 / 4,146       | 250 / 24,347      | 109 / 15,013      | 29 / 3,037              | 0                              |
| `apps/web/src/features`   | 19 / 3,130       | 52 / 8,637        | 15 / 6,828        | 5 / 205                 | 0                              |
| `apps/web/src/server`     | 239 / 21,044     | 0                 | 0                 | 105 / 10,954            | 5 / 782                        |
| `apps/web/src/i18n`       | 66 / 6,432       | 0                 | 0                 | 8 / 426                 | 0                              |
| `apps/web/src/config`     | 26 / 1,720       | 0                 | 0                 | 5 / 493                 | 0                              |
| `apps/web/src/content`    | 15 / 1,325       | 0                 | 0                 | 8 / 754                 | 0                              |
| `apps/web/e2e`            | 84 / 12,135      | 0                 | 0                 | —                       | —                              |
| `apps/web/scripts`        | 6 / 583          | 0                 | 0                 | 0                       | 0                              |
| `packages/db`             | 157 / 16,711     | 0                 | 0                 | 5 / 405                 | 69 / 14,112                    |
| `packages/domain`         | 162 / 14,676     | 0                 | 0                 | 93 / 8,737              | 0                              |
| `packages/payments`       | 33 / 3,187       | 0                 | 0                 | 13 / 2,118              | 3 / 632                        |
| `packages/tracking`       | 18 / 1,196       | 0                 | 0                 | 4 / 509                 | 1 / 291                        |

"TS" excludes test files and includes the e2e specs (84 files / 12,135 lines, counted as test code in the summary).
Lines are physical lines including blanks and comments.

| Structure metric                       | Value                                               | Command                                                                                |
| -------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `page.tsx` files                       | 92                                                  | `git ls-files apps/web/src/app \| grep -E '/page\.tsx$'` (counted with `uniq -c`)      |
| `route.ts` handlers                    | 12 (3 under `/api`: health, media, payment webhook) | `git ls-files apps/web/src/app \| grep -E '/route\.ts$'`                               |
| Layouts / error / not-found files      | 3 / 4 (+1 global-error) / 3                         | same listing                                                                           |
| Routes in the build manifest           | 93 (incl. `/_not-found`)                            | `apps/web/.next/diagnostics/route-bundle-stats.json`                                   |
| React component functions (`.tsx`)     | 935 in 406 files (550 exported)                     | `rg -c '^(export )?(default )?(async )?function [A-Z]' -g '*.tsx' apps/web/src`        |
| Client-component files                 | 126                                                 | `git grep -l '^"use client"' -- apps/web/src`                                          |
| Server-action files (`"use server"`)   | 44                                                  | `git grep -l '^"use server"' -- apps/web/src`                                          |
| Server modules (`apps/web/src/server`) | 239 non-test `.ts`; 128 import `server-only`        | `size.py`; `git grep -l 'import "server-only"' -- apps/web/src`                        |
| Prisma models / enums / schema lines   | 59 / 16 / 1,674                                     | `grep -c '^model '`, `grep -c '^enum '`, `wc -l` on `packages/db/prisma/schema.prisma` |
| Migrations                             | 44                                                  | `ls -d packages/db/prisma/migrations/*/ \| wc -l`                                      |
| Tracked Markdown docs                  | 59 under `docs/`, 6 at root                         | `git ls-files 'docs/**/*.md' '*.md'`                                                   |

Caveat: the component count is a regex over top-level `function` declarations starting with a capital letter; arrow-function
components are not counted.

## 2. Tests

### 2.1 Counts

| Package           | Unit files | Unit cases executed | Unit result            | Integration files / cases (listed) | E2E            |
| ----------------- | ---------- | ------------------- | ---------------------- | ---------------------------------- | -------------- |
| `@masar/domain`   | 93         | 1,232               | 1,232 pass             | —                                  | —              |
| `@masar/payments` | 13         | 351                 | 351 pass               | 3 / 28                             | —              |
| `@masar/tracking` | 4          | 22                  | 22 pass                | 1 / 9                              | —              |
| `@masar/db`       | 5          | 35                  | 35 pass                | 67 / 575                           | —              |
| `@masar/web`      | 165        | 2,490               | 2,481 pass, **9 fail** | 5 / 31                             | 67 files / 732 |
| **Total**         | **280**    | **4,130**           | **4,121 pass, 9 fail** | **76 / 643**                       | **67 / 732**   |

Commands:

- Unit, executed: the coverage runs in §3 (`vitest run`, vitest 5.1.1). Counts are the runner's own totals.
- Integration, listed only: `pnpm --filter @masar/<pkg> exec vitest list --config vitest.integration.config.ts --json=…`
  with `DATABASE_URL` unset (no database touched).
- E2E, listed only: `cd apps/web && pnpm exec playwright test --list` → `Total: 732 tests in 67 files`.

Caveats:

- `vitest list` reports fewer cases than an executed run (e.g. domain: 724 listed vs 1,232 executed) because
  parameterised cases are expanded at run time. The integration figure 643 is therefore a lower bound.
  69 integration files are tracked in `packages/db`; 67 were collected without a database.
- 732 e2e "tests" are test × project combinations (the same spec runs at 390 px and 1440 px).
  Largest projects: `desktop-1440` 163, `mobile-390` 163, `admin-1440` 111, `admin-390` 111.
- 22 `test.skip(` calls exist in e2e specs and 3 `describe.skipIf` in unit/integration tests
  (`rg '\b(it|test|describe)\.(skip|only|fixme|todo)'`); not classified here.

### 2.2 The 9 failing unit tests at `6c75049`

Source: `$M/cov-web.log` (this run). Identical to the list recorded in `docs/audit/TEST_REPORT.md`.

| File                                                    | Failing | Subject                                                         |
| ------------------------------------------------------- | ------- | --------------------------------------------------------------- |
| `apps/web/src/app/text-font.test.ts`                    | 3       | Numeric font weights, sizes under 14px, `letter-spacing` in CSS |
| `apps/web/src/components/plans/plans-section.test.ts`   | 3       | Plan selector markup differs from the decision the test encodes |
| `apps/web/src/server/content/content-consumers.test.ts` | 2       | Two client components import dictionaries as values             |
| `apps/web/src/app/admin/admin-tokens.test.ts`           | 1       | Raw colours in an admin CSS module                              |

### 2.3 Last verified integration / e2e results recorded in docs (not re-run)

| Suite       | Recorded result                                             | Commit of that run                                  | Source                                                    |
| ----------- | ----------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| Integration | 680 pass, 12 skipped, 0 fail; run twice                     | audit batch before the release merge, not `6c75049` | `docs/audit/TEST_REPORT.md` (results table)               |
| E2E         | "Not run" in the audit batch                                | —                                                   | `docs/audit/TEST_REPORT.md` (section on what was not run) |
| Unit        | 4,133 pass on `72ac3aa` (branch `codex/online-audit-fixes`) | `72ac3aa`                                           | `PROJECT_HANDOFF.md` at `72ac3aa`, line 239               |

Integration and e2e pass/fail on `6c75049` itself: **NOT VERIFIED** in any committed document.

## 3. Coverage (unit tests only)

**Scope warning: this is unit-test coverage only. Integration tests (real PostgreSQL) and e2e tests are not included.**
`packages/db` is exercised almost entirely by its 69 integration files, so its unit figure understates how tested it is.

Command (per package; `@vitest/coverage-v8` is not a repo dependency, so 5.1.1 was installed in `$M/tools` and loaded
through a Node resolver hook, with no change to any manifest):

```bash
NODE_OPTIONS="--import $M/register.mjs" pnpm --filter @masar/<pkg> exec vitest run --maxWorkers=2 \
  --coverage.enabled --coverage.reportOnFailure --coverage.provider=custom \
  --coverage.customProviderModule=<scratch>/@vitest/coverage-v8/dist/index.js \
  --coverage.include='src/**/*.{ts,tsx}' --coverage.exclude='**/*.test.{ts,tsx}' \
  --coverage.exclude='src/test/**' --coverage.exclude='**/*.d.ts' \
  --coverage.reporter=json-summary --coverage.reporter=text-summary \
  --coverage.reportsDirectory=$M/cov-<pkg>
```

Deviations from the requested command, each forced by the tool: `--poolOptions.forks.maxForks` is rejected by vitest 5
(`CACError: Unknown option --poolOptions`), replaced by `--maxWorkers=2`; `--coverage.provider=v8` fails with
`MISSING DEPENDENCY Cannot find dependency '@vitest/coverage-v8'`, replaced by the custom-provider path to the same package.
`--coverage.include` forces files that no test loads to count as 0%, so the figures are not inflated.
Per-area numbers: `python3 $M/covagg.py` over the five `coverage-summary.json` files.

### 3.1 Per package

| Package             | Files | Lines covered / total | Lines % | Branches covered / total | Branches % | Functions % |
| ------------------- | ----- | --------------------- | ------- | ------------------------ | ---------- | ----------- |
| `packages/domain`   | 162   | 3,747 / 3,868         | 96.9%   | 2,644 / 3,012            | 87.8%      | 96.3%       |
| `packages/payments` | 30    | 606 / 808             | 75.0%   | 538 / 644                | 83.5%      | 80.6%       |
| `packages/tracking` | 14    | 173 / 269             | 64.3%   | 96 / 171                 | 56.1%      | 81.2%       |
| `packages/db`       | 206   | 107 / 2,970           | 3.6%    | 44 / 1,790               | 2.5%       | 3.1%        |
| `apps/web`          | 848   | 4,313 / 13,689        | 31.5%   | 2,633 / 9,815            | 26.8%      | 28.8%       |

`packages/db` includes the generated Prisma client (67 files) and `test-support` (14 files) in its denominator.
Across all packages, 660 of 1,260 measured files have zero covered lines under unit tests.

### 3.2 `apps/web` by top-level area

| Area             | Files | Lines covered / total | Lines % | Branches covered / total | Branches % |
| ---------------- | ----- | --------------------- | ------- | ------------------------ | ---------- |
| `src/app`        | 122   | 6 / 1,509             | 0.4%    | 4 / 1,130                | 0.4%       |
| `src/components` | 305   | 852 / 3,925           | 21.7%   | 536 / 3,042              | 17.6%      |
| `src/features`   | 71    | 110 / 2,040           | 5.4%    | 74 / 1,540               | 4.8%       |
| `src/server`     | 239   | 2,578 / 5,365         | 48.1%   | 1,686 / 3,706            | 45.5%      |
| `src/config`     | 26    | 272 / 303             | 89.8%   | 84 / 99                  | 84.8%      |
| `src/content`    | 15    | 254 / 278             | 91.4%   | 136 / 155                | 87.7%      |
| `src/i18n`       | 66    | 172 / 177             | 97.2%   | 57 / 67                  | 85.1%      |

### 3.3 Critical business logic

| Directory                                          | Files | Lines % | Branches % | Note                                                        |
| -------------------------------------------------- | ----- | ------- | ---------- | ----------------------------------------------------------- |
| `packages/domain/src` (all)                        | 162   | 96.9%   | 87.8%      |                                                             |
| `packages/domain/src/commerce`                     | 31    | 98.4%   | 97.1%      | Pricing, order and membership lifecycle rules               |
| `packages/domain/src/payments`                     | 7     | 99.1%   | 100.0%     | Verification decisions                                      |
| `packages/domain/src/wallet`                       | 1     | 96.2%   | 91.7%      |                                                             |
| `packages/domain/src/online`                       | 18    | 93.0%   | **68.1%**  | Health/training formulas; lowest branch figure in domain    |
| `packages/payments/src`                            | 30    | 75.0%   | 83.5%      |                                                             |
| `apps/web/src/server/payments`                     | 11    | 68.3%   | 61.7%      | Webhook and settlement orchestration                        |
| `apps/web/src/server/wallet`                       | 2     | 64.3%   | 50.0%      |                                                             |
| `apps/web/src/server/checkout`                     | 11    | 76.2%   | 82.9%      | Order creation                                              |
| `apps/web/src/server/cart`                         | 4     | 74.4%   | 85.0%      |                                                             |
| `apps/web/src/server/store`                        | 3     | 66.7%   | 51.8%      |                                                             |
| `apps/web/src/server/account`                      | 4     | 35.1%   | 30.8%      | Customer OTP sign-in                                        |
| `apps/web/src/server/online`                       | 23    | 17.8%   | 12.1%      | Member portal actions, incl. the membership "freeze" action |
| `apps/web/src/server/partner`                      | 4     | 90.1%   | 80.5%      |                                                             |
| `apps/web/src/server/admin`                        | 115   | 41.9%   | 43.0%      |                                                             |
| `packages/db/src/wallet` (ledger)                  | 1     | 0.0%    | 0.0%       | Unit only; has integration tests (not counted)              |
| `packages/db/src/payments`                         | 9     | 0.0%    | 0.0%       | Unit only; has integration tests (not counted)              |
| `packages/db/src/commerce`                         | 19    | 0.0%    | 0.0%       | Unit only; has integration tests (not counted)              |
| Files with `membership` in the path (all packages) | 7     | 42.9%   | 45.5%      | No dedicated memberships directory exists                   |
| Files with `wallet` in the path (all packages)     | 9     | 33.9%   | 22.1%      |                                                             |
| Files with `order` in the path (all packages)      | 47    | 21.9%   | 23.9%      |                                                             |

Combined unit + integration coverage for the money paths: **NOT MEASURED** (integration suite not run in this phase;
needs a dedicated database and a merged v8 report).

## 4. Complexity and size triggers

Command (temporary config outside the repo, parser only, test and generated files ignored, inline disables ignored):

```bash
pnpm exec eslint -c $M/eslint.metrics.mjs --no-inline-config -f json -o $M/complexity.json apps packages
```

Rules: `max-lines-per-function` 50, `max-lines` 300 (both skip blanks and comments), `complexity` 10, `max-depth` 3,
`sonarjs/cognitive-complexity` 15 (eslint-plugin-sonarjs 4.2.3 in `$M/tools`). 1,232 files linted, 0 parse errors.

| Trigger                    | Violations | Files | Where                                                                                          |
| -------------------------- | ---------- | ----- | ---------------------------------------------------------------------------------------------- |
| Function > 50 lines        | 132        | 115   | components 51, features 39, app 29, server 5, db 4, domain 3, payments 1. All are 51–60 lines. |
| Function > 60 lines        | 0          | 0     | Repo limit holds                                                                               |
| File > 300 code lines      | 0          | 0     | Repo limit holds                                                                               |
| File > 300 physical lines  | 8          | 8     | Source files, max 338 (`$M/bigfiles.txt`)                                                      |
| Cyclomatic complexity > 10 | 0          | 0     |                                                                                                |
| Cognitive complexity > 15  | 1          | 1     | `apps/web/src/content/blog/validate.ts:69` (18)                                                |
| Nesting depth > 3          | 1          | 1     | `packages/db/prisma/dispatch-digital-delivery.ts:90` (4)                                       |

**Repo-enforced limits** (`eslint.config.mjs`): function 60 lines, file 300 lines, cyclomatic 10, `no-explicit-any`,
`no-magic-numbers`, `no-console`, type-checked strict presets, `--max-warnings 0`. `max-lines-per-function` and
`no-magic-numbers` are off for test and config files. There is no cognitive-complexity or nesting rule.
**`pnpm lint` on `6c75049`: exit 0** (2 min 15 s, `$M/lint.log`).

### Top 20 worst functions (all at or just under the repo limit)

| #   | Lines | Function                     | File                                                                  |
| --- | ----- | ---------------------------- | --------------------------------------------------------------------- |
| 1   | 60    | `SliderPage`                 | `apps/web/src/app/admin/(panel)/content/slider/page.tsx:90`           |
| 2   | 60    | `CancelOrderPage`            | `apps/web/src/app/admin/(panel)/sales/orders/[id]/cancel/page.tsx:25` |
| 3   | 60    | `OrderPage`                  | `apps/web/src/app/admin/(panel)/sales/orders/[id]/page.tsx:100`       |
| 4   | 60    | `PromotionPage`              | `apps/web/src/app/admin/(panel)/sales/promotions/[id]/page.tsx:80`    |
| 5   | 60    | `DetailPanel`                | `apps/web/src/components/account/member-portal.tsx:57`                |
| 6   | 60    | `WeightsGlyph`               | `apps/web/src/components/home/facility-icons.tsx:4`                   |
| 7   | 60    | `PlanTile`                   | `apps/web/src/components/plans/plan-grid.tsx:55`                      |
| 8   | 60    | `HeroWelcomeBanner`          | `apps/web/src/features/online/bento-hero.tsx:54`                      |
| 9   | 60    | `TodayProgramCard`           | `apps/web/src/features/online/bento-today-dashboard.tsx:56`           |
| 10  | 60    | `startBodyScanCamera`        | `apps/web/src/features/online/body-scan-runner.ts:192`                |
| 11  | 60    | `createArabicVoiceDirector`  | `apps/web/src/features/online/body-scan-voice.ts:94`                  |
| 12  | 60    | `FoodPicker`                 | `apps/web/src/features/online/food-picker.tsx:154`                    |
| 13  | 60    | `PerkModalContent`           | `apps/web/src/features/online/perk-spotlight-modal.tsx:57`            |
| 14  | 60    | `WorkoutPlayer`              | `apps/web/src/features/online/workout-player.tsx:191`                 |
| 15  | 60    | `createEvalOrderAndCustomer` | `packages/db/prisma/seed-eval.ts:35`                                  |
| 16  | 59    | `SettleOrderPage`            | `apps/web/src/app/admin/(panel)/sales/orders/[id]/settle/page.tsx:26` |
| 17  | 59    | `OverviewPanel`              | `apps/web/src/components/account/member-portal-overview.tsx:79`       |
| 18  | 59    | `OrdersTable`                | `apps/web/src/components/admin/sales/orders-table.tsx:24`             |
| 19  | 59    | `ConfirmStep`                | `apps/web/src/components/admin/sales/settle-form.tsx:139`             |
| 20  | 59    | `CommandPalette`             | `apps/web/src/components/admin/shell/command-palette.tsx:94`          |

Fifteen functions sit at exactly 60 lines: the limit is being met by trimming to the line, which is a signal to review
rather than a violation.

### Largest files (physical lines)

| Category | Lines | File                                                              |
| -------- | ----- | ----------------------------------------------------------------- |
| Source   | 338   | `apps/web/playwright.config.ts`                                   |
| Source   | 321   | `packages/domain/src/online/profile.ts`                           |
| Source   | 317   | `apps/web/src/app/admin/(panel)/partners/partner-admin-forms.tsx` |
| Source   | 316   | `apps/web/src/features/online/yalla-start-lab-sim.ts`             |
| Source   | 316   | `apps/web/src/features/online/workout-tools.tsx`                  |
| Source   | 309   | `apps/web/src/components/partner/partner-portal.tsx`              |
| Source   | 304   | `packages/db/src/partners/admin.ts`                               |
| Source   | 302   | `apps/web/src/features/online/use-form-scan.ts`                   |
| CSS      | 1,516 | `apps/web/src/features/online/bento-today-dashboard.module.css`   |
| CSS      | 1,112 | `apps/web/src/app/[locale]/online/[[...screen]]/online.css`       |
| CSS      | 1,005 | `apps/web/src/features/online/landing-v6.module.css`              |
| CSS      | 982   | `apps/web/src/features/online/form-scan-cockpit.module.css`       |
| CSS      | 749   | `apps/web/src/features/online/workout-player.module.css`          |
| CSS      | 732   | `apps/web/src/app/[locale]/online/[[...screen]]/landing.css`      |
| CSS      | 619   | `apps/web/src/features/online/survey.css`                         |

CSS has no size limit and no linter: 15 of 141 CSS files exceed 300 lines, 7 exceed 500, 3 exceed 1,000. All seven
largest belong to the online member area. Test files over 300 physical lines: 10 (max 344).

## 5. Duplication

Command (jscpd 5.4.4 from `$M/tools`):

```bash
jscpd apps/web/src packages/db/src packages/domain/src packages/payments/src packages/tracking/src \
  --min-tokens 70 --format "typescript,tsx,css" \
  --ignore "**/*.test.ts,**/*.test.tsx,**/*.spec.ts,**/__snapshots__/**,**/generated/**,**/node_modules/**" \
  --reporters json,console --output $M/jscpd
```

| Format     | Lines analysed | Clones | Duplicated lines | %         |
| ---------- | -------------- | ------ | ---------------- | --------- |
| TypeScript | 72,007         | 5      | 80               | 0.11%     |
| TSX        | 42,052         | 9      | 134              | 0.32%     |
| CSS        | 25,865         | 14     | 194              | 0.75%     |
| **Total**  | **139,924**    | **28** | **408**          | **0.29%** |

Sensitivity (same command, lower thresholds): min-tokens 50 → 122 clones, 0.80%; min-tokens 30 → 861 clones, 4.14%.

| Lines | Clone                                                                                                                |
| ----- | -------------------------------------------------------------------------------------------------------------------- |
| 36    | `app/[locale]/returns/page.tsx:10-45` ↔ `app/[locale]/terms/page.tsx:10-45`                                          |
| 31    | `app/admin/(panel)/online/online-admin.module.css:1-31` ↔ `app/admin/(panel)/partners/partner-admin.module.css:1-31` |
| 29    | `server/online/offers.ts:9-37` ↔ `server/online/offers.ts:40-68` (same file)                                         |
| 23    | `online-admin.module.css:126-148` ↔ `partner-admin.module.css:104-126`                                               |
| 21    | `components/admin/content/content.module.css:81-101` ↔ `components/admin/slider/editor.module.css:49-69`             |
| 18    | `server/admin/actions/abandoned.ts:44-61` ↔ `:95-112` (same file)                                                    |
| 16    | `online-admin.module.css:81-96` ↔ `partner-admin.module.css:78-93`                                                   |
| 16    | `components/blog/blog-index.module.css:39-54` ↔ `components/ui/photo-card.module.css:4-19`                           |
| 15    | `app/admin/(panel)/content/error.tsx:13-27` ↔ `app/admin/(panel)/sales/error.tsx:16-30`                              |
| 15    | `components/admin/overview/when.tsx:4-18` ↔ `components/admin/sales/order-parts.tsx:42-56`                           |

Paths are under `apps/web/src`. Caveat: jscpd finds token-identical clones only. Semantic duplication
(the same constants or rules written twice in different shapes, EA-057) is not detected by this tool.

## 6. Type safety and suppressions (non-test source)

Scope: `*.ts`, `*.tsx` under `apps` and `packages`, excluding tests, e2e, generated code, `.d.ts`.

| Item                                              | Count          | Command                                                                                                           |
| ------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Explicit `any`                                    | 0              | `rg` for `: any`, `as any`, `<any>`, `any[]`; confirmed by ESLint `no-explicit-any` with `--no-inline-config`     |
| `as unknown as`                                   | 2              | `rg 'as unknown as'` — both in `apps/web/src/components/tracking/vendors/tiktok.ts:32-33`                         |
| Non-null assertion `!`                            | 0              | ESLint `@typescript-eslint/no-non-null-assertion`, `-c $M/eslint.nn.mjs --no-inline-config` (AST, not regex)      |
| `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | 0 / 0 / 0      | `rg`                                                                                                              |
| `eslint-disable` comments (any rule)              | 0              | `rg 'eslint-disable'` (so the by-rule breakdown is empty)                                                         |
| TODO / FIXME / HACK / XXX                         | 0              | `rg '\b(TODO\|FIXME\|HACK\|XXX)\b'`                                                                               |
| `console.*`                                       | 3              | 2 in `apps/web/src/server/logger.ts`, 1 in `apps/web/src/components/tracking/dev-warning.ts` (both lint-exempted) |
| Other `as <Type>` casts (not `as const`)          | 72 in 59 files | `rg -P '\bas (?!const\b\|unknown as)[A-Z{]'` (regex; approximate by nature)                                       |

In tests: 0 `eslint-disable`, 21 `as unknown as`.
Caveat: absence of markers does not prove absence of deferred work; the EA register lists unfinished features that
carry no TODO comment.

## 7. Dead code and unused dependencies

Command: `$M/tools/node_modules/.bin/knip --no-progress --no-exit-code --reporter json` (knip 6.57.0, **default
configuration**, no project-specific entry points).

| Finding                | Count | Detail                                                                                              |
| ---------------------- | ----- | --------------------------------------------------------------------------------------------------- |
| Unused files           | 12    | See below                                                                                           |
| Unused exports         | 143   | `apps/web` 109, `packages/db` 11, `packages/tracking` 9, `packages/payments` 7, `packages/domain` 7 |
| Unused exported types  | 59    | `apps/web` 54, others 5                                                                             |
| Unused dependencies    | 0     |                                                                                                     |
| Unused devDependencies | 0     |                                                                                                     |
| Duplicate exports      | 2     | `packages/domain/src/blog/generation.ts`, `packages/domain/src/showcase/countdown.ts`               |
| Unlisted binaries      | 2     | `script`, `flock` (system tools used by `packages/db/src/test-support/backup-harness.ts`)           |

Files reported unused: `apps/web/src/components/home/hero/background-video.tsx`, `…/hero/motion-allowed.ts`,
`apps/web/src/components/plans/duration-switch.tsx`, `…/plans/plan-picker.tsx`, `apps/web/src/config/payment-marks.ts`,
`apps/web/src/features/online/landing-hero.tsx`, `…/landing-proof.tsx`, `…/landing-vision-showcase.tsx`,
`apps/web/scripts/seed-online-preview.ts`, `packages/db/prisma/recover-abandoned-orders.ts`,
`deploy/lab/check-preview.mjs`, `apps/web/src/test/server-only-stub.ts`.

Caveat: unreviewed tool output. At least one is a known false positive (`server-only-stub.ts` is wired through a
vitest alias), and operator scripts run by hand have no importer. `recover-abandoned-orders.ts` matches EA-099.
Every item needs confirmation before deletion.

## 8. Dependencies

| Check            | Result                                                                                  | Command                          |
| ---------------- | --------------------------------------------------------------------------------------- | -------------------------------- |
| Production audit | 0 info / 0 low / 0 moderate / 0 high / 0 critical (257 dependencies)                    | `pnpm audit --prod --json`       |
| Full audit       | 0 / **1 low** / 0 / 0 / 0 (479 dependencies): `minimatch` GHSA-3924-r96c-gp9w, dev-only | `pnpm audit --json`              |
| Outdated         | 16 packages; 3 major                                                                    | `pnpm outdated -r --format json` |

| Outdated major | Current | Latest  | Type |
| -------------- | ------- | ------- | ---- |
| `typescript`   | 6.0.3   | 7.1.2   | dev  |
| `prisma` (CLI) | 7.10.1  | 8.0.1   | dev  |
| `@types/node`  | 22.20.5 | 26.6.12 | dev  |

Minor/patch behind (13): `next` 16.4.6 → 16.5.3, `@next/eslint-plugin-next`, `@mediapipe/tasks-vision` 1.3.0 → 1.5.0,
`sharp`, `@playwright/test`, `eslint`, `typescript-eslint`, `prettier`, `vitest`, `jsdom`, `tsx`, `globals`, `@types/react`.

Caveats: the clean production audit relies on three `overrides` in `pnpm-workspace.yaml` (`effect`, `cross-spawn`,
`mysql2`) that must be removed when upstream updates. `@types/node` 26 is intentionally not applicable while the
runtime is Node 22. No automated dependency-update tool (Dependabot/Renovate) is configured in the repo.

## 9. Build output

No new build was run. The existing `apps/web/.next` was used: `BUILD_ID` written 2026-12-23 03:40:32 UTC, 13 minutes
after commit `6c75049` (03:27:48 UTC), with no tracked source change in the working tree since. **Provenance is by
timestamp only**; the build does not embed the commit hash. Built with Next.js 16.4.6 (Turbopack).

Source: `apps/web/.next/diagnostics/route-bundle-stats.json` (`firstLoadUncompressedJsBytes`). Gzip column computed here
by gzip level 6 over the listed chunk files (all referenced chunks exist in `.next/static`).

| Representative page          | Route in manifest                   | First Load JS, uncompressed | Gzip (computed) |
| ---------------------------- | ----------------------------------- | --------------------------- | --------------- |
| Home                         | `/[locale]`                         | 655,099 B                   | 205,123 B       |
| Online landing + member area | `/[locale]/online/[[...screen]]`    | **796,531 B**               | 245,544 B       |
| Memberships                  | `/[locale]/memberships`             | 637,163 B                   | 199,004 B       |
| Plan / offer detail          | `/[locale]/memberships/[slug]`      | 632,621 B                   | 197,384 B       |
| Cart                         | `/[locale]/cart`                    | 629,704 B                   | 196,314 B       |
| Checkout                     | `/[locale]/checkout/[slug]`         | 646,122 B                   | 202,347 B       |
| Order status                 | `/[locale]/checkout/orders/[token]` | 654,645 B                   | 205,775 B       |
| Account                      | `/[locale]/account`                 | 658,855 B                   | 206,007 B       |
| Admin home                   | `/admin`                            | 744,562 B                   | 230,326 B       |
| Heaviest admin page          | `/admin/sales/plans/[id]`           | 788,860 B                   | 244,347 B       |
| Lightest (baseline shell)    | `/_not-found`                       | 576,269 B                   | 176,406 B       |

Observations: the shared shell alone is 576 KB uncompressed, so pages differ by only 9–38%. Static totals: 68 JS chunks,
1,861,872 B; 23 CSS files, 389,647 B (`find .next/static -name '*.js' -printf '%s\n'`). Largest chunk: 234,425 B.
Yalla Start offers have no dedicated route in the manifest; they are rendered by the online catch-all route.

### Largest tracked static assets

Command: `git ls-files -z apps/web/public | xargs -0 ls -l | sort -rn`. `apps/web/public`: 29 tracked files, 25 MB.

| Size        | File                                                 |
| ----------- | ---------------------------------------------------- |
| 6,631,756 B | `apps/web/public/media/hero-1920.mp4`                |
| 3,053,946 B | `apps/web/public/media/hero-1280.mp4`                |
| 2,086,199 B | `apps/web/public/online/member-row.png` (EA-038)     |
| 1,858,029 B | `apps/web/public/online/member-athlete.png` (EA-038) |
| 1,687,582 B | `apps/web/public/media/hero-854.mp4`                 |
| 765,227 B   | `apps/web/public/store/perk-meals.jpg`               |
| 750,211 B   | `apps/web/public/store/perk-apparel.jpg`             |
| 693,163 B   | `apps/web/public/online/yalla-start-squat-twin.jpg`  |

Five tracked files exceed 1 MB (15.3 MB together). Ten further files in `public/` are between 0.5 and 1 MB.

## 10. Performance

| Item                  | Status            | Detail                                                                                                                                                                                                                                                                                                     |
| --------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lighthouse (lab)      | **DEFERRED**      | Machine busy with another agent's browser suite; ports in use. Planned method: local production build (`pnpm build`, `next start`), Lighthouse mobile and desktop presets, 3 runs per page with the median reported, pages: home, online landing, memberships, offer page, cart, checkout, account, admin. |
| Field Core Web Vitals | **NOT AVAILABLE** | No real-user monitoring in the repo: `rg -i 'web-vitals\|useReportWebVitals\|reportWebVitals'` finds no application code. CrUX not queried (no production network in this phase).                                                                                                                          |
| Existing lab guard    | INVENTORIED       | `apps/web/e2e/quality-sweep.spec.ts` measures LCP and CLS with `PerformanceObserver` and enforces budgets (LCP 2,500 / 2,000 / 800 ms by template, CLS 0.001, JS 650,000 B, CSS 150,000 B) on public club pages at 390 and 1440 px. Its result on `6c75049`: NOT VERIFIED (e2e not run).                   |

## 11. Accessibility

No new run. Inventory by `rg -l AxeBuilder apps/web/e2e` and reading `apps/web/e2e/a11y.spec.ts`.

| Aspect            | Finding                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tool              | `@axe-core/playwright` 4.14.1, tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`; zero violations required                                        |
| Files using axe   | 17 e2e files                                                                                                                                        |
| Public scope      | `a11y.spec.ts`: 13 paths × 2 locales (home, memberships, a plan, tool, blog index, 3 articles, location, 3 programs, 404) + skip-link keyboard test |
| Other scope       | Checkout, payment screens, plan picker, content slider, and admin areas (shell, sales, catalog, content, blog, integrations, overview, showcase)    |
| Not covered       | The online member area, account, partner portal and store have no e2e spec at all, so no automated a11y check (EA-036)                              |
| Current result    | NOT VERIFIED on `6c75049` (CI stops before e2e; see §12)                                                                                            |
| Manual / AT tests | None recorded in the repo. Open manual findings: EA-039, EA-040, EA-071..EA-075                                                                     |

## 12. CI

Workflow: `.github/workflows/ci.yml`, one job, sequential, 20-minute timeout, on push to `main`, `claude/**`,
`preview-v2`, `staging/**` and on every pull request.

| Order | Gate                                                         | Blocks later steps |
| ----- | ------------------------------------------------------------ | ------------------ |
| 1     | `pnpm install --frozen-lockfile`                             | yes                |
| 2     | `pnpm audit --prod --audit-level high`                       | yes                |
| 3     | `pnpm lint` (`--max-warnings 0`)                             | yes                |
| 4     | `pnpm format:check`                                          | yes                |
| 5     | `pnpm typecheck`                                             | yes                |
| 6     | `pnpm test` (unit)                                           | yes                |
| 7     | `shellcheck` on deploy scripts                               | yes                |
| 8     | Pinned restic install, PostgreSQL client tools               | yes                |
| 9     | `pnpm db:migrate` + `migrate:status` (PostgreSQL 16 service) | yes                |
| 10    | `pnpm test:integration` (`BACKUP_TESTS_REQUIRED=yes`)        | yes                |
| 11    | `pnpm build`                                                 | yes                |
| 12    | Demo seed, `pnpm e2e` (Chromium)                             | yes                |

Not gated: coverage threshold, duplication, dead code, bundle size outside the e2e budget, container image build,
secret scanning inside the workflow (done by an external app), SAST, licence check, dev-dependency audit.
The workflow comment states CI "shows the result and does not block deployment"; branch protection is an owner
setting and is recorded as not enabled (EA-033).

**State on the PR head** (`gh api repos/<owner>/<repo>/commits/6c75049…/check-runs` and `…/actions/runs/<id>/jobs`,
read 2026-12-23): pull request #1 open, `mergeable_state: unstable`.

| Check                                | Conclusion  | Detail                                                                                                              |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `Lint, types, tests, build, browser` | **failure** | Steps 1–5 above succeeded; "Unit tests" failed; shellcheck, migrations, integration, build and e2e were **skipped** |
| `GitGuardian Security Checks`        | success     | External app                                                                                                        |

Consequence: on this commit CI has never executed migrations, integration tests, the production build or e2e.
The 9 failures are the ones in §2.2. A local run on `72ac3aa` (branch `codex/online-audit-fixes`, not merged here)
records 4,133 unit tests passing (`PROJECT_HANDOFF.md` at `72ac3aa`, line 239); CI state of that commit: NOT VERIFIED.

## 13. Security hygiene quick facts

Inventory only; the depth review is a later phase.

| Topic               | Fact                                                                                                                                                                                                     | Evidence                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Secret scanning     | GitGuardian check runs on the PR head and passed. No scanner step inside `ci.yml`; no pre-commit hook in the repo.                                                                                       | GitHub check-runs API; `.github/workflows/ci.yml`                                                                               |
| CSP                 | Per-request nonce policy built in the proxy; allow-list in config.                                                                                                                                       | `apps/web/src/proxy.ts`, `apps/web/src/server/nonce.ts`, `apps/web/src/config/csp.ts`                                           |
| CSP third parties   | Allow-list includes two public CDNs used to load camera/pose models and WASM at runtime.                                                                                                                 | `apps/web/src/config/csp.ts:14-15`, `apps/web/src/features/online/form-scan-vision.ts:7-11`                                     |
| Static headers      | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`; camera allowed only on a second header set.                            | `apps/web/next.config.ts:10-28`                                                                                                 |
| Rate limiting       | Fixed-window limiter, **in process memory** (a `Map`), used by payments, checkout, partner and admin throttles. Not shared across instances; reset on restart. Customer OTP limits live in the database. | `apps/web/src/server/rate-limit/fixed-window.ts`; `apps/web/src/server/*/throttle.ts`; `packages/db/src/account/otp-session.ts` |
| Cookie flags        | Admin: `httpOnly`, `sameSite: strict`, `secure` passed in by the caller. Customer, partner, online, cart, attribution: `httpOnly`, `sameSite: lax`, `secure` in production / on HTTPS.                   | `apps/web/src/server/admin/cookie.ts`, `account/session.ts`, `partner/session.ts`, `online/auth.ts`, `cart/cookie.ts`           |
| Card data           | Project rule: no card data stored; hosted provider fields only. PCI scope not assessed here.                                                                                                             | `CLAUDE.md`; `docs/PAYMENTS.md`                                                                                                 |
| Dependency audit    | Production high+ gate in CI; currently clean.                                                                                                                                                            | §8                                                                                                                              |
| Container           | Image runs as non-root `node`; single-stage image carrying the full workspace and dev dependencies.                                                                                                      | `deploy/Dockerfile`                                                                                                             |
| Open security items | 13 security-domain findings, none fully closed on production.                                                                                                                                            | `docs/audit/ENGINEERING_AUDIT.md` (EA-007..011, 041..044, 079, 096, 097, 102)                                                   |

## What was run, and what failed to run

| Command / tool                                        | Outcome                                                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `size.py`, `git ls-files`, `grep`, `rg` counts        | OK                                                                                                 |
| `vitest list` (unit ×5, integration ×4, no database)  | OK                                                                                                 |
| `playwright test --list`                              | OK                                                                                                 |
| Unit coverage ×5 (v8)                                 | OK after two tool workarounds (see §3); `apps/web` exits 1 because of the 9 known failures         |
| `pnpm lint`                                           | OK, exit 0                                                                                         |
| ESLint with scratch configs (complexity, non-null)    | OK                                                                                                 |
| `jscpd` (three thresholds)                            | OK                                                                                                 |
| `knip`                                                | OK (default config)                                                                                |
| `pnpm audit --prod`, `pnpm audit`, `pnpm outdated -r` | OK                                                                                                 |
| GitHub REST (PR, check-runs, job steps)               | OK. `gh pr checks` failed first: GraphQL is blocked in this session (HTTP 403); REST used instead  |
| `npm install` of tools into the scratchpad            | FAILED (`Cannot read properties of null (reading 'edgesOut')`); `pnpm add --ignore-workspace` used |
| `pnpm format:check`, `pnpm typecheck`                 | NOT RUN locally; both succeeded in CI on `6c75049` (§12)                                           |
| Integration tests, e2e, `pnpm build`, Lighthouse      | NOT RUN by instruction                                                                             |
