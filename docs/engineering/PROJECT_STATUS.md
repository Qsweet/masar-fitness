# Project Status

Updated 2026-12-23. This page describes the engineering programme. The root `PROJECT_STATUS.md` is a historical snapshot.

## Now

| Item            | State                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| Score           | 43.69 / 100, coverage 90% ([scorecard](QUALITY_SCORECARD.md))                                                       |
| Release verdict | **Not production-ready**: 8 of 10 blockers open, 2 not verified                                                     |
| Production      | `79f2c9e`, promoted by hand as an image. It contains none of the audit fixes                                        |
| Audit branch    | `claude/engineering-audit-v1` at `6c75049`; pull request 1 into `staging/isolated-databases` is open and not merged |
| Codex branch    | `codex/online-audit-fixes` at `72ac3aa`, pushed, not merged                                                         |
| Current batch   | On top of `72ac3aa`, not committed or pushed when this page was written                                             |
| CI              | Red on `6c75049` at unit tests; migrations, integration, build and e2e did not run                                  |

## Done

- Phase 0: ten discovery documents, first scorecard, this document set. Lighthouse is still to be measured. These files are not yet committed.
- Four audit findings fixed and verified on the audit branch: EA-001, EA-010, EA-011, EA-018. Not deployed.
- The nine failing unit tests are fixed on `72ac3aa`: 4,133 passed, 0 failed, locally.

## In progress (implemented and tested locally only)

- Plan card grid adopted (Decision 137); the highlighted plan now always follows the selected one.
- A camera stream no longer stays open when permission arrives late.
- Yalla Start freeze: new requests stopped, card hidden, server rejects (Decision 138). EA-006 is **PARTIAL**: until deployment the live card still costs members paid days, and the correct freeze is built and tested locally only (ENG-002), awaiting independent review.

## Next three actions

1. Finish verification and independent review of the batch, commit it, bring it into the audit branch and get a full CI run (ENG-001).
2. Build the correct freeze under the approved rule, and prepare the read-only list of past freezers (ENG-002, ENG-003).
3. Record Tabby and Tamara sessions as payment attempts so the wallet can see them (EA-095, EA-003), and write the installer for the financial jobs (EA-017).

## Open owner decisions

| #   | Decision                                                                                          | Tasks                           |
| --- | ------------------------------------------------------------------------------------------------- | ------------------------------- |
| 1   | One deploy and rollback path, and authorization to deploy the fixes                               | EA-100, 101, 103, 105           |
| 2   | Move the backup and its key off the server; retention; key rotation                               | EA-102                          |
| 3   | Medical rules: pregnancy, injury, allergy, minors, formula limits                                 | EA-004, 005, 022, 030, 059, 060 |
| 4   | Renewal start date and carry-over of remaining days                                               | EA-027, 046                     |
| 5   | Tabby and Tamara: keep on or off until sandbox proof; sandbox keys                                | EA-002, 003, 012, ENG-007       |
| 6   | Referral card removed (2026-12-23). Do you want a real referral programme (rule, amount, limits)? | ENG-011                         |
| 7   | Club membership freeze: the site promises days the system cannot record                           | ENG-004                         |
| 8   | Record or withdraw approval for live payments                                                     | EA-098                          |
| 9   | Health-data consent, access and retention                                                         | EA-028, 042                     |
| 10  | Refund policy                                                                                     | EA-045                          |

The full list is in [ENGINEERING_AUDIT.md](../audit/ENGINEERING_AUDIT.md), section "قرارات تنتظر المالك". Its first item (Yalla Start freeze) is now decided except for compensation of past freezers.

## Blockers to progress

- No sandbox keys, so real provider behaviour cannot be verified.
- No staging that runs the production deploy path; the lab shares the production host.
- Production and server settings can be checked or changed only by the owner.
