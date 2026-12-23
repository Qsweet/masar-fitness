# Quality Scorecard

|                     |                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Assessed            | 2026-12-23. Baseline `6c75049`, plus facts recorded for `72ac3aa` and the uncommitted plan-grid/freeze batch where stated |
| Overall score       | **43.69 / 100** (target: at least 95)                                                                                     |
| Assessment coverage | **111 of 124** applicable criteria (90%)                                                                                  |
| Release verdict     | **NOT PRODUCTION-READY**: 8 of 10 global blockers OPEN, 2 NOT VERIFIED, 0 CLOSED                                          |

This is an internal assessment, not a certification or a claim of conformance to any standard.

## 1. Scoring rule

- Credit per criterion: PASS = 1, PARTIAL = 0.5, FAIL = 0, NOT VERIFIED = 0. NOT APPLICABLE is excluded.
- Category score = weight × total credit ÷ number of applicable criteria. The overall score is the sum of the categories.
- Coverage = share of applicable criteria whose status is not NOT VERIFIED. It is reported beside the score and never added to it.
- A fix that exists only on a branch earns PARTIAL at most for any criterion about the live system.
- Criteria within a category weigh the same. The score is therefore a trend indicator; release decisions follow section 4.
- Discovery documents cited by name are in [00-discovery](00-discovery/). EA ids are in [ENGINEERING_AUDIT.md](../audit/ENGINEERING_AUDIT.md); ENG ids are in [TASK_BACKLOG.md](TASK_BACKLOG.md).

## 2. Summary

| Category                           | Weight  | PASS   | PARTIAL | FAIL   | NOT VERIFIED | N/A   | Score     | Coverage          |
| ---------------------------------- | ------- | ------ | ------- | ------ | ------------ | ----- | --------- | ----------------- |
| Architecture and Modularity        | 15      | 3      | 5       | 3      | 1            | 0     | 6.88      | 11/12 (92%)       |
| Code Quality and Maintainability   | 15      | 4      | 7       | 1      | 0            | 0     | 9.38      | 12/12 (100%)      |
| Defensive Security and Privacy     | 15      | 1      | 7       | 3      | 1            | 0     | 5.62      | 11/12 (92%)       |
| Automated Testing and QA           | 12      | 1      | 8       | 2      | 1            | 0     | 5.00      | 11/12 (92%)       |
| Database and Data Integrity        | 10      | 3      | 8       | 1      | 0            | 0     | 5.83      | 12/12 (100%)      |
| E-commerce and Payment Reliability | 10      | 2      | 5       | 3      | 1            | 1     | 4.09      | 10/11 (91%)       |
| Performance and Scalability        | 8       | 1      | 2       | 4      | 5            | 0     | 1.33      | 7/12 (58%)        |
| DevOps and Reliability             | 5       | 0      | 5       | 6      | 0            | 0     | 1.14      | 11/11 (100%)      |
| Frontend and Accessibility         | 5       | 0      | 6       | 1      | 2            | 0     | 1.67      | 7/9 (78%)         |
| SEO and Marketing Data Integrity   | 3       | 2      | 4       | 1      | 2            | 0     | 1.33      | 7/9 (78%)         |
| Documentation and Onboarding       | 2       | 6      | 5       | 1      | 0            | 0     | 1.42      | 12/12 (100%)      |
| **Total**                          | **100** | **23** | **62**  | **26** | **13**       | **1** | **43.69** | **111/124 (90%)** |

Category scores are shown rounded; the total is computed from unrounded values.

## 3. Criteria and evidence

### Architecture and Modularity (15)

Score **6.88 / 15** = 15 × 5.5 ÷ 12. Coverage 11/12 (92%).

