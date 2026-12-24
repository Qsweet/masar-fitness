# Release Checklist

For any release to production. Copy it into the release record and tick with evidence. An unchecked required item stops the release. The detailed step order is in [DEPLOYMENT_PLAN.md](../audit/DEPLOYMENT_PLAN.md).

**Production deployment needs the owner's explicit authorization for that release, and the owner performs it.**

## 0. State of the next release

2026-12-24. The first deployment of the branch is done: DEPLOYED TO PRODUCTION up to `f5e9f30`. The next release is `cf51d4e` (light theme, header, announcement bar) plus a pending header font fix. No migration in `cf51d4e`.

| Section             | State today                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Code             | PARTIAL. CI green in both jobs on `cf51d4e`. `cf51d4e` does not contain the running `95ac2d7`, so it must be merged and re-run                    |
| 2. Release blockers | FAIL. 5 open, 3 not verified, 2 closed                                                                                                            |
| 3. Data             | PARTIAL. 53 migrations applied, none pending; restore verified on the server only; no off-host copy                                               |
| 4. Staging          | FAIL. No staging host; no release was verified there                                                                                              |
| 5. Server settings  | PARTIAL. Payment live, preview and demo off, eight required keys set, backup timers installed. Messaging keys absent; payment timers not recorded |
| 6. Release          | Not started for this release                                                                                                                      |

The boxes below stay unticked because they belong to the next release record. Several **this release** items were not met before the first deployment: no staging run, no off-host backup, no recorded notice to members, no specialist review and no updated privacy text. They remain open in OWNER_DECISIONS.

Items marked **this release** applied to the first deployment (`b40e41e`, 2026-12-24). They are kept as a record; skip them for the next release.

## 1. Code

- [ ] Release commit is on the tracked branch and contains the commit now in production
- [ ] CI is green to the last step on that exact commit: audit, lint, format, types, unit, migrations, integration, build, e2e
- [ ] Failing or skipped tests: none, or each explained and accepted in writing
- [ ] Independent review recorded for money, membership, migrations, authentication, permissions, customer data and brand changes
- [ ] No secret in the diff; no link to a domain the owner does not own

## 2. Release blockers

- [ ] All ten global blockers in [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md) §4 are reviewed for this release
- [ ] For each blocker still open, the owner has accepted the risk in writing. The release is then an exception, not "production-ready"

- [ ] Every open item in [OWNER_DECISIONS.md](OWNER_DECISIONS.md) sections 1 and 3 is answered (section 3 because the health gate ships in this branch)

## 3. Data

- [ ] Fresh off-host backup exists and a restore of it was verified
- [ ] Pending migrations listed, additive, and rehearsed on a restored copy or an equivalent dataset, with duration recorded
- [ ] Previous image confirmed to start on the new schema
- [ ] **This release:** all seven rehearsed together: `20261223090000`, `20261224090000`, `20261224100000`, `20261224110000`, `20261224120000`, `20261225090000`, `20261225100000`
- [ ] **This release:** the 5-second lock timeout in `20261223090000` is accepted or raised (EA-104)
- [ ] **This release:** the old image is checked against `20261225100000`; no such test is recorded
- [ ] **This release:** wallet reconciliation query run and results reviewed by the owner (EA-001)

## 4. Staging

- [ ] The production deploy path ran on staging, including a forced failure that rolled back
- [ ] Sandbox payment, duplicate notification, wallet payment, receipt and sign-in verified
- [ ] No real customer data and no live keys on staging
- [ ] **This release:** checked in a browser at 390 and 1440: health gate for a new and an existing member, freeze and resume, checkout with the e-mail field

## 5. Server settings (owner, names only)

- [ ] Required variables are set, including site URL, admin key, data key and messaging values
- [ ] Payment mode and providers match a recorded decision
- [ ] Demo seed flag is off
- [ ] Backup timer is installed and active
- [ ] Financial and tracking timers are installed after the image, dry run first, then confirmed with `status.sh` ([OPERATIONS_JOBS.md](../OPERATIONS_JOBS.md) §4)
- [ ] Digital delivery timer stays off until the receiver contract is agreed (EA-047)
- [ ] `masar-update.timer` follows `preview-v2` and no other session is pushing to it (this replaces "timer stopped", EA-100)

## 6. Release

- [ ] Quiet period chosen; staff and partners told about visible changes
- [ ] **This release:** members told in advance that training stays locked until they answer the safety questions; support ready
- [ ] **This release:** health gate wording approved by the owner after a specialist's review
- [ ] **This release:** privacy text updated for e-mail and instalment data sharing (Decision 141)
- [ ] Rollback target image is tagged and its commit noted
- [ ] Rollback after a first freeze or a live instalment attempt follows the draining steps in [ROLLBACK_PLAN.md](../audit/ROLLBACK_PLAN.md); an image swap alone is not enough
- [ ] Owner authorization recorded with date and commit

## 7. Opening instalments (separate gate, never in the same step as the release)

- [ ] Timers have run successfully and the image is confirmed stable
- [ ] Sandbox accepted a real session from each provider; the missing `shipping_address` (Tabby) and `risk_assessment` (Tamara) are settled ([BNPL_ENGINE_INTEGRATION.md](BNPL_ENGINE_INTEGRATION.md) §6.1)
- [ ] `PAYMENTS_MIN_PAYMENT_MINUTES` set; `TABBY_API_BASE` empty or the Saudi address
- [ ] Tabby webhook registered with its header before the header value is set on the server; `expire` event enabled
- [ ] Tamara: a second webhook **added**; the existing one, which belongs to another system, is not edited or deleted
- [ ] First live Tamara orders confirmed as `fully_captured`, with a named owner for the weekly check

## 8. After release

- [ ] Health endpoint returns the expected version
- [ ] No unfinished migration; no new error events
- [ ] Club pages, Yalla Start, account sign-in, partner sign-in and admin checked by hand
- [ ] **This release:** `pnpm online:legacy-freezes` run and compensation decided (ENG-003)
- [ ] Open payment incidents and pending top-ups reviewed after 24 hours
- [ ] `PROJECT_HANDOFF.md`, [PROJECT_STATUS.md](PROJECT_STATUS.md) and the Deployed column in the backlog updated
