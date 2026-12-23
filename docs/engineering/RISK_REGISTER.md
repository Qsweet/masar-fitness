# Risk Register (top level)

Updated 2026-12-23. The full register of 30 risks, with controls and references, is [00-discovery/RISK_REGISTER.md](00-discovery/RISK_REGISTER.md). This page ranks the top 15 and records changes since. Likelihood and impact are engineering judgement, not measurements.

| #   | Risk                                                     | Likelihood | Impact | Mitigation                                                                 | Owner of action     | Status                       | Source                       |
| --- | -------------------------------------------------------- | ---------- | ------ | -------------------------------------------------------------------------- | ------------------- | ---------------------------- | ---------------------------- |
| 1   | Member loses paid days through freeze or renewal         | High       | High   | Deploy the freeze stop; build the approved freeze; decide the renewal rule | Owner + Engineering | OPEN, freeze stop local only | R-03; EA-006, 027, 046       |
| 2   | Training or nutrition guidance harms a member            | Medium     | High   | Medical rules, then server-side gates with tests                           | Owner + Engineering | OPEN                         | R-08; EA-004, 005, 024       |
| 3   | Customer charged twice for one order                     | Medium     | High   | Register instalment sessions as payment attempts                           | Engineering         | OPEN                         | R-01; EA-095                 |
| 4   | Money collected, access never granted                    | Medium     | High   | Install and monitor reconciliation, expiry and delivery jobs               | Owner + Engineering | OPEN                         | R-02; EA-015, 017, 047       |
| 5   | Instalment order activated without captured funds        | Medium     | High   | Capture rule and sandbox proof before relying on it                        | Owner + Engineering | Partly mitigated on branch   | R-04; EA-002, 012            |
| 6   | Production silently reverts to an older build            | High       | High   | One deploy path from one tracked branch                                    | Owner               | OPEN                         | R-18; EA-100, 105            |
| 7   | Bad release cannot be rolled back quickly                | Medium     | High   | Prove rollback on real Docker; keep previous image pinned                  | Owner + Engineering | OPEN                         | R-19; EA-101                 |
| 8   | Host compromise exposes customer data and live keys      | Low        | High   | Move backup and key off the host separately; set retention                 | Owner               | OPEN                         | R-11; EA-102                 |
| 9   | Health data without consent, over-exposed, not deletable | High       | High   | Consent, dedicated permission, read audit, deletion path                   | Owner + Engineering | OPEN                         | R-09, R-10; EA-028, 041, 042 |
| 10  | Migration fails on real data and stops the site          | Medium     | High   | Rehearse on a restored copy; migrate outside container boot                | Owner + Engineering | OPEN                         | R-16; EA-019, 104            |
| 11  | Deploy proceeds with no usable backup                    | Low        | High   | Fail closed without a verified backup                                      | Owner + Engineering | OPEN                         | R-17; EA-034                 |
| 12  | Account takeover or messaging-cost abuse                 | Medium     | Medium | Per-address and daily caps; salted PIN; shared limiter                     | Engineering         | Partly mitigated on branch   | R-12, R-15; EA-008, 009, 097 |
| 13  | Regressions merge unseen                                 | High       | Medium | Green CI, triaged e2e, required checks on deploy branches                  | Owner + Engineering | OPEN; unit fix pending merge | R-20, R-26; ENG-001, 005     |
| 14  | A promise to customers has no code behind it             | High       | Medium | Decide, then hide or build                                                 | Owner + Engineering | OPEN                         | New; ENG-004, ENG-011; R-07  |
| 15  | Incidents are found by customers first                   | High       | Medium | Error tracking, job and payment alerts                                     | Engineering         | OPEN                         | R-21; EA-069                 |

## Changes since Phase Zero

- Risk 1: the owner decided the Yalla Start freeze rule on 2026-12-23. The interim stop is not deployed, so live exposure is unchanged.
- Risk 14 is new as a class. The referral card promises 7 days and wallet credit; a code search found no reader of the referral parameter and no writer of a reward. The club freeze promise has no system support either.
- The directive's literal blocker list replaces the earlier checklist; see [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md) §4.

Review this page at the end of every phase and whenever a P0 or P1 task changes status.