| #     | Acceptance criterion                                                                 | Status       | Evidence                                                                                                  |
| ----- | ------------------------------------------------------------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------- |
| AR-01 | Deployable shape is a justified modular monolith; package graph is acyclic           | PASS         | ARCHITECTURE_MAP §3, §7                                                                                   |
| AR-02 | Domain layer is free of framework and database imports, enforced by lint             | PASS         | ARCHITECTURE_MAP §3; `eslint.config.mjs`                                                                  |
| AR-03 | No circular dependencies at file level                                               | NOT VERIFIED | ARCHITECTURE_MAP §3: tool not installed, not run                                                          |
| AR-04 | Server code does not depend on UI folders                                            | FAIL         | 23 server files import from `components/` or `features/` (ARCHITECTURE_MAP §4)                            |
| AR-05 | Data access is confined to the data layer                                            | FAIL         | 149 direct Prisma calls in 50 files of `apps/web`; 31 UI-layer files call `getDb()` (ARCHITECTURE_MAP §4) |
| AR-06 | Business rules live in domain modules, not in UI or routes                           | PARTIAL      | Mostly true for commerce; 12 concrete leaks (ARCHITECTURE_MAP §5)                                         |
| AR-07 | External providers sit behind ports/adapters                                         | PARTIAL      | Card gateway yes; Tabby, Tamara and wallet settlement outside the port (EA-003, EA-095)                   |
| AR-08 | Configuration is centralised and validated                                           | PARTIAL      | `getEnv()` validates at boot; 25 files read `process.env` directly (EA-056)                               |
| AR-09 | Brand boundary is explicit in data and routing                                       | FAIL         | No brand key in the schema; the Yalla Start host serves every club page (EA-051; DATABASE_OVERVIEW §6)    |
| AR-10 | Brands keep independent theme, content, pricing, payment and analytics configuration | PARTIAL      | Theme and content separate; payment accounts and analytics fully shared (ARCHITECTURE_MAP §6)             |
| AR-11 | Monorepo recommendation and significant decisions are recorded with trade-offs       | PASS         | ARCHITECTURE_MAP §8; `docs/DECISIONS.md`                                                                  |
| AR-12 | Background processing is separated and actually operated                             | PARTIAL      | Workers exist; reconciliation and expiry have no installer, digital delivery has no unit (EA-017)         |

### Code Quality and Maintainability (15)

Score **9.38 / 15** = 15 × 7.5 ÷ 12. Coverage 12/12 (100%).

| #     | Acceptance criterion                                              | Status  | Evidence                                                                                                         |
| ----- | ----------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| CQ-01 | Lint passes with zero warnings                                    | PASS    | `pnpm lint` exit 0 on `6c75049` (BASELINE_METRICS §4)                                                            |
| CQ-02 | Formatting is automated and passes                                | PASS    | CI formatting step on `6c75049` (BASELINE_METRICS §12)                                                           |
| CQ-03 | Strict typing: no `any`, no suppressions, type check passes       | PASS    | 0 `any`, 0 `@ts-*`, 0 `eslint-disable` (BASELINE_METRICS §6); CI type step passed                                |
| CQ-04 | Items above the review thresholds are reviewed and dispositioned  | PARTIAL | 132 functions of 51–60 lines, 1 cognitive, 1 nesting; hard limits hold, no review recorded (BASELINE_METRICS §4) |
| CQ-05 | Confirmed dead code and unused dependencies are resolved          | PARTIAL | 0 unused dependencies; 12 files, 143 exports, 59 types untriaged (BASELINE_METRICS §7; EA-086, EA-099)           |
| CQ-06 | Duplicated code and business logic are within an agreed threshold | PARTIAL | Token clones 0.29%; semantic duplicates remain and no threshold is agreed or gated (EA-057)                      |
| CQ-07 | No hard-coded commercial or environment values                    | PARTIAL | Lint bans magic numbers; literals remain in UI components (ARCHITECTURE_MAP §5 items 1, 3, 5)                    |
| CQ-08 | Errors are handled consistently, without silent failures          | PARTIAL | `DomainError`/`withErrorHandling` in place; silent failures in EA-050, EA-064 and sign-in e-mail                 |
| CQ-09 | Reusable validation schemas guard every server action             | PARTIAL | Some action parameters have no schema (EA-055)                                                                   |
| CQ-10 | Stylesheets are linted and size-controlled                        | FAIL    | No CSS linter; 15 of 141 files exceed 300 lines, largest 1,516 (BASELINE_METRICS §4)                             |
| CQ-11 | No leftover debug statements or deferred-work markers             | PASS    | 0 TODO/FIXME; 3 `console` calls, all in exempted files (BASELINE_METRICS §6)                                     |
| CQ-12 | User-facing text comes from dictionaries                          | PARTIAL | Holds for the club UI, not for Yalla Start, store and parts of admin (EA-055; ARCHITECTURE_MAP §5)               |

