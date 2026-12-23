# Task Backlog

The single authoritative backlog: 106 audit findings (EA-001..EA-106) and 48 new items (ENG-001..ENG-041, ENG-071..ENG-077). Updated 2026-12-23.

## 1. How to read it

- **Priority:** P0 critical business, safety or data risk; P1 high; P2 maintainability and performance; P3 refinement. EA priorities are the audit's.
- **Phase:** 0–13, defined in [MASTER_ROADMAP.md](MASTER_ROADMAP.md).
- **Project:** M MastersWay, Y Yalla Start, M/Y both, S shared infrastructure.
- **Status:** BACKLOG (not started), READY (can start now), IN PROGRESS (partly fixed or being worked), IN REVIEW (written, verification incomplete), BLOCKED (waits for the owner or another task), DONE (fixed and verified on the audit branch).
- The directive's IMPLEMENTED and VERIFIED map to IN REVIEW and to DONE with Deployed = no.
- **Owner:** Y means an owner decision or owner-only action is needed to close the task, even if work can start.
- **Deployed:** no for every task. Production runs `79f2c9e`, which carries none of these fixes.
- **Where the other fields are:** description, business and technical impact, dependencies, required test and evidence for each EA task are in [ENGINEERING_AUDIT.md](../audit/ENGINEERING_AUDIT.md) under its id. ENG acceptance criteria are in section 4. Partial work is in section 3.
- `apps/web/src/features/online` belongs to Codex by project rule; coordinate before starting tasks there.

| Priority  | BACKLOG | READY  | IN PROGRESS | IN REVIEW | BLOCKED | DONE  | Total   |
| --------- | ------- | ------ | ----------- | --------- | ------- | ----- | ------- |
| P0        | 0       | 0      | 5           | 2         | 1       | 1     | 9       |
| P1        | 6       | 13     | 15          | 6         | 11      | 4     | 55      |
| P2        | 30      | 15     | 4           | 4         | 12      | 1     | 66      |
| P3        | 11      | 3      | 3           | 1         | 5       | 0     | 23      |
| **Total** | **47**  | **31** | **27**      | **13**    | **29**  | **6** | **153** |

## 2. Tasks

