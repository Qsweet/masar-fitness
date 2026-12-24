# Project Status

Updated 2026-12-24 at `cf51d4e`. This page describes the engineering programme. The root `PROJECT_STATUS.md` is a historical snapshot. The owner's page in Arabic is [EXECUTIVE_STATUS_AR.md](EXECUTIVE_STATUS_AR.md).

## Now

| Item            | State                                                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production      | `95ac2d7` at 14:00 UTC by the health endpoint; `f5e9f30` from 07:51 until then                                                                                  |
| Audit branch    | `claude/engineering-audit-v1` at `cf51d4e`, PUSHED TO GITHUB. DEPLOYED TO PRODUCTION up to `f5e9f30`. `cf51d4e` is not deployed, and does not contain `95ac2d7` |
| Pull request 1  | Into `staging/isolated-databases`, open. That branch does not contain the running release (EA-105)                                                              |
| Score           | 52.86 / 100, was 45.14; coverage 93% ([scorecard](QUALITY_SCORECARD.md))                                                                                        |
| Release verdict | **Not production-ready**: of 10 blockers, 5 OPEN, 3 NOT VERIFIED, 2 CLOSED                                                                                      |
| CI on `cf51d4e` | Green in both jobs: 5,102 unit, 1,023 integration (1 skipped), 810 browser (45 skipped), 0 failed                                                               |
| Migrations      | 53 applied on production, 0 pending                                                                                                                             |
| Backup          | On the server: restore drill passed (60 tables, 589 rows), daily and weekly timers. **Off the server: none**                                                    |
| Production data | 35 orders, all preview or demo. No real paying customer yet                                                                                                     |
| Owner register  | 80 open items ([OWNER_DECISIONS.md](OWNER_DECISIONS.md))                                                                                                        |

## Releases of 2026-12-24 (UTC)

All are DEPLOYED TO PRODUCTION. None was verified on staging. There is no staging host.

| Time         | Commit    | Content                                      | Pushed by                                       |
| ------------ | --------- | -------------------------------------------- | ----------------------------------------------- |
| 04:11        | `79f2c9e` | Source brought level with the running image  | This programme                                  |
| 04:34        | `2e3e621` | Deployment scripts                           | This programme                                  |
| 04:49        | `2322eea` | Local backup volume                          | This programme                                  |
| 05:00        | `a1b3a54` | Articles as hidden drafts                    | Another session                                 |
| 05:32        | `b40e41e` | The audit branch, 12 migrations              | This programme                                  |
| 05:37        | `cf9519e` | Article launch without review (Decision 153) | Another session                                 |
| before 07:16 | `fc1b059` | Search metadata                              | Another session                                 |
| 07:16        | `017116e` | Nutrition targets (Decision 145)             | This programme                                  |
| 07:51        | `f5e9f30` | Home page restoration (Decision 154)         | This programme                                  |
| about 14:00  | `95ac2d7` | Store without sample offers (Decision 155)   | Another session, while its CI was still running |

`b40e41e`, `cf9519e`, `fc1b059` and `017116e` went live without a green browser job. Of the releases from `b40e41e` on, `f5e9f30` was the first with both jobs green.

## Not verified on production

- A real payment through Moyasar, and a refund.
- Delivery of the sign-in e-mail. All Yalla Start sessions were ended by the release.
- Any signed-in screen of the Yalla Start portal, and the admin pages after sign-in.
- A real phone and Safari.
- Automatic rollback. It has only been simulated.
- Whether the payment, receipt and expiry timers are installed.

## Next actions

1. Owner: test the sign-in e-mail, protect `preview-v2`, and choose an off-server backup (first items in [OWNER_DECISIONS.md](OWNER_DECISIONS.md)).
2. Merge `95ac2d7` into the audit branch, then release `cf51d4e` and the header font fix once CI is green and the owner has approved it.
3. Finish the portal browser tests (ENG-088) and the two flaky tests (ENG-044, ENG-089).
4. Correct the backup wording in the admin area (ENG-080).
5. First real payment and refund (ENG-083), then remove the 35 test orders (ENG-085).

## Blockers to progress

- No sandbox keys, so real provider behaviour cannot be verified.
- No staging host; the lab shares the production host.
- No messaging gateway, so no club one-time code and no receipt.
- Server settings can be checked or changed only by the owner.
- Several sessions push to the production branch without coordination.

## History: the first nine batches (state of 2026-12-23)

**Update 2026-12-24:** all nine are DEPLOYED TO PRODUCTION in `b40e41e`. None was verified on staging. "Still unverified" describes 2026-12-23. "Review" is the independent review result stated in the commit message.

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