### Defensive Security and Privacy (15)

Score **5.62 / 15** = 15 × 4.5 ÷ 12. Coverage 11/12 (92%).

| #     | Acceptance criterion                                                              | Status       | Evidence                                                                                                                                          |
| ----- | --------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| SP-01 | Authentication and session controls meet the target level for all four identities | PARTIAL      | Staff password + TOTP; OTP and partner PIN hardening is branch-only and incomplete (EA-007, 008, 009, 079, 096)                                   |
| SP-02 | Administrative functions enforce server-side authorization                        | PARTIAL      | Guard-coverage and permission tests exist; two staff admin-sales browser specs fail for untriaged reasons (ENG-005); role scope too wide (EA-042) |
| SP-03 | Health data is processed with consent, least privilege, read audit and deletion   | FAIL         | EA-028, EA-041, EA-042                                                                                                                            |
| SP-04 | File upload controls are reviewed and tested                                      | NOT VERIFIED | No review recorded in the discovery set (ENG-019)                                                                                                 |
| SP-05 | All external input is validated; database access is parameterised                 | PARTIAL      | ORM access; action schemas incomplete (EA-055); instalment webhook body read before the limit (EA-044)                                            |
| SP-06 | Security headers and CSP are complete and minimal                                 | PARTIAL      | Nonce CSP and HSTS exist; two public CDNs allowed (ENG-009), policy tied to first document (EA-052); production headers not checked               |
| SP-07 | Rate limits are effective on sensitive endpoints                                  | PARTIAL      | In-memory, per process; no per-address or daily OTP cap (EA-008, 044, 097; BASELINE_METRICS §13)                                                  |
| SP-08 | Secrets and backups are protected                                                 | FAIL         | Encrypted backup of customer data and live keys recorded next to its key on the production host, no retention (EA-102)                            |
| SP-09 | No known high or critical dependency advisory                                     | PARTIAL      | Branch clean: 0 in production dependencies (BASELINE_METRICS §8). The fix (`c683219`) is not in the running release `79f2c9e`                     |
| SP-10 | No card data handled or stored; logs exclude secrets and full phone numbers       | PASS         | Hosted provider page only (INTEGRATIONS_MAP §2); logger rule (CURRENT_STATE_AUDIT §6)                                                             |
| SP-11 | Critical administrative actions are auditable                                     | PARTIAL      | `audit_logs` append-only; gaps for digital profile edits, erasure and ledger TRUNCATE (DATABASE_OVERVIEW §4 row 10; EA-082)                       |
| SP-12 | An OWASP ASVS 5.0 Level 2 checklist exists and is verified                        | FAIL         | Not created (ENG-019)                                                                                                                             |

### Automated Testing and QA (12)

Score **5.00 / 12** = 12 × 5 ÷ 12. Coverage 11/12 (92%).