| Task ID | Title                                                            | Priority | Phase | Project | Area           | Status      | Owner | Deployed |
| ------- | ---------------------------------------------------------------- | -------- | ----- | ------- | -------------- | ----------- | ----- | -------- |
| EA-004  | Pregnancy and breastfeeding not screened                         | P0       | 1     | Y       | Product safety | IN PROGRESS | Y     | no       |
| EA-005  | Training safety gate can be bypassed                             | P0       | 1     | Y       | Product safety | IN REVIEW   | Y     | no       |
| EA-006  | Yalla Start freeze does not freeze                               | P0       | 1     | Y       | Membership     | IN PROGRESS | N     | no       |
| ENG-002 | Build the correct Yalla Start freeze                             | P0       | 1     | Y       | Membership     | IN PROGRESS | N     | no       |
| ENG-003 | List past freezers for the owner, read-only                      | P0       | 1     | Y       | Membership     | IN PROGRESS | Y     | no       |
| EA-001  | Wallet debit kept when settlement fails                          | P0       | 6     | M/Y     | Payments       | DONE        | N     | no       |
| EA-002  | Tamara: activation without capture                               | P0       | 6     | M/Y     | Payments       | IN PROGRESS | Y     | no       |
| EA-003  | Tabby/Tamara outside the payment engine                          | P0       | 6     | M/Y     | Payments       | IN REVIEW   | Y     | no       |
| ENG-007 | Verify payment providers in sandbox                              | P0       | 6     | M/Y     | Payments       | BLOCKED     | Y     | no       |
| EA-022  | Nutrition targets use default weight, age, goal                  | P1       | 1     | Y       | Product safety | BLOCKED     | Y     | no       |
| EA-023  | Invented meal calories and protein                               | P1       | 1     | Y       | Product safety | READY       | N     | no       |
| EA-024  | Assistant ignores allergy and pregnancy                          | P1       | 1     | Y       | Product safety | IN REVIEW   | Y     | no       |
| EA-027  | Renewal loses history and remaining days                         | P1       | 1     | Y       | Membership     | BLOCKED     | Y     | no       |
| EA-029  | Unproven marketing claims and synthetic content                  | P1       | 1     | Y       | Marketing      | BLOCKED     | Y     | no       |
| EA-030  | Formulas without bounds; camera pulse advice                     | P1       | 1     | Y       | Product safety | BLOCKED     | Y     | no       |
| EA-098  | Live payments enabled with no recorded decision                  | P1       | 1     | S       | Governance     | BLOCKED     | Y     | no       |
| EA-100  | Production image not from a tracked branch                       | P1       | 1     | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-101  | No working automated rollback on the server                      | P1       | 1     | S       | Delivery       | IN PROGRESS | Y     | no       |
| EA-102  | Backup with live keys beside its key                             | P1       | 1     | S       | Security       | BLOCKED     | Y     | no       |
| EA-104  | Four pending migrations unproven on real data                    | P1       | 1     | S       | Database       | BLOCKED     | Y     | no       |
| EA-105  | Release `79f2c9e` outside staging lineage                        | P1       | 1     | S       | Delivery       | IN PROGRESS | Y     | no       |
| ENG-004 | Club freeze promise has no system support                        | P1       | 1     | M       | Membership     | BLOCKED     | Y     | no       |
| ENG-011 | Referral card promises a reward that no code grants              | P1       | 1     | M/Y     | Product        | DONE        | Y     | no       |
| EA-031  | Quality gate red on the baseline                                 | P1       | 2     | S       | Quality        | IN REVIEW   | N     | no       |
| EA-036  | Money and sensitive paths without tests                          | P1       | 2     | M/Y     | Testing        | IN PROGRESS | N     | no       |
| ENG-001 | Integrate, commit and verify the `72ac3aa` + grid + freeze batch | P1       | 2     | S       | Quality        | IN PROGRESS | N     | no       |
| ENG-005 | Triage the pre-existing e2e failures                             | P1       | 2     | S       | Testing        | READY       | N     | no       |
| ENG-015 | Coverage tooling and combined baseline                           | P1       | 2     | S       | Testing        | READY       | N     | no       |
| EA-021  | Post-payment sign-in breaks across hosts                         | P1       | 3     | Y       | Architecture   | IN REVIEW   | Y     | no       |
| ENG-012 | Explicit brand key and cross-brand isolation tests               | P1       | 3     | M/Y     | Architecture   | BACKLOG     | N     | no       |
| EA-025  | No workout personalisation; programme ends once                  | P1       | 4     | Y       | Product        | BACKLOG     | N     | no       |
| EA-026  | No water/protein logging; readiness unwired                      | P1       | 4     | Y       | Product        | BACKLOG     | N     | no       |
| EA-018  | Migrations fail on an empty database                             | P1       | 5     | S       | Database       | DONE        | Y     | no       |
| EA-019  | Migrations run inside container boot                             | P1       | 5     | S       | Database       | IN PROGRESS | N     | no       |
| EA-020  | Yalla Start eligibility and counters                             | P1       | 5     | Y       | Database       | IN REVIEW   | N     | no       |
| EA-012  | Tabby: capture and status verification                           | P1       | 6     | M/Y     | Payments       | IN PROGRESS | Y     | no       |
| EA-013  | Wallet payment ignores live gateway attempt                      | P1       | 6     | M/Y     | Payments       | IN PROGRESS | N     | no       |
| EA-014  | Audit constraints and admin wallet credit                        | P1       | 6     | M/Y     | Payments       | IN PROGRESS | N     | no       |
| EA-015  | Paid wallet top-up may never be credited                         | P1       | 6     | M/Y     | Payments       | IN PROGRESS | N     | no       |
| EA-016  | Checkout UI promises what does not happen                        | P1       | 6     | M/Y     | Checkout       | READY       | Y     | no       |
| EA-017  | Financial background jobs have no installer                      | P1       | 6     | S       | Payments       | IN PROGRESS | Y     | no       |
| EA-095  | Wallet cannot see Tabby/Tamara sessions                          | P1       | 6     | M/Y     | Payments       | IN REVIEW   | N     | no       |
| ENG-038 | Independent re-review of deploy script and BNPL fixes            | P1       | 6     | S       | Quality        | READY       | N     | no       |
| ENG-041 | Price change deadlocks with order creation (40P01)               | P1       | 6     | M       | Database       | IN REVIEW   | N     | no       |
| EA-007  | Preview shortcuts fail open                                      | P1       | 7     | S       | Security       | IN PROGRESS | Y     | no       |
| EA-008  | OTP attempt limits                                               | P1       | 7     | S       | Security       | IN PROGRESS | N     | no       |
| EA-009  | Partner portal PIN and session                                   | P1       | 7     | S       | Security       | IN PROGRESS | N     | no       |
| EA-010  | Outbound links to a domain not owned                             | P1       | 7     | S       | Security       | DONE        | Y     | no       |
| EA-011  | Shared discount codes sent to every visitor                      | P1       | 7     | S       | Security       | DONE        | N     | no       |
| EA-028  | Health data without consent or deletion path                     | P1       | 7     | Y       | Privacy        | IN PROGRESS | Y     | no       |
| ENG-009 | Self-host camera models and WASM                                 | P1       | 7     | Y       | Security       | READY       | N     | no       |
| ENG-019 | ASVS 5.0 L2 checklist, including file uploads                    | P1       | 7     | S       | Security       | READY       | N     | no       |
| EA-037  | Renewal hidden on wide screens                                   | P1       | 8     | Y       | Frontend       | READY       | N     | no       |
| EA-039  | Dark-theme leftovers break contrast                              | P1       | 8     | Y       | Accessibility  | READY       | N     | no       |
| EA-040  | Focus indicator nearly invisible                                 | P1       | 8     | Y       | Accessibility  | READY       | N     | no       |
| ENG-023 | Accessibility and e2e coverage of the member area                | P1       | 8     | Y       | Accessibility  | BACKLOG     | N     | no       |
| EA-038  | 2 MB raw PNGs loaded from CSS                                    | P1       | 9     | Y       | Performance    | READY       | N     | no       |
| EA-032  | Failed deploy not retried or detected                            | P1       | 11    | S       | Delivery       | IN REVIEW   | N     | no       |
| EA-033  | Deploy branch has no blocking CI gate                            | P1       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-034  | Pre-migration backup can be skipped silently                     | P1       | 11    | S       | Delivery       | IN PROGRESS | Y     | no       |
| EA-035  | Demo seed on by default when provisioning                        | P1       | 11    | S       | Delivery       | READY       | N     | no       |
| EA-094  | Messaging gateway values on the server                           | P1       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| ENG-028 | Final regression and FINAL_ENGINEERING_AUDIT.md                  | P1       | 13    | S       | Quality        | BACKLOG     | N     | no       |
| EA-046  | Scheduled membership never activated                             | P2       | 1     | M       | Membership     | BLOCKED     | Y     | no       |
| EA-050  | Sample partner data shown in production                          | P2       | 1     | S       | Product        | READY       | N     | no       |
| EA-059  | Minors: only an "18+" checkbox                                   | P2       | 1     | Y       | Product safety | BLOCKED     | Y     | no       |
| EA-060  | Allergy or injury blocks plan, no specialist path                | P2       | 1     | Y       | Product safety | BLOCKED     | Y     | no       |
| EA-061  | Food exclusion by literal name                                   | P2       | 1     | Y       | Product safety | READY       | N     | no       |
| EA-064  | Failed workout-set save deleted silently                         | P2       | 1     | Y       | Product        | READY       | N     | no       |
| EA-068  | CI coverage gaps                                                 | P2       | 2     | S       | Delivery       | READY       | N     | no       |
| ENG-016 | Gates for duplication, dead code and CSS                         | P2       | 2     | S       | Quality        | BACKLOG     | N     | no       |
| ENG-036 | CI does not run on pushes to `codex/**`                          | P2       | 2     | S       | Delivery       | READY       | N     | no       |
| ENG-039 | Score each project separately                                    | P2       | 2     | M/Y     | Quality        | BACKLOG     | N     | no       |
| EA-051  | Yalla Start host serves every club page                          | P2       | 3     | M/Y     | Architecture   | IN REVIEW   | N     | no       |
| EA-053  | One catch-all route for 13 screens                               | P2       | 3     | Y       | Architecture   | BACKLOG     | N     | no       |
| EA-054  | Public page reads the drafts table                               | P2       | 3     | Y       | Architecture   | BACKLOG     | N     | no       |
| ENG-013 | Enforce import boundaries inside the web app                     | P2       | 3     | S       | Architecture   | BACKLOG     | N     | no       |
| ENG-014 | Move app-layer Prisma calls behind the data layer                | P2       | 3     | S       | Architecture   | BACKLOG     | N     | no       |
| ENG-030 | Rule for shared wallet and customer across brands                | P2       | 3     | M/Y     | Governance     | BLOCKED     | Y     | no       |
| EA-055  | Hard-coded text; actions without schemas                         | P2       | 4     | M/Y     | Architecture   | BACKLOG     | N     | no       |
| EA-056  | Environment read outside `getEnv()`                              | P2       | 4     | S       | Architecture   | IN PROGRESS | N     | no       |
| EA-057  | Duplicated constants and logic                                   | P2       | 4     | S       | Code           | BACKLOG     | N     | no       |
| EA-062  | Reminder time saved, nothing sent                                | P2       | 4     | Y       | Product        | BACKLOG     | N     | no       |
| ENG-034 | Money and commercial literals in UI components                   | P2       | 4     | M/Y     | Code           | BACKLOG     | N     | no       |
| EA-048  | Partner redemption cap; QR voucher lost                          | P2       | 5     | S       | Database       | IN REVIEW   | N     | no       |
| EA-049  | Editing access days hits immutability trigger                    | P2       | 5     | Y       | Database       | IN REVIEW   | N     | no       |
| ENG-026 | Trace overlapping queries on one connection                      | P2       | 5     | S       | Database       | BACKLOG     | N     | no       |
| EA-045  | No refund or entitlement withdrawal                              | P2       | 6     | M/Y     | Payments       | BLOCKED     | Y     | no       |
| EA-047  | Digital delivery worker: starvation, stuck rows                  | P2       | 6     | Y       | Payments       | READY       | N     | no       |
| EA-063  | Inactive order shows pay buttons                                 | P2       | 6     | Y       | Checkout       | READY       | N     | no       |
| EA-106  | Duplicate receipt under concurrency                              | P2       | 6     | S       | Payments       | IN PROGRESS | N     | no       |
| ENG-040 | Lost receipts need staff visibility or a resend job              | P2       | 6     | M/Y     | Payments       | READY       | N     | no       |
| ENG-076 | Yalla Start abandoned-order reminder points to the club          | P2       | 6     | M/Y     | Payments       | READY       | N     | no       |
| ENG-008 | Receipt is club-branded for Yalla Start orders                   | P2       | 6     | Y       | Payments       | DONE        | N     | no       |
| ENG-037 | Two delivery connectors are dead configuration                   | P2       | 6     | Y       | Payments       | BLOCKED     | Y     | no       |
| EA-041  | Order token is a lasting health-account credential               | P2       | 7     | Y       | Privacy        | READY       | N     | no       |
| EA-042  | Sales role reads health data, no read audit                      | P2       | 7     | Y       | Privacy        | IN PROGRESS | Y     | no       |
| EA-043  | Account existence revealed by OTP request                        | P2       | 7     | M       | Security       | READY       | N     | no       |
| EA-044  | Client address and body size in webhooks                         | P2       | 7     | S       | Security       | READY       | N     | no       |
| EA-052  | CSP and Permissions-Policy tied to first load                    | P2       | 7     | S       | Security       | BACKLOG     | N     | no       |
| EA-096  | Checkout preview flag lacks database proof                       | P2       | 7     | S       | Security       | READY       | N     | no       |
| EA-097  | Anyone can lock a partner out by PIN limit                       | P2       | 7     | S       | Security       | READY       | N     | no       |
| ENG-010 | Shared store for rate limits                                     | P2       | 7     | S       | Security       | BACKLOG     | N     | no       |
| ENG-020 | Yalla Start sign-in e-mail fails silently                        | P2       | 7     | Y       | Security       | BACKLOG     | N     | no       |
| ENG-021 | Retention rules for OTP, sessions, proofs, logs                  | P2       | 7     | S       | Privacy        | BLOCKED     | Y     | no       |
| ENG-032 | Full-history secret scan                                         | P2       | 7     | S       | Security       | READY       | N     | no       |
| EA-071  | No visible h1 on "Today"                                         | P2       | 8     | Y       | Accessibility  | BACKLOG     | N     | no       |
| EA-072  | Countdown reversed in RTL                                        | P2       | 8     | Y       | Frontend       | BACKLOG     | N     | no       |
| EA-073  | Offer popup without focus management                             | P2       | 8     | Y       | Accessibility  | BACKLOG     | N     | no       |
| EA-074  | Unnamed fields; silent save failure                              | P2       | 8     | Y       | Accessibility  | BACKLOG     | N     | no       |
| EA-075  | Very small text on mobile                                        | P2       | 8     | Y       | Accessibility  | IN PROGRESS | N     | no       |
| EA-058  | Whole public site `force-dynamic`, no cache                      | P2       | 9     | M/Y     | Performance    | BACKLOG     | N     | no       |
| ENG-006 | Bring JS and CSS under budget                                    | P2       | 9     | M/Y     | Performance    | BACKLOG     | N     | no       |
| ENG-017 | Lighthouse baseline                                              | P2       | 9     | M/Y     | Performance    | READY       | N     | no       |
| ENG-018 | Field Core Web Vitals collection                                 | P2       | 9     | M/Y     | Performance    | BACKLOG     | N     | no       |
| ENG-033 | Load test on an isolated environment                             | P2       | 9     | S       | Performance    | BACKLOG     | N     | no       |
| EA-076  | Programme pages canonical to the store page                      | P2       | 10    | Y       | SEO            | BACKLOG     | N     | no       |
| EA-077  | Yalla Start host in no sitemap                                   | P2       | 10    | Y       | SEO            | IN REVIEW   | N     | no       |
| EA-078  | Yalla Start structured data wrong                                | P2       | 10    | Y       | SEO            | BACKLOG     | N     | no       |
| ENG-029 | SEO, URL and tracking baseline inventory                         | P2       | 10    | M/Y     | SEO            | BACKLOG     | N     | no       |
| EA-065  | Host image cleanup fix absent from deploy branch                 | P2       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-066  | Lab shares production host and edits its proxy                   | P2       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-067  | Lab does not test migrations                                     | P2       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-069  | Monitoring and health depth                                      | P2       | 11    | S       | Observability  | BACKLOG     | N     | no       |
| EA-070  | Rollback manual and undocumented                                 | P2       | 11    | S       | Delivery       | IN REVIEW   | N     | no       |
| EA-103  | Single-use promote script skips migrations                       | P2       | 11    | S       | Delivery       | BLOCKED     | Y     | no       |
| ENG-022 | Service objectives, RTO and RPO                                  | P2       | 11    | S       | Observability  | BACKLOG     | Y     | no       |
| ENG-024 | README, onboarding guide and API reference                       | P2       | 12    | S       | Documentation  | BACKLOG     | N     | no       |
| EA-083  | Code hygiene items                                               | P3       | 4     | S       | Code           | BACKLOG     | N     | no       |
| EA-086  | Unused testimonials file                                         | P3       | 4     | Y       | Product        | READY       | N     | no       |
| ENG-035 | Triage unused files and exports                                  | P3       | 4     | S       | Code           | READY       | N     | no       |
| EA-081  | Pool and timeouts unset                                          | P3       | 5     | S       | Database       | IN PROGRESS | N     | no       |
| EA-082  | Constraint and cleanup gaps                                      | P3       | 5     | S       | Database       | IN PROGRESS | N     | no       |
| EA-085  | Dates not in Riyadh time                                         | P3       | 5     | Y       | Product        | BACKLOG     | N     | no       |
| ENG-027 | Measure query plans and unindexed foreign keys                   | P3       | 5     | S       | Database       | IN REVIEW   | N     | no       |
| EA-080  | Coupon without price preview                                     | P3       | 6     | Y       | Checkout       | BACKLOG     | N     | no       |
| EA-099  | Abandoned-order script not wired                                 | P3       | 6     | S       | Delivery       | BLOCKED     | Y     | no       |
| EA-079  | Assorted hardening notes                                         | P3       | 7     | S       | Security       | BACKLOG     | N     | no       |
| EA-092  | Women's theme missing on "Today"                                 | P3       | 8     | Y       | Frontend       | BLOCKED     | Y     | no       |
| EA-093  | RTL details                                                      | P3       | 8     | Y       | Frontend       | BACKLOG     | N     | no       |
| ENG-031 | Items missing from the new plan grid                             | P3       | 8     | M       | Frontend       | BLOCKED     | Y     | no       |
| EA-091  | Workout bundle imports camera analyser statically                | P3       | 9     | Y       | Performance    | BACKLOG     | N     | no       |
| EA-088  | Unproven claims in `llms.txt`                                    | P3       | 10    | M/Y     | SEO            | BLOCKED     | Y     | no       |
| EA-089  | No English version of Yalla Start                                | P3       | 10    | Y       | SEO            | BLOCKED     | Y     | no       |
| EA-090  | Title, keywords and hero preload details                         | P3       | 10    | Y       | SEO            | BACKLOG     | N     | no       |
| ENG-025 | Dependency-update automation                                     | P3       | 11    | S       | Delivery       | BACKLOG     | N     | no       |
| EA-084  | Documentation drift                                              | P3       | 12    | S       | Documentation  | IN PROGRESS | N     | no       |
| EA-087  | Data key missing from secrets-to-keep list                       | P3       | 12    | S       | Documentation  | READY       | N     | no       |
| ENG-077 | Wallet and partner rules held only in application code           | P2       | 5     | S       | Database       | IN REVIEW   | Y     | no       |
| ENG-071 | Accepted terms text can change under the same version            | P1       | 5     | Y       | Database       | BACKLOG     | Y     | no       |
| ENG-072 | Admin cannot set a partner offer cap                             | P3       | 5     | S       | Admin          | BACKLOG     | N     | no       |
| ENG-073 | Ten data rules not enforced by the database                      | P2       | 5     | S       | Database       | BLOCKED     | Y     | no       |
| ENG-074 | Abandoned-order recovery batch has no order                      | P3       | 6     | S       | Delivery       | BACKLOG     | N     | no       |
| ENG-075 | Ledger and order tables accept TRUNCATE                          | P3       | 5     | S       | Database       | BACKLOG     | N     | no       |

