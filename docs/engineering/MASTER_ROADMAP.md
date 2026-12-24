# Master Roadmap

Updated 2026-12-24. Task ids and their status are in [TASK_BACKLOG.md](TASK_BACKLOG.md). No dates are given because none have been agreed.

## 1. Execution order

The directive allows reordering when verified business risk requires it. Phase numbers stay as defined; the order below is the one being followed.

| Order | Phase                                                 | Why here                                                                                                          |
| ----- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1     | 1 — Business continuity and critical risks            | Members can lose paid days, renewals may never activate, and safety gates can be bypassed (EA-004, 005, 006, 046) |
| 2     | 2 — first slice only: a green gate (ENG-001, ENG-005) | CI stops at unit tests, so nothing after them is checked before a merge                                           |
| 3     | 6 — Payment reliability                               | Double collection and paid-but-not-activated paths remain open (EA-095, 003, 017)                                 |
| 4     | 7 — Security and privacy                              | Health data and authentication findings (EA-028, 041, 042, 009)                                                   |
| 5     | 11 — delivery slice (EA-032, 033, 034, 070, 094)      | A safe deploy and rollback path must exist before any of this work can reach customers                            |
| 6     | 5 — Database                                          | Migration step outside container boot, before the next schema changes go live                                     |
| 7     | 2 — remainder, then 3 and 4                           | Characterization tests come before structural refactoring                                                         |
| 8     | 8, 9, 10                                              | Accessibility, performance and SEO. Renewal hidden on wide screens (EA-037) can be pulled forward                 |
| 9     | 11 remainder, 12, 13                                  | Observability, documentation, final verification                                                                  |

Production changes wait for the owner at every step. Preparation continues without waiting.

**Progress on 2026-12-24.** No phase from 1 on has met its exit condition.

| Phase              | Status      | What is done, and what holds the exit                                                                                                               |
| ------------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                  | IN PROGRESS | Freeze, safety gate, club renewal and the deploy path are DEPLOYED TO PRODUCTION. Yalla Start renewal (EA-027) and the old backup (EA-102) are open |
| 2                  | IN PROGRESS | CI is green to the last step. It cannot block a merge (EA-033), and combined coverage is unmeasured                                                 |
| 5                  | IN PROGRESS | Migrations run as a gated step on production. Ten rules are not enforced by the database (ENG-073)                                                  |
| 6                  | IN PROGRESS | Payment engine DEPLOYED TO PRODUCTION; no provider evidence, no refunds, timers not recorded                                                        |
| 7                  | IN PROGRESS | Authentication limits and sessions DEPLOYED TO PRODUCTION; health data findings open                                                                |
| 11                 | IN PROGRESS | Deploy script live; rollback not forced, no alerts, no off-server backup                                                                            |
| 3, 4, 8, 9, 10, 12 | IN PROGRESS | Parts delivered with other batches; see TASK_BACKLOG                                                                                                |
| 13                 | PLANNED     | Starts after the others                                                                                                                             |

In the table above, "CI stops at unit tests" and "before any of this work can reach customers" describe 2026-12-23. New tasks ENG-080 to ENG-090 belong to phases 2, 6, 7, 8, 9, 11 and 13 as listed in the backlog.

## 2. Phases

| Phase                                      | Objective                                                 | Entry                                           | Exit                                                                                                                 |
| ------------------------------------------ | --------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 0 Discovery and baseline                   | Evidence-based picture of the system                      | Directive received                              | Ten discovery documents, scorecard and backlog exist. **Met, except the Lighthouse baseline (ENG-017)**              |
| 1 Business continuity and critical risks   | Stop harm to paid time, safety and live operations        | Phase 0 findings                                | No customer promise without working code; membership rules decided and enforced; one agreed deploy and rollback path |
| 2 Characterization tests and quality gates | Make regressions visible and blocking                     | Batch merged                                    | CI green to the last step; e2e failures triaged; coverage baseline and ratchet in place                              |
| 3 Architecture and boundaries              | Explicit brand and module boundaries                      | Tests cover the code being moved                | Brand derivable in data; isolation tests pass; import rules enforced                                                 |
| 4 Code organization                        | Remove duplication, dead code and leaks of business rules | Phase 3 rules agreed                            | Agreed thresholds gated; no untriaged dead code                                                                      |
| 5 Database and data integrity              | Safe migrations, constraints and time handling            | Restored copy or synthetic equivalent available | Migrations run as a gated step and are rehearsed on production-like data                                             |
| 6 E-commerce and payments                  | One reliable path for every payment method                | Money-path tests green                          | No double collection; jobs installed; refunds supported; sandbox evidence per provider                               |
| 7 Security and privacy                     | Close high findings; ASVS L2 checklist verified           | Owner decisions on health data                  | No open critical or high finding; health data has consent, least privilege, audit and deletion                       |
| 8 Frontend and accessibility               | Usable paid product on every supported width              | Coordination with Codex                         | Known WCAG failures fixed; axe and keyboard checks cover the member area                                             |
| 9 Performance and scalability              | Meet measured budgets                                     | Lighthouse baseline                             | Directive targets met, or the gap explained with measurements                                                        |
| 10 SEO and marketing integrity             | Protect search and conversion data                        | URL and event baseline recorded                 | No SEO regression; brand attribution correct                                                                         |
| 11 Observability and DevOps                | Detect failure and recover from it                        | Owner choice of deploy path                     | Rollback proven on real Docker; alerts on jobs, payments and deploys; objectives approved                            |
| 12 Documentation and onboarding            | A new engineer can work from the docs                     | Structure stable                                | Setup verified by a second person; no known drift                                                                    |
| 13 Final regression                        | Independent confirmation                                  | All earlier exits met                           | Directive acceptance criteria assessed; final audit published                                                        |