| #     | Acceptance criterion                                                 | Status       | Evidence                                                                                                                            |
| ----- | -------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| QA-01 | Zero failing required unit tests                                     | PARTIAL      | 9 of 4,130 fail on `6c75049`; 4,133 pass on `72ac3aa`, locally only and not merged                                                  |
| QA-02 | Integration tests pass completely                                    | PARTIAL      | 680 passed, 12 skipped on `72ac3aa` locally; never executed in CI on the branch head                                                |
| QA-03 | Required end-to-end tests pass with no unexplained flakiness         | FAIL         | 59 + 2 failures and one admin test that passed on retry in the plan-grid batch run (TEST_RESULTS §4)                                |
| QA-04 | Overall meaningful line coverage is at least 85%                     | NOT VERIFIED | Combined unit + integration coverage never measured. Unit only: `apps/web` 31.5% (BASELINE_METRICS §3)                              |
| QA-05 | Critical business logic line coverage is at least 95%                | PARTIAL      | Domain commerce 98.4%, payments 99.1%, wallet 96.2%; domain online 93.0%, `server/payments` 68.3% unit-only (BASELINE_METRICS §3.3) |
| QA-06 | Branch coverage is reported separately                               | PASS         | BASELINE_METRICS §3                                                                                                                 |
| QA-07 | All applicable mandatory scenarios are covered                       | PARTIAL      | 19 applicable: 11 full, 7 partial, 1 none (BUSINESS_WORKFLOWS §22)                                                                  |
| QA-08 | Accessibility tests cover all customer surfaces                      | PARTIAL      | axe in 17 e2e files; member area, account, partner and store not covered (BASELINE_METRICS §11)                                     |
| QA-09 | Performance is tested automatically                                  | PARTIAL      | Budgets for public club templates only, currently failing; no load test (ENG-006, ENG-033)                                          |
| QA-10 | Migrations are tested from empty and from a production-like state    | PARTIAL      | Both done locally; not on a copy of real data, never in CI on the head (EA-104)                                                     |
| QA-11 | Authorization is tested defensively across roles, members and brands | PARTIAL      | Staff roles covered; no brand-isolation or member-area browser test (BUSINESS_WORKFLOWS §22 rows 20–21)                             |
| QA-12 | Provider contracts are verified against real sandbox responses       | FAIL         | All provider tests use a fake; shapes come from documentation (`docs/audit/TEST_REPORT.md`; ENG-007)                                |

### Database and Data Integrity (10)

Score **5.83 / 10** = 10 × 7 ÷ 12. Coverage 12/12 (100%).

| #     | Acceptance criterion                                         | Status  | Evidence                                                                                                                                             |
| ----- | ------------------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| DB-01 | Money is stored in exact integer minor units                 | PASS    | DATABASE_OVERVIEW §4 row 1                                                                                                                           |
| DB-02 | Orders have unique identifiers                               | PASS    | DATABASE_OVERVIEW §4 row 2                                                                                                                           |
| DB-03 | Payment events cannot create duplicate orders or settlements | PARTIAL | Unique keys and one settlement path; instalment sessions unseen (EA-095), receipts can duplicate (EA-106)                                            |
| DB-04 | Membership activation and duration are consistent            | PARTIAL | Activated once inside settlement; scheduled renewals never activate (EA-046), freeze and renewal lose days (EA-006, 027)                             |
| DB-05 | Finite resources are concurrency-safe                        | PARTIAL | Coupon limits safe; partner cap fix is branch-only and the QR token is lost on replay (EA-048). No physical inventory exists                         |
| DB-06 | Refunds are traceable                                        | FAIL    | Table and state machine exist, nothing writes a refund (EA-045)                                                                                      |
| DB-07 | Historical order prices are preserved                        | PASS    | DATABASE_OVERVIEW §4 row 7                                                                                                                           |
| DB-08 | Time zones are handled consistently                          | PARTIAL | `timestamptz` everywhere; UTC slicing in member dates (EA-085; DATABASE_OVERVIEW §4 row 8)                                                           |
| DB-09 | Customer data is isolated by tenant and brand                | PARTIAL | `club_id` in admin queries; public flows use the first club row, no brand key (DATABASE_OVERVIEW §4 row 9)                                           |
| DB-10 | Constraints, indexes and query patterns are adequate         | PARTIAL | No request-path N+1 found; missing foreign key, 34 unindexed foreign keys, no statement timeout (EA-081, 082)                                        |
| DB-11 | Migrations are additive, tested and safely applied           | PARTIAL | 44 migrations, forward-only; run inside container boot, four pending on production (EA-019, EA-104)                                                  |
| DB-12 | Backup, restore and retention are defined and verified       | PARTIAL | Restore tested locally and once in a lab container; server installation and most retention rules unverified or absent (DATABASE_OVERVIEW §5; EA-034) |

### E-commerce and Payment Reliability (10)

Score **4.09 / 10** = 10 × 4.5 ÷ 11. Coverage 10/11 (91%).

