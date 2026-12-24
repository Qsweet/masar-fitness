# Rollback Plan

The authoritative procedure, with commands, is [docs/audit/ROLLBACK_PLAN.md](../audit/ROLLBACK_PLAN.md). Only the owner runs it on the server.

## Current state

Updated 2026-12-24. **The new `deploy/update.sh`, with automatic rollback, has run on the production server since `2e3e621`: DEPLOYED TO PRODUCTION (EA-101).** Its normal path has worked on every release since. Its rollback path is TESTED by simulation only (74 checks) and has never been triggered on real Docker.

- `masar-app:previous` is moved only after a release is verified healthy.
- All 53 migrations are applied. `a1b3a54` was tested on the new schema locally and works; older images were not.
- The backup taken before a migration is on the same server. It does not help if the server is lost.

Until 2026-12-24 the installed script had no rollback logic.

## Rules

- Undo code with `git revert` through a pull request. No force-push and no hard reset of a shared branch.
- Migrations go forward only. Rolling back an image does not roll back the schema, so every migration must work with the previous image.
- Never restore a database over live orders except as a last resort ordered by the owner: it erases everything written after the backup.
- Correct ledgers with compensating entries. Do not delete rows.
- Do not prune images on the production host; that removes the rollback targets.

## By situation

| Situation                                            | Action                                                                                                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production shows an unexpected version               | Check `preview-v2` first: another session may have pushed. §2.2 of the audit plan describes the state before 2026-12-24, and older images no longer match the schema |
| New release unhealthy, new script installed          | The script should restore the previous image; confirm the version on the health endpoint                                                                             |
| New release unhealthy and the script did not recover | Manual return to `masar-app:previous`, as in [DEPLOYMENT.md](../DEPLOYMENT.md). Untested path                                                                        |
| Migration failed part-way                            | The site may not start on either image. Follow the failed-migration procedure in [DEPLOYMENT.md](../DEPLOYMENT.md)                                                   |
| Undeployed branch change is wrong                    | `git revert`; production is unaffected                                                                                                                               |

## Current batch

`cf51d4e` (light theme, header, announcement bar) has no migration and is not deployed. If it is released and must be undone, revert its merge commit on `preview-v2`. The earlier note about reverting to `72ac3aa` no longer applies.

## Before relying on rollback

- Prove it on staging with a forced failure (EA-032, EA-070).
- Confirm an off-host backup and a tested restore (EA-034, EA-102).
