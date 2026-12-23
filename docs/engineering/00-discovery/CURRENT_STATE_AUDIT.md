# Current State Audit — Phase Zero

|          |                                                                                                                                                                                               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline | `claude/engineering-audit-v1` @ `6c75049`, 2026-12-23                                                                                                                                         |
| Purpose  | Factual synthesis per quality attribute. **No scores are assigned here**; a separate scorecard does that.                                                                                     |
| Evidence | **[M§n]** = measured in [BASELINE_METRICS.md](BASELINE_METRICS.md) section n. **EA-nnn** = finding in `docs/audit/ENGINEERING_AUDIT.md` (quoted, not re-audited). File paths = read directly. |
| Limits   | No production, staging or provider access. Anything about the live system is quoted from the audit or `PROJECT_HANDOFF.md`, or marked **NOT VERIFIED**.                                       |

Related: [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) (TD ids), [RISK_REGISTER.md](RISK_REGISTER.md) (R and B ids).

## 0. System in one table

| Fact                | Value                                                                                                                         | Evidence                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Shape               | One pnpm monorepo, one deployable Next.js 16 app (`apps/web`) and four libraries (`db`, `domain`, `payments`, `tracking`)     | `pnpm-workspace.yaml`, package manifests    |
| Products in the app | Club site with memberships and checkout, blog, admin panel, the Yalla Start online member area, partner portal, store, wallet | `apps/web/src/app`, `apps/web/src/server/*` |
| Size                | 1,373 source files / 143,447 lines (TS, TSX, CSS); 442 test files / 56,218 lines                                              | [M§1]                                       |
| Data                | PostgreSQL 16 via Prisma 7: 59 models, 16 enums, 44 migrations                                                                | [M§1]                                       |
| Runtime             | One host, Docker Compose: `db`, `app`, `caddy`, `backup`                                                                      | `deploy/compose.yml`                        |
| Not in this repo    | The CRM (separate repository, per `CLAUDE.md`). Its integration surface was not examined here.                                | `CLAUDE.md`                                 |
| Production          | Runs commit `79f2c9e` by image swap; this branch's fixes are not deployed                                                     | `PROJECT_HANDOFF.md`; EA-100                |

## 1. Maintainable