| #     | Acceptance criterion                                                                         | Status         | Evidence                                                                                                                       |
| ----- | -------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| EC-01 | Pricing, VAT, currency and totals are computed on the server and constrained in the database | PASS           | DATABASE_OVERVIEW §4 rows 1, 7; BUSINESS_WORKFLOWS §2                                                                          |
| EC-02 | Coupons are validated on the server, including limits                                        | PASS           | BUSINESS_WORKFLOWS §4, §22 rows 9–10                                                                                           |
| EC-03 | Processing is idempotent for duplicate and out-of-order events                               | PARTIAL        | Verified by tests for the card gateway; instalments bypass the engine (EA-003), receipts race (EA-106)                         |
| EC-04 | Activation follows a verified server-side confirmation, never a redirect                     | PARTIAL        | Rule enforced by settlement code; Tabby webhook has no header authentication (EA-012); fixes not deployed                      |
| EC-05 | An order is paid only when the correct amount is captured                                    | PARTIAL        | Decision table is branch-only; Tamara activates at authorisation with no capture call (EA-002)                                 |
| EC-06 | One order cannot be collected twice across methods                                           | FAIL           | Wallet cannot see open Tabby/Tamara sessions (EA-095)                                                                          |
| EC-07 | Reconciliation and stuck-payment recovery run in operation                                   | FAIL           | No installer in the repository for reconciliation or expiry timers (EA-017); top-ups have none (EA-015)                        |
| EC-08 | Refunds and entitlement withdrawal are supported                                             | FAIL           | EA-045                                                                                                                         |
| EC-09 | A successful payment survives failure of messaging, delivery or analytics                    | PARTIAL        | Receipt failure keeps settlement; conversions use an outbox; digital delivery rows can stay stuck (EA-047)                     |
| EC-10 | Failed, cancelled, expired and abandoned checkouts are handled                               | PARTIAL        | Failure paths tested; expiry timer not installed, inactive order shows pay buttons, recovery script unwired (EA-017, 063, 099) |
| EC-11 | Supported providers are verified in sandbox                                                  | NOT VERIFIED   | No sandbox call has ever been made (ENG-007)                                                                                   |
| EC-12 | CRM synchronisation is retry-safe                                                            | NOT APPLICABLE | No CRM integration exists in this repository (INTEGRATIONS_MAP §5)                                                             |

### Performance and Scalability (8)

Score **1.33 / 8** = 8 × 2 ÷ 12. Coverage 7/12 (58%).

| #     | Acceptance criterion                                                 | Status       | Evidence                                                                                                   |
| ----- | -------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- |
| PF-01 | Performance budgets are defined and enforced                         | PARTIAL      | Budgets in `apps/web/e2e/quality-sweep.spec.ts`; public club templates only and not reached in CI          |
| PF-02 | Lighthouse Performance is at least 95                                | NOT VERIFIED | Deferred (BASELINE_METRICS §10; ENG-017)                                                                   |
| PF-03 | Lighthouse Accessibility, Best Practices and SEO are at least 95     | NOT VERIFIED | Deferred (ENG-017)                                                                                         |
| PF-04 | Lab LCP is at most 2.5 s and CLS at most 0.1 on representative pages | NOT VERIFIED | No complete recorded run                                                                                   |
| PF-05 | Field Core Web Vitals meet targets at p75                            | NOT VERIFIED | No real-user monitoring in the repository (BASELINE_METRICS §10; ENG-018)                                  |
| PF-06 | JavaScript and CSS stay within budget                                | FAIL         | JS 656,662 B against 650,000 and CSS 183,187 B against 150,000 on `72ac3aa` (TEST_RESULTS §4)              |
| PF-07 | Images and media are optimised                                       | FAIL         | Two PNGs of 2.09 MB and 1.86 MB referenced from CSS; five assets over 1 MB (BASELINE_METRICS §9; EA-038)   |
| PF-08 | Rendering and caching strategy fits public traffic                   | FAIL         | Whole public site is `force-dynamic` with no data cache (EA-058)                                           |
| PF-09 | Code splitting and hydration cost are controlled                     | PARTIAL      | Route-level chunks; 576 KB shared shell, camera analyser imported statically (BASELINE_METRICS §9; EA-091) |
| PF-10 | Fonts are self-hosted and marketing scripts load only after consent  | PASS         | INTEGRATIONS_MAP §4.2, §7                                                                                  |
| PF-11 | API response and database query times are measured                   | NOT VERIFIED | Not measured (DATABASE_OVERVIEW §7)                                                                        |
| PF-12 | The system can scale beyond one instance under a known load          | FAIL         | In-memory limits, local media volume, single host, no load test (CURRENT_STATE_AUDIT §3)                   |

