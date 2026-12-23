# Rollback Plan

The authoritative procedure, with commands, is [docs/audit/ROLLBACK_PLAN.md](../audit/ROLLBACK_PLAN.md). Only the owner runs it on the server.

## Current state

**No automatic rollback currently works on the production server (EA-101).** The installed deploy script predates the rollback logic. The remaining manual route is conditional and has never been run on production.

The new `deploy/update.sh` includes automatic rollback. It has been tested by simulation only, not on real Docker, and is not installed.

## Rules

- Undo code with `git revert` through a pull request. No force-push and no hard reset of a shared branch.
- Migrations go forward only. Rolling back an image does not roll back the schema, so every migration must work with the previous image.
- Never restore a database over live orders except as a last resort ordered by the owner: it erases everything written after the backup.
- Correct ledgers with compensating entries. Do not delete rows.
- Do not prune images on the production host; that removes the rollback targets.

## By situation

| Situation                                       | Action                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Production shows an older version than expected | Follow §2.2 of the audit plan. The older and current releases share the same schema                                |
| New release unhealthy, new script installed     | The script should restore the previous image; confirm the version on the health endpoint                           |
| New release unhealthy, old script installed     | Manual return to the previous image, §2.3. Untested path                                                           |
| Migration failed part-way                       | The site may not start on either image. Follow the failed-migration procedure in [DEPLOYMENT.md](../DEPLOYMENT.md) |
| Undeployed branch change is wrong               | `git revert`; production is unaffected                                                                             |

## Current batch

It changes UI, one server action, tests and documents, with no migration. Reverting its commit restores `72ac3aa`. Reverting would also bring the harmful freeze card back, so keep that part if anything else is reverted.

## Before relying on rollback

- Prove it on staging with a forced failure (EA-032, EA-070).
- Confirm an off-host backup and a tested restore (EA-034, EA-102).