| Aspect       | Finding                                                                                                                                                                       | Evidence                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Exists       | Strict type-checked ESLint presets, limits of 60 lines per function, 300 per file, cyclomatic 10, no `any`, no magic numbers, zero warnings allowed                           | `eslint.config.mjs`     |
| Works        | `pnpm lint` exit 0. 0 `any`, 0 non-null assertions, 0 `@ts-` comments, 0 `eslint-disable`, 0 TODO markers in non-test source. 0 functions over 60 lines, 0 over cyclomatic 10 | [M§4], [M§6]            |
| Works        | Token-level duplication 0.29% (28 clones)                                                                                                                                     | [M§5]                   |
| Incomplete   | No CSS linter and no CSS size limit: 15 of 141 CSS files exceed 300 lines, the largest is 1,516                                                                               | [M§4]                   |
| Incomplete   | No cognitive-complexity or nesting rule (1 violation of each at the directive's thresholds)                                                                                   | [M§4]                   |
| Fragile      | 132 functions are 51–60 lines; 15 sit at exactly 60. An earlier formatting pass exposed 42 limit violations that had been hidden by dense lines                               | [M§4]; `TEST_REPORT.md` |
| Duplicated   | Constants and rules repeated in different shapes (not visible to a clone detector)                                                                                            | EA-057                  |
| Dead code    | 12 files, 143 exports, 59 types reported unused; unreviewed                                                                                                                   | [M§7]                   |
| Over-complex | The online member area: one catch-all route for 13 screens, the heaviest bundle, the seven largest CSS files                                                                  | EA-053; [M§4], [M§9]    |

## 2. Secure

| Aspect        | Finding                                                                                                                                                                 | Evidence                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Exists        | Nonce-based CSP, HSTS, frame denial, `nosniff`, referrer and permissions policies                                                                                       | `apps/web/src/proxy.ts`, `apps/web/next.config.ts` |
| Exists        | `httpOnly` cookies everywhere; `sameSite: strict` for admin, `lax` elsewhere                                                                                            | [M§13]                                             |
| Exists        | Admin authentication with MFA and recovery codes (integration tests present)                                                                                            | `packages/db/src/staff-mfa.integration.test.ts`    |
| Exists        | Secret scanning on pull requests (external app, passing); production dependency audit gate in CI (clean)                                                                | [M§8], [M§12]                                      |
| Exists        | Rule and guard test against links to a domain the owner does not own                                                                                                    | `apps/web/src/server/owned-domains.test.ts`        |
| Incomplete    | 13 security findings; 2 fixed and 3 partly fixed in this branch; none deployed                                                                                          | EA-007..011, 041..044, 079, 096, 097, 102          |
| Fragile       | Rate limits held in process memory                                                                                                                                      | `apps/web/src/server/rate-limit/fixed-window.ts`   |
| Fragile       | Camera models and WASM fetched from two third-party CDNs at runtime                                                                                                     | `apps/web/src/features/online/form-scan-vision.ts` |
| Business risk | Backup of customer data and live payment keys stored on the production disk beside its key                                                                              | EA-102                                             |
| Business risk | Health data without consent flow, over-broad staff access, order token usable as a lasting credential                                                                   | EA-028, 041, 042                                   |
| NOT VERIFIED  | ASVS Level 2 mapping, penetration test, full-history secret scan, PCI scope, production header and TLS configuration. No formal compliance claim can be made from this. | —                                                  |

## 3. Scalable

| Aspect         | Finding                                                                                                    | Evidence                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Exists         | App container behind a reverse proxy; database in its own container; hot-path indexes added in this branch | `deploy/compose.yml`; `PROJECT_HANDOFF.md` |
| Scale-limiting | Single host for app, database, proxy and backups; staging shares it                                        | `deploy/compose.yml`; EA-066               |
| Scale-limiting | Whole public site is `force-dynamic` with no data cache: every view queries the database                   | EA-058                                     |
| Scale-limiting | In-memory rate limiting and a local media volume tie the app to one instance                               | [M§13]; `deploy/Dockerfile`                |
| Scale-limiting | No statement or idle-transaction timeouts; pool defaults not tuned                                         | EA-081                                     |
| Scale-limiting | Background work depends on host timers that are not installed                                              | EA-017                                     |
| NOT VERIFIED   | Load capacity, database size and growth, query performance under load. No load test exists in the repo.    | `TEST_REPORT.md`                           |

## 4. Reliable

| Aspect        | Finding                                                                                                                               | Evidence                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Exists        | Server-side payment verification before activation; idempotent settlement path; concurrency integration tests for orders, wallet, OTP | `CLAUDE.md` rules; `packages/db/src/*-concurrency*`, `settle-single-path.test.ts` |
| Exists        | Health endpoint returning status, database state and version                                                                          | `apps/web/src/app/api/health/route.ts`                                            |
| Exists        | Container restart policy and health checks for `db` and `app`                                                                         | `deploy/compose.yml`                                                              |
| Incomplete    | Reconciliation, order expiry and digital-delivery jobs not installed; no refund flow                                                  | EA-017, 045, 047                                                                  |
| Fragile       | Migrations run during container start: a failing migration stops the site                                                             | EA-019                                                                            |
| Fragile       | Production image can be silently replaced by an older build; no working automated rollback                                            | EA-100, 101                                                                       |
| Business risk | Membership freeze does nothing; renewal loses days; scheduled membership not activated                                                | EA-006, 027, 046                                                                  |
| Business risk | BNPL providers outside the payment engine; double-charge path                                                                         | EA-002, 003, 095                                                                  |
| NOT VERIFIED  | Uptime, error rates, restore time, provider sandbox behaviour, migration behaviour on real data                                       | `TEST_REPORT.md`; EA-104                                                          |

## 5. Testable

| Aspect       | Finding                                                                                                                                     | Evidence         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Exists       | 4,130 unit tests (280 files), at least 643 integration cases (76 files, real PostgreSQL), 732 e2e test-project runs (67 specs, 24 projects) | [M§2]            |
| Works        | Domain logic is framework-free (lint-enforced) and tested at 96.9% lines / 87.8% branches                                                   | [M§3]            |
| Works        | 4,121 unit tests pass                                                                                                                       | [M§2]            |
| Broken       | 9 unit tests fail on the baseline (4 files, all `apps/web`); CI therefore never reaches integration, build or e2e                           | [M§2.2], [M§12]  |
| Incomplete   | Unit coverage: `apps/web` 31.5% lines / 26.8% branches; `src/app` 0.4%; `src/features` 5.4%; `server/online` 17.8%; `server/account` 35.1%  | [M§3]            |
| Incomplete   | No e2e for the online member area, partner portal, store, account                                                                           | EA-036; [M§11]   |
| Incomplete   | No coverage tool in the repo and no threshold; combined unit + integration coverage has never been measured                                 | [M§3]            |
| Fragile      | Integration packages must run sequentially on one shared database; parallel runs corrupt each other                                         | `TEST_REPORT.md` |
| NOT VERIFIED | Integration and e2e results on `6c75049`; payment sandbox; deploy scripts under real Docker                                                 | [M§2.3]          |

## 6. Observable

| Aspect       | Finding                                                                                                                          | Evidence                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Exists       | Structured logger with named events and a rule against logging secrets or full phone numbers; `console` banned elsewhere by lint | `apps/web/src/server/logger.ts`; [M§6]                              |
| Exists       | Health endpoint with version header; audit-log table for staff and system actions                                                | `api/health/route.ts`; `packages/db` schema                         |
| Exists       | Payment incident records in the payment engine; BNPL webhooks open incidents in this branch only                                 | EA-003; `PROJECT_HANDOFF.md`                                        |
| Incomplete   | No error tracking, metrics, tracing or alerting integration found in the repo                                                    | `rg -i 'sentry\|opentelemetry\|datadog\|prometheus'` → no code hits |
| Incomplete   | Health covers database reachability only (not migrations, jobs or queues); log rotation only for the proxy; no memory limits     | EA-069; `deploy/compose.yml`                                        |
| Incomplete   | No real-user performance monitoring                                                                                              | [M§10]                                                              |
| NOT VERIFIED | What is actually collected or alerted on the production host                                                                     | —                                                                   |

## 7. Accessible

| Aspect       | Finding                                                                                                                                      | Evidence                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Exists       | axe-core WCAG 2.2 AA checks in 17 e2e files: 13 public paths in 2 locales, checkout, payment screens, admin areas; a skip-link keyboard test | [M§11]                                   |
| Exists       | RTL-first Arabic UI with dictionaries as the single text source (rule); reduced-motion handling in tests                                     | `CLAUDE.md`; `apps/web/e2e/a11y.spec.ts` |
| Incomplete   | The online member area, account, partner portal and store have no automated accessibility check                                              | [M§11]                                   |
| Broken       | Known defects in the member area: weak focus indicator, contrast, missing `h1`, unnamed fields, tiny text, popup focus, RTL order            | EA-039, 040, 071..075, 093               |
| NOT VERIFIED | Result of the axe suite on `6c75049`; screen-reader and keyboard testing; WCAG conformance level. No conformance claim can be made.          | [M§11]                                   |

## 8. Modular

| Aspect       | Finding                                                                                                                                                  | Evidence                   |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Exists       | Four packages with a clear direction: `domain` (pure rules) ← `db` ← `payments`, `tracking` ← `web`                                                      | package manifests          |
| Works        | `domain` may not import the framework or the database; enforced by lint; no violations                                                                   | `eslint.config.mjs`; [M§4] |
| Works        | Server code isolated under `apps/web/src/server`; 128 files import `server-only`                                                                         | [M§1]                      |
| Incomplete   | Two brands and six product areas ship as one deployable with one database; brand separation is by host and route, not by module                          | EA-051; `apps/web/src/app` |
| Leaky        | Strings in server code and components, server actions without schema validation, environment read outside `getEnv()`, drafts table read by a public page | EA-054, 055, 056           |
| Over-complex | Catch-all route for 13 screens                                                                                                                           | EA-053                     |
| Fragile      | Member-area UI directory has a separate owner by convention only (documented rule, no technical boundary)                                                | `CLAUDE.md`                |

## 9. Performant

| Aspect         | Finding                                                                                                 | Evidence      |
| -------------- | ------------------------------------------------------------------------------------------------------- | ------------- |
| Exists         | Lab budgets in e2e for public club pages: LCP, CLS, JS and CSS bytes                                    | [M§10]        |
| Measured       | First-load JS 576 KB (shared shell) to 797 KB uncompressed; home 655 KB (205 KB gzip); admin 745–789 KB | [M§9]         |
| Measured       | Five static assets over 1 MB (15.3 MB), including two PNGs of about 2 MB used from CSS                  | [M§9]; EA-038 |
| Scale-limiting | No caching of public pages or data                                                                      | EA-058        |
| Incomplete     | Camera analyser statically imported into the workout bundle                                             | EA-091        |
| DEFERRED       | Lighthouse lab run (method defined)                                                                     | [M§10]        |
| NOT AVAILABLE  | Field Core Web Vitals                                                                                   | [M§10]        |
| NOT VERIFIED   | Whether the e2e performance budgets pass on `6c75049`; server response times; database query times      | —             |

## 10. Documented

| Aspect     | Finding                                                                                                                                         | Evidence                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Exists     | 59 Markdown files under `docs/` and 6 at the root: product spec, architecture, schema, payments, security, testing, deployment, backup, roadmap | [M§1]                                                                    |
| Exists     | Decision log with numbered decisions; handoff log updated per batch; changelog; audit set with deployment and rollback plans                    | `docs/DECISIONS.md`, `PROJECT_HANDOFF.md`, `CHANGELOG.md`, `docs/audit/` |
| Exists     | Status vocabulary that forbids claiming more than was proven                                                                                    | `CLAUDE.md`                                                              |
| Incomplete | Drift between docs and code in architecture, status and README                                                                                  | EA-084                                                                   |
| Incomplete | No API reference, no generated schema diagram, no runbook verified by a second operator                                                         | NOT VERIFIED (not found by file listing)                                 |
| Fragile    | Most documentation is in Arabic; external due-diligence reviewers may need translation                                                          | `docs/` contents                                                         |

## 11. Consistent

| Aspect     | Finding                                                                                                                                           | Evidence                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Exists     | Prettier and EditorConfig; CI formatting gate passed on `6c75049`                                                                                 | `.prettierrc.json`; [M§12]                                                                |
| Exists     | Money as integer minor units through one constructor; `DomainError`/`Result` for business errors; `withErrorHandling` for handlers                | `CLAUDE.md`; `packages/domain/src/money.ts`                                               |
| Exists     | Guard tests for typography scale, design tokens and dictionary usage                                                                              | `apps/web/src/app/text-font.test.ts`, `admin-tokens.test.ts`, `content-consumers.test.ts` |
| Broken     | Those guard tests are the ones failing: the member area and one admin stylesheet do not follow the typography, token and dictionary rules         | [M§2.2]                                                                                   |
| Incomplete | Two UI generations coexist in the member area (dark-theme leftovers on a light UI)                                                                | EA-039                                                                                    |
| Incomplete | Conventional Commits and semantic versioning are not enforced by tooling; package versions are all `0.1.0` while the changelog uses other numbers | package manifests; `CHANGELOG.md`                                                         |

## 12. Easy to onboard

| Aspect       | Finding                                                                                                                        | Evidence                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Exists       | One verification command sequence; `.nvmrc`; pinned package manager; `.env.example` (16 variables); local database via Compose | `CLAUDE.md`, `.env.example`, `docker-compose.yml` |
| Exists       | Frozen lockfile install; install scripts restricted to an allow-list                                                           | `pnpm-workspace.yaml`                             |
| Works        | Tools ran from a clean scratch install in this session without touching manifests                                              | [M] "What was run"                                |
| Incomplete   | README is 29 lines; the real entry point is a 226-line handoff log plus per-agent rule files                                   | `README.md`, `PROJECT_HANDOFF.md`                 |
| Fragile      | A new contributor meets a red unit suite on the baseline                                                                       | [M§2.2]                                           |
| Fragile      | The framework version is newer than common knowledge; the repo instructs reading bundled docs first                            | `CLAUDE.md`, `apps/web/AGENTS.md`                 |
| NOT VERIFIED | Time for a new engineer to reach a green local run                                                                             | —                                                 |

## 13. Cost-efficient to operate

| Aspect         | Finding                                                                                                           | Evidence                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Exists         | Small footprint: one host, four containers, open-source stack, no paid observability or queue service in the repo | `deploy/compose.yml`           |
| Exists         | 8 runtime dependencies in the web app beyond workspace packages; 0 unused dependencies reported                   | `apps/web/package.json`; [M§7] |
| Incomplete     | Single-stage container image carrying the full workspace and dev dependencies                                     | `deploy/Dockerfile`            |
| Scale-limiting | Every public page view hits the database (no cache), so cost grows linearly with traffic                          | EA-058                         |
| Business risk  | Low infrastructure cost is bought with single-host risk: no redundancy, staging on the same machine               | EA-066                         |
| Business risk  | OTP sending has no per-address or daily cap                                                                       | EA-008                         |
| NOT VERIFIED   | Actual hosting, messaging and provider costs; image size; resource usage. No cost data exists in the repo.        | —                              |

## 14. Cross-cutting observations

| #   | Observation                                                                                                                                                                           | Evidence                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 1   | Static code hygiene is strong and enforced; the weaknesses are in what the code does not do yet (jobs, refunds, freeze, safety gates) and in how it is delivered.                     | [M§4], [M§6]; TD-01..TD-25        |
| 2   | Quality concentrates in `packages/domain` and the club/checkout/admin surfaces; the Yalla Start member area is the weakest on every measured axis (coverage, bundle, CSS, a11y, e2e). | [M§3], [M§4], [M§9], [M§11]       |
| 3   | The gap between the repository and production is itself the largest finding: a hand-promoted image, undeployed fixes, pending migrations, and a CI gate that is red and non-blocking. | EA-100, 104, 105; [M§12]          |
| 4   | Several blockers need owner decisions, not code.                                                                                                                                      | RISK_REGISTER §3                  |
| 5   | Much remains unproven rather than known-bad: provider sandbox, real-data migrations, e2e on the baseline, lab and field performance.                                                  | RISK_REGISTER §1 (9 NOT VERIFIED) |