## 3. What remains on partly completed or externally blocked tasks

| Task   | Status      | Remaining                                                                                                                                                                                                                    |
| ------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EA-002 | IN PROGRESS | Lower priority since Decision 141: activation at `authorised` accepted; rely on account auto-capture, verify in Sandbox and on the first live orders that orders reach `fully_captured`; signature algorithm check           |
| EA-003 | IN REVIEW   | Built through the engine and tested locally; independent review, sandbox proof, timers (EA-017)                                                                                                                              |
| EA-004 | IN PROGRESS | Built, tested and independently reviewed (Decision 142); wording approved by the owner on 2026-12-23. Open: member notice before deployment, the open decisions listed there, marketing copy still promises adapted sessions |
| EA-005 | IN REVIEW   | Built, tested locally and independently reviewed (Decision 142); not deployed. Documented specialist clearance is EA-060                                                                                                     |
| EA-024 | IN REVIEW   | Built, tested locally and independently reviewed (Decision 142); not deployed                                                                                                                                                |
| EA-028 | IN PROGRESS | Local report cleared on sign-out and deletion. Consent before saving scans, privacy text and retention need the owner and counsel                                                                                            |
| EA-042 | IN PROGRESS | Pregnancy stage hidden from read-only staff. Separate health permission and read audit need the owner                                                                                                                        |
| EA-006 | IN PROGRESS | Correct freeze built and tested locally (ENG-002). Open until independent review and deployment; past freezers are ENG-003                                                                                                   |
| EA-007 | IN PROGRESS | Database proof for the second flag (EA-096); server values check by owner                                                                                                                                                    |
| EA-008 | IN PROGRESS | Per-address limit, daily cap, counter across re-issued codes                                                                                                                                                                 |
| EA-009 | IN PROGRESS | Salted PIN hash, minimum length, sign-in audit, shared limiter                                                                                                                                                               |
| EA-012 | IN PROGRESS | Webhook registration with the header by the owner; sandbox proof                                                                                                                                                             |
| EA-013 | IN PROGRESS | Instalment sessions now seen (EA-095); closes with its review                                                                                                                                                                |
| EA-014 | IN PROGRESS | Cumulative cap per staff member                                                                                                                                                                                              |
| EA-015 | IN PROGRESS | Periodic reconciliation and closing of stale top-ups                                                                                                                                                                         |
| EA-017 | IN PROGRESS | PARTIAL: installer and units implemented, simulated tests only; not installed on the server; delivery contract open                                                                                                          |
| EA-019 | IN PROGRESS | Separate, gated migration step                                                                                                                                                                                               |
| EA-020 | IN REVIEW   | Fixed and tested locally; independent review                                                                                                                                                                                 |
| EA-021 | IN REVIEW   | Decision 144, local tests; real two-host deployment and two-host E2E pending                                                                                                                                                 |
| EA-051 | IN REVIEW   | Decision 144, local tests; owner checks both hosts after deployment                                                                                                                                                          |
| EA-077 | IN REVIEW   | Per-host robots, sitemap and llms.txt; Search Console ownership is the owner's                                                                                                                                               |
| EA-031 | IN REVIEW   | Fixed and tested locally on `72ac3aa`; merge and CI result pending (ENG-001)                                                                                                                                                 |
| EA-032 | IN REVIEW   | Simulation only; prove on real Docker                                                                                                                                                                                        |
| EA-033 | BLOCKED     | CI triggers added; branch protection is an owner setting                                                                                                                                                                     |
| EA-034 | IN PROGRESS | Fail closed without a configured backup repository                                                                                                                                                                           |
| EA-036 | IN PROGRESS | E2E for online, partner, store, account; sandbox is ENG-007                                                                                                                                                                  |
| EA-048 | IN REVIEW   | Fixed and tested locally; independent review. Reissue of old vouchers is an owner question                                                                                                                                   |
| EA-049 | IN REVIEW   | Fixed and tested locally; independent review                                                                                                                                                                                 |
| EA-056 | IN PROGRESS | Remaining direct reads                                                                                                                                                                                                       |
| EA-065 | BLOCKED     | Depends on EA-105                                                                                                                                                                                                            |
| EA-070 | IN REVIEW   | Simulation only; prove on real Docker                                                                                                                                                                                        |
| EA-075 | IN PROGRESS | Type raised to tokens in `72ac3aa`; re-measure text and touch targets                                                                                                                                                        |
| EA-081 | IN PROGRESS | `DB_POOL_MAX` on the preview                                                                                                                                                                                                 |
| EA-082 | IN PROGRESS | Validate after the detection run; TRUNCATE guard (ENG-075); cleanup of expired rows                                                                                                                                          |
| EA-084 | IN PROGRESS | Architecture, status and README files                                                                                                                                                                                        |
| EA-094 | BLOCKED     | Code ready; owner sets the values                                                                                                                                                                                            |
| EA-101 | IN PROGRESS | Guards in the new script are simulated only; owner path decision                                                                                                                                                             |
| EA-105 | IN PROGRESS | Merged into the audit branch at `6c75049`; staging merge is the owner's                                                                                                                                                      |