### DevOps and Reliability (5)

Score **1.14 / 5** = 5 × 2.5 ÷ 11. Coverage 11/11 (100%).

| #     | Acceptance criterion                                                                   | Status  | Evidence                                                                                                |
| ----- | -------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| DO-01 | CI validates every proposed merge and can block it                                     | PARTIAL | 12-gate workflow exists; branch protection is off (EA-033)                                              |
| DO-02 | All required CI gates pass on the branch head                                          | FAIL    | Unit step fails on `6c75049`; later steps skipped (BASELINE_METRICS §12)                                |
| DO-03 | CI covers advisories, secrets, coverage, duplication and image build                   | PARTIAL | Advisory gate and external secret scan only (BASELINE_METRICS §12; EA-068)                              |
| DO-04 | The production image is reproducible from a tracked branch                             | FAIL    | Hand-promoted image `79f2c9e`; tracked branch is older (EA-100, EA-105)                                 |
| DO-05 | Rollback is automated and tested                                                       | FAIL    | None works on the server now (EA-101); new script simulated only (EA-032, EA-070)                       |
| DO-06 | Staging is isolated and runs the production deploy path                                | FAIL    | Lab shares the production host and proxy, does not test migrations (EA-066, EA-067)                     |
| DO-07 | Health checks, logging, error monitoring and alerting are in place                     | PARTIAL | Health endpoint and structured logs only (EA-069)                                                       |
| DO-08 | Backup verification and recovery procedures are exercised                              | PARTIAL | Local tests plus one recorded lab restore; server schedule not verified (`docs/BACKUP.md`)              |
| DO-09 | Background jobs are installed and monitored                                            | FAIL    | EA-017, EA-047                                                                                          |
| DO-10 | Service objectives, RTO and RPO are defined                                            | FAIL    | None recorded in `docs/` (ENG-022)                                                                      |
| DO-11 | Local, staging, production, migration, rollback and incident procedures are documented | PARTIAL | `docs/DEPLOYMENT.md`, `docs/BACKUP.md`, `docs/audit/`; drift and no exercised incident runbook (EA-084) |

### Frontend and Accessibility (5)

Score **1.67 / 5** = 5 × 3 ÷ 9. Coverage 7/9 (78%).

| #     | Acceptance criterion                                         | Status       | Evidence                                                                                                        |
| ----- | ------------------------------------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------- |
| FE-01 | Loading, error and empty states exist on every critical flow | PARTIAL      | Error boundaries for club and admin; none dedicated to the member route, silent save failure (EA-053, 064, 074) |
| FE-02 | Layouts work at all supported widths                         | PARTIAL      | Renewal disappears at 84rem and wider (EA-037)                                                                  |
| FE-03 | RTL and Arabic typography are correct                        | PARTIAL      | RTL-first UI; countdown order and other defects (EA-072, 093)                                                   |
| FE-04 | WCAG 2.2 AA: contrast, focus, names and focus management     | FAIL         | EA-039, 040, 071, 073, 074                                                                                      |
| FE-05 | Automated accessibility checks pass on all customer surfaces | PARTIAL      | Club, checkout and admin specs exist; paid member area has none (BASELINE_METRICS §11)                          |
| FE-06 | Design tokens exist and each brand has an independent theme  | PARTIAL      | Separate styles; no shared token contract, dark-theme leftovers (ARCHITECTURE_MAP §6; EA-039)                   |
| FE-07 | Common components are reused consistently                    | PARTIAL      | `components/ui` exists; styles duplicated across admin and partner modules (BASELINE_METRICS §5)                |
| FE-08 | Keyboard and assistive-technology testing is recorded        | NOT VERIFIED | None recorded (BASELINE_METRICS §11)                                                                            |
| FE-09 | Supported browsers and real devices are tested               | NOT VERIFIED | Chromium only; no Safari, Firefox or physical device run recorded                                               |

