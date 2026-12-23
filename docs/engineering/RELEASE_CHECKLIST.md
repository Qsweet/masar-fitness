# Release Checklist

For any release to production. Copy it into the release record and tick with evidence. An unchecked required item stops the release. The detailed step order is in [DEPLOYMENT_PLAN.md](../audit/DEPLOYMENT_PLAN.md).

**Production deployment needs the owner's explicit authorization for that release, and the owner performs it.**

## 1. Code

- [ ] Release commit is on the tracked branch and contains the commit now in production
- [ ] CI is green to the last step on that exact commit: audit, lint, format, types, unit, migrations, integration, build, e2e
- [ ] Failing or skipped tests: none, or each explained and accepted in writing
- [ ] Independent review recorded for money, membership, migrations, authentication, permissions, customer data and brand changes
- [ ] No secret in the diff; no link to a domain the owner does not own

## 2. Release blockers

- [ ] All ten global blockers in [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md) §4 are reviewed for this release
- [ ] For each blocker still open, the owner has accepted the risk in writing. The release is then an exception, not "production-ready"

## 3. Data

- [ ] Fresh off-host backup exists and a restore of it was verified
- [ ] Pending migrations listed, additive, and rehearsed on a restored copy or an equivalent dataset, with duration recorded
- [ ] Previous image confirmed to start on the new schema

## 4. Staging

- [ ] The production deploy path ran on staging, including a forced failure that rolled back
- [ ] Sandbox payment, duplicate notification, wallet payment, receipt and sign-in verified
- [ ] No real customer data and no live keys on staging

## 5. Server settings (owner, names only)

- [ ] Required variables are set, including site URL, admin key, data key and messaging values
- [ ] Payment mode and providers match a recorded decision
- [ ] Demo seed flag is off
- [ ] Financial, tracking and backup timers are installed and active

## 6. Release

- [ ] Quiet period chosen; staff and partners told about visible changes
- [ ] Rollback target image is tagged and its commit noted
- [ ] Owner authorization recorded with date and commit

## 7. After release

- [ ] Health endpoint returns the expected version
- [ ] No unfinished migration; no new error events
- [ ] Club pages, Yalla Start, account sign-in, partner sign-in and admin checked by hand
- [ ] Open payment incidents and pending top-ups reviewed after 24 hours
- [ ] `PROJECT_HANDOFF.md`, [PROJECT_STATUS.md](PROJECT_STATUS.md) and the Deployed column in the backlog updated