## 3. Main tasks per phase

| Phase | Tasks                                                                                                                                                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Discovery set; Lighthouse baseline carried to phase 9 (ENG-017)                                                                                                                                                                    |
| 1     | **P0:** EA-004, EA-005, EA-006, ENG-002, ENG-003; **P1:** EA-022, EA-023, EA-024, EA-027, EA-029, EA-030, EA-098, EA-100, EA-101, EA-102, EA-104, EA-105, ENG-004, ENG-011; **P2:** EA-046, EA-050, EA-059, EA-060, EA-061, EA-064 |
| 2     | **P1:** EA-031, EA-036, ENG-001, ENG-005, ENG-015; **P2:** EA-068, ENG-016, ENG-036, ENG-039                                                                                                                                       |
| 3     | **P1:** EA-021, ENG-012; **P2:** EA-051, EA-053, EA-054, ENG-013, ENG-014, ENG-030                                                                                                                                                 |
| 4     | **P1:** EA-025, EA-026; **P2:** EA-055, EA-056, EA-057, EA-062, ENG-034; **P3:** EA-083, EA-086, ENG-035                                                                                                                           |
| 5     | **P1:** EA-018 (done), EA-019, EA-020; **P2:** EA-048, EA-049, ENG-026; **P3:** EA-081, EA-082, EA-085, ENG-027                                                                                                                    |
| 6     | **P0:** EA-001 (done), EA-002, EA-003, ENG-007; **P1:** EA-012, EA-013, EA-014, EA-015, EA-016, EA-017, EA-095, ENG-038; **P2:** EA-045, EA-047, EA-063, EA-106, ENG-008, ENG-037, ENG-040; **P3:** EA-080, EA-099                 |
| 7     | **P1:** EA-007, EA-008, EA-009, EA-010 (done), EA-011 (done), EA-028, ENG-009, ENG-019; **P2:** EA-041, EA-042, EA-043, EA-044, EA-052, EA-096, EA-097, ENG-010, ENG-020, ENG-021, ENG-032; **P3:** EA-079                         |
| 8     | **P1:** EA-037, EA-039, EA-040, ENG-023; **P2:** EA-071, EA-072, EA-073, EA-074, EA-075; **P3:** EA-092, EA-093, ENG-031                                                                                                           |
| 9     | **P1:** EA-038; **P2:** EA-058, ENG-006, ENG-017, ENG-018, ENG-033; **P3:** EA-091                                                                                                                                                 |
| 10    | **P2:** EA-076, EA-077, EA-078, ENG-029; **P3:** EA-088, EA-089, EA-090                                                                                                                                                            |
| 11    | **P1:** EA-032, EA-033, EA-034, EA-035, EA-094; **P2:** EA-065, EA-066, EA-067, EA-069, EA-070, EA-103, ENG-022; **P3:** ENG-025                                                                                                   |
| 12    | **P2:** ENG-024; **P3:** EA-084, EA-087                                                                                                                                                                                            |
| 13    | **P1:** ENG-028                                                                                                                                                                                                                    |

## 4. Rules for every phase

Each phase follows the directive's cycle: objective, affected files, risks, acceptance criteria, baseline evidence, small reversible changes, tests, review, before-and-after numbers, status update and rollback note. An executive report in Arabic follows each phase.
