# Handover

How a new session resumes. Updated 2026-12-23. Keep this page current before a session ends.

## 1. Read in this order

1. [CLAUDE.md](../../CLAUDE.md): rules without exceptions
2. [PROJECT_STATUS.md](PROJECT_STATUS.md)
3. [TASK_BACKLOG.md](TASK_BACKLOG.md): the tasks you will touch
4. [QUALITY_SCORECARD.md](QUALITY_SCORECARD.md) §2 and §4
5. This page
6. Last entries of [PROJECT_HANDOFF.md](../../PROJECT_HANDOFF.md), shared with Codex

## 2. State to resume from

| Item                         | Value                                                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Working branch               | `claude/engineering-audit-v1` at `6c75049`; pull request 1 targets `staging/isolated-databases`                                                     |
| Codex branch                 | `codex/online-audit-fixes` at `72ac3aa`                                                                                                             |
| Current task                 | ENG-001: verify, review and commit the batch on top of `72ac3aa` (plan grid, camera, freeze stop)                                                   |
| Where the batch is           | A temporary worktree, uncommitted. If the container is gone before it is committed, the batch is lost and must be redone from Decisions 137 and 138 |
| Uncommitted in the main tree | `CLAUDE.md`, `.claude/`, `docs/engineering/00-discovery/`, and this document set                                                                    |
| Last results                 | [TEST_RESULTS.md](TEST_RESULTS.md) runs 5 and 6                                                                                                     |
| Pending decisions            | [PROJECT_STATUS.md](PROJECT_STATUS.md), "Open owner decisions"                                                                                      |
| Next exact action            | Check `git status` and `git worktree list`; finish ENG-001; then start ENG-002                                                                      |

ENG-002 needs a new migration: a database trigger currently forbids changing the end date after access is granted. ENG-003 cannot be plain SQL, because freeze requests are stored inside an application-encrypted profile.

## 3. Worktrees

- `git fetch` before every task and every push; compare with the remote branch.
- One worktree per parallel task, outside the repository, from a named commit. No two writers on the same files.
- Give each worktree its own database and its own `PLAYWRIGHT_PORT`.
- Commit or save work before removing a worktree, and remove only worktrees you created.
- Changes under `apps/web/src/features/online` need coordination with Codex.

## 4. Test database

The name **must end in `_test`**; the reset helper refuses any other name. Use a separate name per task, for example `masar_freeze_test`. Integration packages run one after another on a database; parallel runs corrupt each other.

## 5. Commands

```bash
service postgresql start
export DATABASE_URL=postgresql://USER:PASS@127.0.0.1:5432/NAME_test SITE_URL=http://127.0.0.1:3100
pnpm install --frozen-lockfile
pnpm lint && pnpm format:check && pnpm typecheck && pnpm test
pnpm db:migrate && pnpm test:integration
SEED_DEMO_DATA=yes pnpm db:seed:demo   # test database only
pnpm build && pnpm e2e
```

Integration tests need `SITE_URL`; without it a receipt test fails. The backup tests are skipped when restic or the PostgreSQL client tools are missing.

## 6. Standing prohibitions

- No production deployment, server change, DNS change or production database access without the owner's explicit order.
- No push to `main` or `preview-v2`. No merge: the owner merges.
- No force-push and no `git reset --hard` on a shared branch.
- No real payment, live key, customer data or secret in code, documents or chat.
- No edit to an applied migration.
- No invented price, business rule, medical rule or metric.
- Never write or link the domain the owner does not own.
- Do not rewrite or reorder another agent's documentation.

## 7. Things that do not carry over

- Scheduled tasks and pull-request subscriptions belong to the session that created them. A new session must check and recreate what it needs.
- Temporary worktrees, scratch files, local databases and running servers may disappear with the container.

## 8. Before ending a session

Update PROJECT_STATUS, the affected backlog rows, TEST_RESULTS and section 2 of this page, and add an entry to `PROJECT_HANDOFF.md`.
