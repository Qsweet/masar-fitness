# Engineering Programme Changelog

Changes to the programme itself: assessments, plans and process. Product and code changes are in the root [CHANGELOG.md](../../CHANGELOG.md).

## 2026-12-24

### Added

- [EXECUTIVE_STATUS_AR.md](EXECUTIVE_STATUS_AR.md): the owner's status page.
- Backlog tasks ENG-080 to ENG-090 and owner items OD-085 to OD-093.
- Third scorecard: 52.86 / 100 at 93% coverage, with what is missing for every criterion.

### Changed

- Status claims across the programme now reflect the releases of 2026-12-24. The fixed vocabulary is used; nothing is called verified on staging.
- Twelve owner items closed by decision or by the release itself.
- Launch gates: 20 re-assessed.

### Not changed

- Code, tests, configuration and deployment files.

## 2026-12-23

### Added

- Phase Zero discovery: ten documents in [00-discovery](00-discovery/), baseline `6c75049`.
- Programme documents: charter, status, roadmap, scorecard, backlog, risk register, decision log, test results, release checklist, rollback plan, handover.
- First scorecard: 43.69 / 100 at 90% coverage.
- Backlog of 106 migrated findings and 39 new items.
- Agent organisation (15 roles) and model routing policy.

### Changed

- Release blockers now follow the directive's ten items instead of the provisional 28-line checklist.
- EA-006 moved from open to partial after the owner's freeze decision. The interim stop is tested locally and not deployed.

### Not changed

- Production. No deployment, migration, server or provider change was made.

## 2026-12-25

Summary of the last entry of [PROGRESS.md](../PROGRESS.md) for this date and of the handoff log row `7340964`. No claim is added to what those record.

### Production

- First production deployment of the day: `preview-v2` at `7340964` since 08:08 UTC, with the owner's approval of that exact push. Both CI jobs passed on that commit. No migration.
- Demo data purged from the production database by the owner, command by command, from [DEMO_DATA_PURGE_RUNBOOK.md](DEMO_DATA_PURGE_RUNBOOK.md) (Decision 164): sales closed and `masar-update.timer` stopped, backup taken and restored on the side, inventory, dry run, purge, rename, final inventory, sales reopened and the timer restarted.
- Six scheduled jobs installed by `deploy/jobs/install.sh`; none had been installed before. The first run of four succeeded (payment reconciliation, order expiry, tracking, receipts). `masar-memberships-activate` is optional and stays off.

### Reported, not recorded in the repository

- The owner resubmitted the sitemaps to the search engines. This was reported by the coordinating session; no entry in `PROGRESS.md` or `PROJECT_HANDOFF.md` records it at `bf69f64`. NOT VERIFIED.

### Added (documentation, this batch)

- [START_HERE.md](../START_HERE.md): single entry point, document map, code map, branches, local setup, glossary.
- [WORKING_METHOD.md](WORKING_METHOD.md): the working protocol, including handover and takeover.
- A dated section in [ARCHITECTURE.md](../ARCHITECTURE.md); a rewritten [AGENTS.md](../../AGENTS.md) and a pointer `GEMINI.md`; a records section appended to [CLAUDE.md](../../CLAUDE.md).

### Not verified (from the same entry)

- The payment page on the live site with a real order, the pages behind sign-in, the first run of `digital-delivery` and `tracking-purge`, and removal of the pre-purge environment copy on the server.

### Not changed

- Code, tests, configuration, migrations and deployment files.
