# Project Status

Updated 2026-12-23 at `dce96ac`. This page describes the engineering programme. The root `PROJECT_STATUS.md` is a historical snapshot.

## Now

| Item            | State                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Production      | `79f2c9e`, promoted by hand as an image. **It contains nothing from this branch**                                                 |
| Audit branch    | `claude/engineering-audit-v1` at `dce96ac`, pushed. Pull request 1 into `staging/isolated-databases` is open and not merged       |
| Score           | 45.14 / 100, was 43.69; coverage 90% ([scorecard](QUALITY_SCORECARD.md))                                                          |
| Release verdict | **Not production-ready**: 8 of 10 blockers open, 1 not verified, 1 closed on the branch                                           |
| CI on `dce96ac` | Red at the last step only. Unit 4,352 passed; integration 833 passed, 1 skipped; build passed; browser 15 failed, 654 did not run |
| Migrations      | 47 on the branch, **7 pending** on production, not rehearsed on a copy of real data                                               |
| Owner register  | 79 open items ([OWNER_DECISIONS.md](OWNER_DECISIONS.md))                                                                          |

## The nine batches

All are PUSHED TO GITHUB. None is deployed to staging or production. "Review" is the independent review result stated in the commit message.

| Commit    | What it changes                                                                         | Decision | Tests                             | Review                            | Still unverified                                                |
| --------- | --------------------------------------------------------------------------------------- | -------- | --------------------------------- | --------------------------------- | --------------------------------------------------------------- |
| `a0d8d7c` | Plan card grid; new requests on the old Yalla Start freeze stopped; programme documents | 137, 138 | TESTED; 52 browser checks locally | Findings fixed, no verdict stated | Four items missing from the grid (ENG-031)                      |
| `98be6e4` | Correct Yalla Start freeze: once, 7 or 14 days, end date extended                       | 138      | TESTED, unit and integration      | PASS                              | Browser suite; compensation for past freezers                   |
| `d3e08ca` | Four-instalment line computed on the server                                             | None     | TESTED; 52 browser checks locally | Not stated                        | None recorded                                                   |
| `1f7609c` | Tabby and Tamara recorded as payment attempts; Tabby Saudi address                      | 139      | TESTED against a simulator        | PASS                              | Sandbox; two required payload objects; browser suite            |
| `c18cff7` | Club e-mail mandatory; Tamara automatic authorisation and capture handled               | 141      | TESTED, unit and integration      | PASS                              | Auto-capture in the real account; browser specs edited, not run |
| `c5b81ff` | Installer and status script for the scheduled jobs                                      | None     | TESTED, 26 simulated checks       | PASS                              | A real server; no timer is installed anywhere                   |
| `efe94a8` | Receipt in the right brand and locked against concurrency; referral card removed        | None     | TESTED, unit and integration      | PASS                              | Duplicate receipt after a gateway timeout                       |
| `8d2e75c` | Price change no longer deadlocks with a new order                                       | None     | TESTED, integration               | PASS                              | None recorded                                                   |
| `dce96ac` | Health gate: training locked until safety answers are complete                          | 142      | TESTED, unit                      | PASS                              | Visual and browser check; owner wording; specialist review      |

Two CI-only commits, `3e9a796` and `0d04619`, let the job reach the build and browser steps for the first time.

Earlier fixes on the same branch: EA-001, EA-010, EA-011, EA-018, and the unit failures present at the audit baseline.

## What deployment will do to live customers

- **Every current Yalla Start member is locked out of training** until they answer the sex question. Females also answer the pregnancy question. Subscription days keep running (Decision 142).
- Partner sessions end once.
- The checkout asks for an e-mail address; the privacy text does not mention it yet (Decision 141).
- The old freeze card, which costs members paid days, remains live until then.

## Next actions

1. Owner answers the first five items in [OWNER_DECISIONS.md](OWNER_DECISIONS.md).
2. Get the browser suite to run to the end: resolve the page budgets and the `/online` link check, then triage the older failures (ENG-005).
3. Merge pull request 1, then reconcile the deploy branch with the running release (EA-105).
4. Rehearse the seven migrations and a forced rollback on a restored copy (EA-104, EA-101).
5. Obtain sandbox keys and send the first Tabby and Tamara requests (ENG-007).

## Blockers to progress

- No sandbox keys, so real provider behaviour cannot be verified.
- No staging that runs the production deploy path; the lab shares the production host.
- Production and server settings can be checked or changed only by the owner.
- The health gate ships inside the same branch, so its owner decisions hold back the whole release.