DONE tasks with Owner = Y: EA-010 (confirm who owns the domain) and EA-018 (approve Decision 130, the one-time edit of an applied migration).

## 4. Acceptance criteria for new tasks

| Task    | Accepted when                                                                                                                                                                                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ENG-001 | Unit, integration, build and `format:check` pass on the merged branch; CI unit step green                                                                                                                                                                                         |
| ENG-002 | Decision 138 rule; additive migration; trigger accepts only a valid extension; audit row; staff view; concurrency and expiry tests; independent review. Built and tested locally 2026-12-23; independent review pending                                                           |
| ENG-003 | Owner-run, writes nothing. The freeze data is inside an application-encrypted profile, so plain SQL cannot read it: a script using the server key is needed. Compensation is the owner's decision. Command `pnpm online:legacy-freezes` ready; the owner runs it after deployment |
| ENG-004 | Rule for the published freeze days against Decision 33 ("not extended"); then a recorded freeze or corrected text                                                                                                                                                                 |
| ENG-005 | Each failure on `72ac3aa` classified as defect, stale spec or environment; admin sales and settlement first; no skip without a reason                                                                                                                                             |
| ENG-006 | Quality sweep passes without raising budgets                                                                                                                                                                                                                                      |
| ENG-007 | Success, failure, duplicate, late and refund cases recorded per provider with sandbox keys only                                                                                                                                                                                   |
| ENG-008 | Brand and link follow the order; covered by a test                                                                                                                                                                                                                                |
| ENG-009 | Assets served from our origin with version and hash; both CDNs removed from CSP                                                                                                                                                                                                   |
| ENG-010 | Limits survive restart and hold across two processes                                                                                                                                                                                                                              |
| ENG-011 | Done: card removed (nothing read `ref`, nothing granted a reward). A real referral programme is an owner question (audit decision 26)                                                                                                                                             |
| ENG-012 | Brand derivable per order; club resolved from configuration, not first row; negative tests per host and identity                                                                                                                                                                  |
| ENG-013 | No server import from UI folders; file-level cycle check in CI                                                                                                                                                                                                                    |
| ENG-014 | UI layer has no direct database call; done module by module                                                                                                                                                                                                                       |
| ENG-015 | Merged unit + integration report; threshold that only ratchets up                                                                                                                                                                                                                 |
| ENG-016 | Agreed thresholds enforced in CI                                                                                                                                                                                                                                                  |
| ENG-017 | Method in BASELINE_METRICS §10; mobile and desktop medians for the listed pages                                                                                                                                                                                                   |
| ENG-018 | Consent-aware, no paid service, p75 per device class                                                                                                                                                                                                                              |
| ENG-019 | Every applicable control marked with evidence                                                                                                                                                                                                                                     |
| ENG-020 | Failure logged and surfaced; tests exist                                                                                                                                                                                                                                          |
| ENG-021 | Approved periods; scheduled cleanup; extends EA-082                                                                                                                                                                                                                               |
| ENG-022 | Targets proposed from real constraints and approved                                                                                                                                                                                                                               |
| ENG-023 | axe and keyboard checks on every member screen                                                                                                                                                                                                                                    |
| ENG-024 | A second person reaches a green local run using only the docs                                                                                                                                                                                                                     |
| ENG-025 | Scheduled update proposals; overrides retired when upstream allows                                                                                                                                                                                                                |
| ENG-026 | Driver deprecation warning explained and removed before the next major                                                                                                                                                                                                            |
| ENG-027 | Indexes added only where measured                                                                                                                                                                                                                                                 |
| ENG-028 | Directive §22 criteria assessed with evidence                                                                                                                                                                                                                                     |
| ENG-029 | URLs, redirects, canonicals and events recorded before structural change                                                                                                                                                                                                          |
| ENG-030 | Recorded decision; enforced if separation is chosen                                                                                                                                                                                                                               |
| ENG-031 | Owner decides on the open list in Decision 137                                                                                                                                                                                                                                    |
| ENG-032 | Tool-based scan of all history; findings handled without printing values                                                                                                                                                                                                          |
| ENG-033 | Known capacity for browse and checkout; never against production                                                                                                                                                                                                                  |
| ENG-034 | Per-day price and riyal conversion use the domain; literals removed                                                                                                                                                                                                               |
| ENG-035 | Each item confirmed, then removed or justified                                                                                                                                                                                                                                    |
| ENG-036 | Every agent branch gets a CI result                                                                                                                                                                                                                                               |
| ENG-037 | Wire or remove; no row created that nothing consumes                                                                                                                                                                                                                              |
| ENG-038 | Second-round fixes were never re-reviewed (`docs/audit/TEST_REPORT.md`)                                                                                                                                                                                                           |
| ENG-039 | Scorecard criteria assessed per project                                                                                                                                                                                                                                           |
| ENG-040 | A failed receipt is visible to staff or resent; orders settled by reconciliation or manual settlement get one (today they do not, unless the customer reopens the club return page, `00-discovery/BUSINESS_WORKFLOWS.md:674`)                                                     |
| ENG-076 | Reminder for a digital order uses the Yalla Start name and a resume link on its host. Today `packages/db/prisma/recover-abandoned-orders.ts:95` and `apps/web/src/server/admin/actions/abandoned.ts:34` send the club order page under the club name (Decision 144)               |
| ENG-041 | Admin price change and customer order for the same product both commit; fixed locally (`catalog-admin/locks.ts`), test `catalog-admin-order-deadlock.integration.test.ts`; independent review pending                                                                             |
| ENG-071 | Settled before Yalla Start sales open: the text a customer accepted can be read back after an edit                                                                                                                                                                                |
| ENG-072 | A cap set in the panel is stored and enforced                                                                                                                                                                                                                                     |
| ENG-073 | Detection run by the owner; each rule with 0 violations gets its constraint (`DATABASE_REVIEW_2026-12.md`, section 4)                                                                                                                                                             |
| ENG-074 | Oldest eligible orders are picked first, with a test                                                                                                                                                                                                                              |
| ENG-075 | `TRUNCATE` is refused and the test suite resets without it                                                                                                                                                                                                                        |
| ENG-077 | Migration `20261226130000` reviewed and deployed after part A of `docs/audit/sql/integrity-detection.sql` shows 0 violations; constraints validated in a later migration                                                                                                          |

## Security review additions (2026-12-23)

ENG-050 to ENG-070 are defined in [SECURITY_REVIEW_2026-12.md](SECURITY_REVIEW_2026-12.md) with severity, location and next step. They are not yet merged into the tables above. Status changes from that review, on code that is not committed: EA-041, ENG-050 and ENG-069 are IN REVIEW, ENG-068 is IN PROGRESS (support link only; the audited email-correction tool is not built), and EA-044 is IN PROGRESS (body limit done, client address open).

Totals: open 4 High, 9 Medium, 16 Low; fixed 1 High, 3 Medium. The review rates EA-041, EA-042 and EA-028 High. ENG-051 is Medium with high priority. Owner decisions before deployment are in section 3 of the review.
