# Risk Register (top level)

Updated 2026-12-23 at `dce96ac`. The full register of 30 risks, with controls and references, is [00-discovery/RISK_REGISTER.md](00-discovery/RISK_REGISTER.md). This page ranks the top 18 and records changes since. Likelihood and impact are engineering judgement, not measurements.

| #   | Risk                                                                    | Likelihood | Impact | Mitigation                                                                                   | Owner of action     | Status                                                               | Source                       |
| --- | ----------------------------------------------------------------------- | ---------- | ------ | -------------------------------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------- | ---------------------------- |
| 1   | Member loses paid days through freeze or renewal                        | High       | High   | Deploy the freeze (`98be6e4`); decide the renewal rule; decide compensation                  | Owner + Engineering | OPEN. Freeze fixed on branch; renewal has no code                    | R-03; EA-006, 027, 046       |
| 2   | Training or nutrition guidance harms a member                           | Medium     | High   | Deploy the health gate; specialist sets nutrition limits; block minors                       | Owner + Engineering | OPEN. Training gate on branch (`dce96ac`), nutrition limits open     | R-08; EA-004, 005, 022, 024  |
| 3   | Customer charged twice for one order                                    | Medium     | High   | Deploy the shared payment engine (`1f7609c`); keep keys empty during deployment              | Owner + Engineering | OPEN live; mitigated on branch, simulator only                       | R-01; EA-095                 |
| 4   | Money collected, access never granted                                   | Medium     | High   | Install and monitor reconciliation and expiry jobs; cover wallet top-ups                     | Owner + Engineering | OPEN. Installer ready (`c5b81ff`), nothing installed, no alert       | R-02; EA-015, 017, 047       |
| 5   | **All current Yalla Start members locked out at deployment**            | High       | High   | Notify members first; prepare support; approve wording; decide compensation                  | Owner               | OPEN, by design. Certain for every member who has not answered       | New; Decision 142            |
| 6   | Production silently reverts to an older build                           | High       | High   | Stop the update timer; one deploy path from one protected branch                             | Owner               | OPEN. Branches confirmed unprotected                                 | R-18; EA-033, 100, 105       |
| 7   | Bad release cannot be rolled back quickly                               | Medium     | High   | Prove rollback on real Docker; follow draining steps after a freeze or an instalment attempt | Owner + Engineering | OPEN. Harder than before this branch                                 | R-19; EA-101                 |
| 8   | One of seven migrations fails on real data and stops the site           | Medium     | High   | Rehearse all seven on a restored copy; settle the 5-second lock timeout                      | Owner + Engineering | OPEN. Up from four pending                                           | R-16; EA-019, 104            |
| 9   | Host compromise exposes customer data and live keys                     | Low        | High   | Move backup and key off the host separately; set retention                                   | Owner               | OPEN                                                                 | R-11; EA-102                 |
| 10  | Health data without consent, over-exposed, not deletable                | High       | High   | Consent, dedicated permission, read audit, deletion path                                     | Owner + Engineering | OPEN. The gate now asks two more sensitive questions                 | R-09, R-10; EA-028, 041, 042 |
| 11  | Tabby or Tamara rejects the session because required fields are missing | Medium     | High   | Ask both account managers; sandbox call before setting keys                                  | Owner + Engineering | OPEN. `shipping_address` and `risk_assessment` are not sent          | New; ENG-007; BNPL §6.1      |
| 12  | Tamara activates access but money is never captured                     | Medium     | High   | Written confirmation of auto-capture; check first orders, then weekly                        | Owner               | OPEN. The owner states it is enabled; not verified. No code captures | R-04; EA-002; Decision 141   |
| 13  | Changed pages break in the browser unseen                               | High       | Medium | Make the browser suite run to the end; visual check of gate, freeze, checkout                | Engineering         | OPEN. 654 browser tests did not run on `dce96ac`                     | R-20, R-26; ENG-005          |
| 14  | Single shared host: production, lab and backups fail together           | Medium     | High   | Off-host backup with a tested restore; separate staging host                                 | Owner               | OPEN                                                                 | R-17; EA-034, 066            |
| 15  | CSS split or build change silently alters page appearance               | Medium     | Medium | Compare screenshots before merging any CSS chunking change; reduce order-dependent styles    | Engineering         | OPEN. Three of the compared pages changed in the trial               | New; `DECISIONS.md` §110     |
| 16  | Account takeover or messaging-cost abuse                                | Medium     | Medium | Per-address and daily caps; salted PIN; shared limiter                                       | Engineering         | Partly mitigated on branch                                           | R-12, R-15; EA-008, 009, 097 |
| 17  | A promise to customers has no code behind it                            | High       | Medium | Decide, then hide or build: club freeze, prenatal programme, instalment claims               | Owner + Engineering | OPEN. Referral card removed on branch                                | R-07; ENG-004; EA-016, 029   |
| 18  | Incidents are found by customers first                                  | High       | Medium | Error tracking, job and payment alerts                                                       | Engineering         | OPEN                                                                 | R-21; EA-069                 |

"On branch" means pushed to GitHub at `dce96ac`. Production runs `79f2c9e` and carries every risk above except the ones deployment itself creates: 5, 8 and 11.

## Changes on 2026-12-23, second update

- **New:** 5 (member lock-out), 11 (missing payload fields), 15 (CSS order).
- **Reworded and widened:** 14 joins the backup risk with the shared host; 13 replaces "regressions merge unseen" because unit and integration are now green in CI and only the browser suite is blind.
- **Reduced on the branch, unchanged in production:** 1 (freeze), 2 (training gate), 3 (double charge), 17 (referral card).
- **Increased:** 7 and 8, because the branch adds migrations and states the old image does not understand. The old image does not honour a new freeze, and it calls a different Tabby region.
- **Limit of the health gate:** it trusts what the member declares, and a member can change an answer. No staff review tool exists (EA-060).

## Changes since Phase Zero, first update

- The owner decided the Yalla Start freeze rule on 2026-12-23 (Decision 138).
- "A promise with no code behind it" was added as a class. The referral card promised 7 days and wallet credit that no code granted. The club freeze promise has no system support either.
- The directive's literal blocker list replaces the earlier checklist; see [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md) §4.

Review this page at the end of every phase and whenever a P0 or P1 task changes status.
