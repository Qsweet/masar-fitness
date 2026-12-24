# Project Charter

|                |                                                                                |
| -------------- | ------------------------------------------------------------------------------ |
| Programme      | Engineering transformation of the MastersWay × Yalla Start platform            |
| Repository     | `masar-fitness` (one pnpm monorepo, one deployable web application)            |
| Authority      | The owner's Master Engineering Transformation Directive, received 2026-12-23   |
| State at start | The system is live. Baseline commit `6c75049` on `claude/engineering-audit-v1` |

## 1. Brands and scope

| Brand                     | What it is here                                                       |
| ------------------------- | --------------------------------------------------------------------- |
| MastersWay (مسار الأبطال) | Club site, memberships, checkout, blog, customer account              |
| Yalla Start (يلا ستارت)   | Paid digital programme: landing, survey, member area, camera features |

In scope: both brands, the shared commerce engine, wallet, partner perks and portal, admin panel, database, payment, messaging and tracking integrations, deployment and CI.

Not in this repository, verified during discovery:

- **CRM:** a separate system. No integration exists here, so CRM criteria are not applicable.
- **Per-brand product stores:** there is one commerce engine and one partner-perks page. No physical goods and no inventory.

Details: [SYSTEM_INVENTORY.md](00-discovery/SYSTEM_INVENTORY.md) §8.

## 2. Objectives

1. Remove verified risks to customers' money, paid days, safety and data first.
2. Reach at least 95/100 on the internal [scorecard](QUALITY_SCORECARD.md), with evidence for every point.
3. Close all ten global release blockers. A score never overrides an open blocker.
4. Preserve existing functionality, branding, customer data, prices and commercial rules.
5. Leave a system a new engineer can run, change and release from the documentation.

## 3. Constraints

Never:

- Delete customer data or reset a production database.
- Expose credentials or secret values.
- Modify production payment configuration or run a real financial transaction.
- Change production DNS.
- Deploy to production without the owner's explicit authorization.
- Rewrite the application, or replace working architecture, without justification.
- Change branding, prices or subscription rules without approval.
- Break existing API contracts or remove working functionality.
- Disable security controls, or hide errors by suppressing validation.
- Manipulate tests or metrics.
- Discard user-authored code, force-push, or rewrite shared Git history.

Also required: isolated environments and synthetic data only; no offensive testing against live systems; no paid service or new payment provider without approval; no change to live marketing accounts. Repository rules in [CLAUDE.md](../../CLAUDE.md) apply in full.

## 4. Roles

| Role                 | Holder                                                             | Decides                                                                                                                        |
| -------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Owner                | Business owner                                                     | Business, medical, legal and provider matters; merges; everything on the server; production deployment                         |
| Programme lead       | Claude coordinator session                                         | Order of work, engineering decisions, backlog and scorecard                                                                    |
| Specialist agents    | 15 roles in `.claude/agents/`                                      | Work inside the assigned scope only                                                                                            |
| Independent reviewer | `principal-reviewer`, or a specialist who did not write the change | Accept or return changes touching money, membership, migrations, authentication, permissions, customer data or brand isolation |
| Codex                | Second engineering agent                                           | Owns `apps/web/src/features/online` and its CSS; changes there need coordination                                               |

## 5. Definition of done

A task is DONE when all of these hold:

1. The root cause is fixed in the working branch and covered by a test that fails without the fix.
2. Lint, formatting, types, unit and relevant integration tests pass, with exact numbers recorded.
3. Required independent review is complete.
4. Evidence, rollback note and remaining risk are recorded; the backlog and handoff log are updated.

DONE does not mean live. Deployment is tracked separately, using the status words in `CLAUDE.md`.

The programme is complete only when the directive's final acceptance criteria are met and `FINAL_ENGINEERING_AUDIT.md` exists (ENG-028).