### SEO and Marketing Data Integrity (3)

Score **1.33 / 3** = 3 × 4 ÷ 9. Coverage 7/9 (78%).

| #     | Acceptance criterion                                                               | Status       | Evidence                                                                                                                                      |
| ----- | ---------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| SE-01 | Canonical tags and metadata are correct                                            | PARTIAL      | Club specs exist; Yalla Start programme pages point to the store page (EA-076)                                                                |
| SE-02 | Sitemaps and robots cover every host                                               | PARTIAL      | Yalla Start host is in no sitemap (EA-077)                                                                                                    |
| SE-03 | Structured data is complete and valid                                              | PARTIAL      | Yalla Start data incomplete or wrong (EA-078)                                                                                                 |
| SE-04 | A URL, redirect and indexability baseline is recorded                              | NOT VERIFIED | Not produced (ENG-029)                                                                                                                        |
| SE-05 | SEO regression checks pass on the branch head                                      | NOT VERIFIED | E2E not run on `6c75049`; no complete later result recorded                                                                                   |
| SE-06 | Purchase events are deduplicated in code with correct value, currency and order id | PASS         | BUSINESS_WORKFLOWS §20; INTEGRATIONS_MAP §4.3. Platform-side result NOT VERIFIED                                                              |
| SE-07 | Purchases carry the correct brand attribution                                      | FAIL         | No brand dimension in purchase payloads (ARCHITECTURE_MAP §6)                                                                                 |
| SE-08 | Consent is respected before tags and server events                                 | PASS         | INTEGRATIONS_MAP §4.1–4.2                                                                                                                     |
| SE-09 | Personal data sent to platforms is minimised and expires                           | PARTIAL      | Hashed phone and 90-day purge; client address and user agent sent to one platform; purge timer on server not verified (INTEGRATIONS_MAP §4.1) |

### Documentation and Onboarding (2)

Score **1.42 / 2** = 2 × 8.5 ÷ 12. Coverage 12/12 (100%).

| #     | Acceptance criterion                                           | Status  | Evidence                                                                              |
| ----- | -------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------- |
| DC-01 | Root README is a sufficient entry point                        | PARTIAL | 29 lines (CURRENT_STATE_AUDIT §12)                                                    |
| DC-02 | A developer onboarding guide exists                            | PARTIAL | `CLAUDE.md` commands and HANDOVER; no timed or second-person trial                    |
| DC-03 | Architecture overview, C4 and module dependency diagrams exist | PASS    | ARCHITECTURE_MAP §1–4                                                                 |
| DC-04 | Entity relationship diagrams exist                             | PASS    | DATABASE_OVERVIEW §2–3                                                                |
| DC-05 | API documentation exists                                       | FAIL    | Handlers are listed (SYSTEM_INVENTORY §4); no reference                               |
| DC-06 | Checkout sequence and payment state machines are documented    | PASS    | INTEGRATIONS_MAP §10; BUSINESS_WORKFLOWS §21                                          |
| DC-07 | Authentication and multi-brand architecture are documented     | PASS    | BUSINESS_WORKFLOWS §1; ARCHITECTURE_MAP §6                                            |
| DC-08 | Environment configuration is fully documented                  | PARTIAL | `.env.example`; variables read outside `getEnv()` are only partly documented (EA-056) |
| DC-09 | Testing, deployment and recovery guides are current            | PARTIAL | Guides exist; not verified by a second operator, some drift (EA-084)                  |
| DC-10 | Architectural decision records are maintained                  | PASS    | `docs/DECISIONS.md`; DECISION_LOG                                                     |
| DC-11 | Documentation matches the code                                 | PARTIAL | EA-084                                                                                |
| DC-12 | Persistent project-management documents exist                  | PASS    | This directory; new and not yet committed                                             |

## 4. Global release blockers

The ten blockers below are the directive's own list. They replace the 28-line checklist in [00-discovery/RISK_REGISTER.md](00-discovery/RISK_REGISTER.md) §1, which was written without the literal list and remains as supporting evidence.

| #   | Blocker                                       | State            | Evidence                                                                                                                                                                                                                                                              |
| --- | --------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Confirmed unresolved critical security issues | **OPEN**         | EA-102: customer data and live payment keys backed up on the production host beside the decryption key. The audit rates it P1 and the debt register P0 (TD-14); it is treated as critical here until the owner confirms removal. Disk state itself was not inspected. |
| 2   | Confirmed unresolved high security issues     | **OPEN**         | EA-007, 008, 009, 010 and 011 are fixed or partly fixed on the branch only, so all remain in the running release; EA-102 is open.                                                                                                                                     |
| 3   | Customer data integrity failures              | **OPEN**         | EA-001 (wallet debited while the order stays unpaid) is fixed on the branch, not deployed; EA-015 (paid top-up may never be credited) is partial; EA-064 (failed workout save deleted silently) is open.                                                              |
| 4   | Incorrect payment confirmation                | **OPEN**         | EA-002, EA-003, EA-012: instalment orders can be activated without proof of captured funds; branch fix partial, not deployed. Real exposure depends on whether provider keys are set on the server (not known).                                                       |
| 5   | Duplicate financial processing                | **OPEN**         | EA-095: wallet payment cannot see an open Tabby/Tamara session. EA-013 is partly fixed on the branch only.                                                                                                                                                            |
| 6   | Incorrect membership activation               | **OPEN**         | EA-046: a renewal stored as `scheduled` is never activated. EA-027: renewal loses remaining days. EA-006: harm stopped locally, not deployed.                                                                                                                         |
| 7   | Unauthorized cross-brand data access          | **NOT VERIFIED** | No confirmed unauthorized access. No isolation test exists and the brand is not a data key (EA-051; ENG-012).                                                                                                                                                         |
| 8   | Broken critical checkout journeys             | **OPEN**         | EA-021: after payment on the Yalla Start host the status page loses the order if that host differs from `SITE_URL` (logic proven from code; live value unknown). EA-063: inactive order still shows pay buttons.                                                      |
| 9   | Failed required builds                        | **NOT VERIFIED** | `pnpm build` is recorded as passing locally on `72ac3aa` and on the plan-grid batch. CI never reached the build step on `6c75049`, because the same job fails earlier at unit tests.                                                                                  |
| 10  | Failed critical regression tests              | **OPEN**         | 9 unit failures on `6c75049` (fixed on `72ac3aa`, not merged). E2E failures on `72ac3aa` include admin sales and manual settlement (TEST_RESULTS §4; ENG-005).                                                                                                        |

**Verdict: NOT PRODUCTION-READY.** Any open blocker means the system is not production-ready regardless of its score. The system is nevertheless live, so these are risks being carried today.

## 5. Evaluation by project

The directive asks for separate evaluations. Criteria have not been assessed separately per project, so **no per-project score is given** (ENG-039).

| Project               | Score                              | What the evidence shows                                                                                                                                   |
| --------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MastersWay            | NOT VERIFIED                       | Commerce, checkout and admin rules are the best tested area. Open: renewal activation (EA-046), refunds (EA-045), an unsupported freeze promise (ENG-004) |
| Yalla Start           | NOT VERIFIED                       | Weakest on every measured axis: coverage, bundle, CSS, accessibility, e2e (CURRENT_STATE_AUDIT §14). Safety gates open (EA-004, EA-005)                   |
| MastersWay Store      | NOT APPLICABLE as a separate store | One shared commerce engine; `/store` is a partner-perks page shared by both brands (SYSTEM_INVENTORY §8)                                                  |
| Yalla Start Store     | NOT APPLICABLE as a separate store | A checkout front-end on the same engine                                                                                                                   |
| Shared infrastructure | NOT VERIFIED                       | Single host, no working automated rollback, unverified provider behaviour                                                                                 |
| Entire ecosystem      | 43.69                              | This scorecard. The CRM is a separate repository and was not assessed                                                                                     |

## 6. Update rule

Change a status only with new evidence, in the same change that updates TASK_BACKLOG. Recompute the totals; do not adjust them by hand. Record each re-assessment below.

| Date       | Commit    | Score | Coverage | Note             |
| ---------- | --------- | ----- | -------- | ---------------- |
| 2026-12-23 | `6c75049` | 43.69 | 90%      | First assessment |
