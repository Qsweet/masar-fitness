# Database Review, December 2026

Scope: integrity, concurrency, performance and migration hygiene of `packages/db` on branch `claude/engineering-audit-v1` (base `dce96ac`). Follows `docs/audit/DATABASE_REVIEW.md`; findings here use ids ENG-077 upward.

Everything below was measured on a local PostgreSQL 16 with synthetic data. No production, staging or lab database was read. Status of the code on 2026-12-24: **DEPLOYED TO PRODUCTION** in `b40e41e`, not exercised there (on 2026-12-23: tested locally, not committed).

## 1. Summary

- **EA-048 closed.** The cap on partner redemptions was already enforced in application code (commit `9c3a3fe`); a database trigger now enforces it too. A member who asks again for a QR voucher gets the same token back instead of nothing.
- **EA-049 closed.** Changing access days from the admin panel opens a new product version. Existing buyers keep the days they bought.
- **Money rules are mostly enforced by PostgreSQL already.** One migration adds the provable missing ones (`20261226130000_integrity_backstops`). Ten rules remain unenforced by the database and need a detection run first (section 4).
- **No index was added.** At 200,000 orders every hot lookup measured runs under 5 ms except full counts and reports. No candidate index improved a real page materially.
- **Prisma 7.10.1 does run `CREATE INDEX CONCURRENTLY`**, under conditions listed in section 6.

## 2. What changed

| Change                                                                                                                                                                      | Where                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| QR voucher token derived by HMAC from the redemption, so it can be shown again; only its digest is stored                                                                   | `packages/db/src/partners/store.ts`                     |
| Claim also refuses a paused partner and a customer of another club (rest of EA-020)                                                                                         | `packages/db/src/partners/store.ts` (`lockOffer`)       |
| Access-day change creates a product version, under the same locks as a price change                                                                                         | `packages/db/src/catalog-admin/change-digital-offer.ts` |
| `statement_timeout` and `idle_in_transaction_session_timeout`, 30 s each, on every `createDb` connection: application, workers and scripts, not migrations (part of EA-081) | `packages/db/src/client.ts`                             |
| The reconciliation lock lifts the idle limit for its own transaction; tracking retention closes stale events in batches                                                     | `payments/reconcile-lock.ts`, `tracking/retention.ts`   |
| A claim outside the offer window is refused by the database function, not only by the web action                                                                            | `packages/db/src/partners/store.ts` (`lockOffer`)       |
| Triggers T14, T15, T16, four `NOT VALID` checks and one `NOT VALID` foreign key                                                                                             | migration `20261226130000_integrity_backstops`          |
| Read-only detection queries                                                                                                                                                 | `docs/audit/sql/integrity-detection.sql`                |

Rotating `ADMIN_SECRET_KEY` changes the derivation. Vouchers already issued stay redeemable, but can no longer be shown again. The same holds for vouchers issued before this change, whose token was random.

## 3. Invariants

"DB" means PostgreSQL refuses the violation whatever the code does. "New" is added by `20261226130000`.

### Orders and items

| Invariant                                                      | Enforced by                |
| -------------------------------------------------------------- | -------------------------- |
| Amounts non-negative, VAT within total, one currency per order | DB: CHECK                  |
| Sum of items = order total                                     | DB: deferred trigger T3    |
| Item price and duration match the product version              | DB: foreign keys           |
| Order and item snapshots never change                          | DB: triggers T1, T2        |
| `paid_*` written once; a provider payment pays one order       | DB: trigger, UNIQUE        |
| No expiry or cancellation while a payment attempt is live      | DB: triggers T9, T11       |
| Same request does not create two orders                        | DB: UNIQUE idempotency key |
| Order and its customer belong to the same club                 | App only (gap B05)         |

### Payments and refunds

| Invariant                                                               | Enforced by                                                           |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Attempt status transitions; amount, currency and club equal the order's | DB: trigger T8                                                        |
| One live attempt per order                                              | DB: trigger T8                                                        |
| One attempt settles the order as `paid`                                 | DB indirectly (write-once `paid_*`); no direct unique index (gap B08) |
| Manual payment is immutable and linked to its settlement                | DB: triggers T12, T13                                                 |
| Refunds do not exceed the order total                                   | DB: trigger T7                                                        |

"One captured attempt per order" is deliberately not a constraint. If a customer really is charged twice, the second capture must be recordable; it becomes an `order_already_paid` incident.

### Wallet

| Invariant                                                       | Enforced by                                              |
| --------------------------------------------------------------- | -------------------------------------------------------- |
| Main and bonus balances never negative                          | DB: CHECK                                                |
| Entries never updated or deleted                                | DB: trigger (TRUNCATE is not covered, ENG-075)           |
| An entry carries its wallet's balance at the time it is written | DB, new: T15                                             |
| A balance does not change without an entry                      | DB, new: T16, checked at commit                          |
| Debits are not positive, credits are not negative               | DB, new: CHECK `NOT VALID`; `admin_adjustment` exempt    |
| `settled` top-up has `settled_at`, and only then                | DB, new: CHECK `NOT VALID`                               |
| Balance = sum of all entries                                    | Not enforced; `wallet-debit-reconciliation.sql`, table 3 |
| Wallet and top-up agree on customer and club                    | App only (gaps B06, B07)                                 |

T16 accepts any entry that carries the current balance, so it would miss a manual reset to a value the wallet once had. It runs on updates only, so an account inserted with a non-zero balance and no entry also passes; the application always inserts zero. The reconciliation query catches both.

### Memberships, Yalla Start and freezes

| Invariant                                                                                    | Enforced by                                 |
| -------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Membership comes from a paid membership item; end date follows from start and months         | DB: foreign keys, CHECK                     |
| Membership matches its order's customer, club and months, is immutable and cannot be deleted | DB: trigger T6                              |
| One membership and one enrollment per order                                                  | DB: UNIQUE, primary key                     |
| Enrollment end = grant + access days + freeze credit                                         | DB: triggers                                |
| One freeze per enrollment, 7 or 14 days                                                      | DB: primary key, CHECK                      |
| Memberships of one customer do not overlap                                                   | App only (Decision 35 deferred it; gap B11) |
| Paid digital order has a granted enrollment, and the reverse                                 | App only (gaps B09, B10)                    |

A customer may hold two enrollments through two orders. That is by design today: enrollment is keyed by order.

### Partner store

| Invariant                                                              | Enforced by                      |
| ---------------------------------------------------------------------- | -------------------------------- |
| One redemption per customer, offer and period; unique codes and tokens | DB: UNIQUE                       |
| Redemptions never exceed `max_redemptions`                             | App lock, and DB, new: T14       |
| `redeemed` has `redeemed_at`; a claimed code has both claim columns    | DB, new: CHECK `NOT VALID`       |
| Claimed code points to a real customer                                 | DB, new: foreign key `NOT VALID` |
| Offer window in order; shared-code offer has a code                    | Not enforced (gaps B02, B03)     |

### Foreign key delete actions

Money, order, membership and enrollment tables use `RESTRICT`. `CASCADE` exists only for product benefits, promotion products, and per-enrollment activity data (measures, readiness, workout sets, hydration, support cases, sign-in proofs). Enrollments cannot be deleted, so those last cascades cannot fire today.

## 4. Gaps and proposed constraints

Run the detection first. A constraint is added only when its row shows 0 violations.

```bash
docker compose --project-name masar -f /opt/masar/deploy/compose.yml \
  --env-file /opt/masar/deploy/.env exec -T db \
  psql -U masar -d masar -v ON_ERROR_STOP=1 -f - < docs/audit/sql/integrity-detection.sql
```

It runs in a read-only transaction that ends in `ROLLBACK`, with a 30 s limit per statement, and prints row ids only. On the synthetic set it took 2.1 s. Each of the 16 checks was proven to fire on a database with one planted violation per rule.

**Run part A before deploying `20261226130000`.** `NOT VALID` skips old rows at deployment, but any later update to an old violating row fails.

| Check         | Proposed constraint                                                             | Online-safe                                                             | Risk                                                                      |
| ------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A1 to A5      | `VALIDATE CONSTRAINT` for the five new ones, in a later migration               | Yes, reads and writes continue                                          | Low after 0 violations                                                    |
| B01           | None: T14 already covers new claims                                             | n/a                                                                     | Existing excess is an owner decision                                      |
| B02           | `CHECK (ends_at IS NULL OR ends_at > starts_at) NOT VALID`                      | Yes                                                                     | Low                                                                       |
| B03           | `CHECK (redemption_mode <> 'shared_code' OR shared_code IS NOT NULL) NOT VALID` | Yes                                                                     | Medium: needs the owner answer in section 8                               |
| B04           | Trigger on insert                                                               | Yes                                                                     | Low; the claim now checks it                                              |
| B05, B06, B07 | UNIQUE `(id, club_id)` on the parent, then a composite foreign key `NOT VALID`  | The unique index must be built `CONCURRENTLY`                           | Low; no effect while there is one club                                    |
| B08           | Partial UNIQUE on `payment_attempts(order_id) WHERE settlement_result = 'paid'` | `CONCURRENTLY`                                                          | Medium: a violation would block a settlement, so 0 violations is required |
| B09, B10      | None now; monitor                                                               | n/a                                                                     | Medium: refund and grant flows both touch it                              |
| B11           | `EXCLUDE USING gist`; needs `btree_gist`                                        | No: PostgreSQL 16 has no `NOT VALID` for it, so the build blocks writes | High: depends on the membership scheduling rules now being changed        |

## 5. Performance

Dataset: 50,000 customers, 200,000 orders over two years, 400,000 payment attempts, 99,020 memberships, 1,000,000 ledger entries, 601,700 audit rows, 19,942 enrollments; 1,017 MB in total. `shared_buffers` 128 MB, parallel query and JIT off. Each figure is the median of three warm runs. The machine was heavily loaded (load average 20 to 30), so treat the numbers as upper bounds. The SQL was transcribed from the Prisma calls, not captured from the running application.

| Query                                       | Time            | Access                                                            |
| ------------------------------------------- | --------------- | ----------------------------------------------------------------- |
| Order by public token                       | 0.01 ms         | unique index                                                      |
| Customer's latest orders                    | 0.05 ms         | `orders_customer_id_created_at_idx`                               |
| Admin orders, page 1, any status tab        | 0.04 to 0.10 ms | `orders_club_id_created_at_idx`, `orders_club_status_created_idx` |
| Admin orders, page 400                      | 4.3 ms          | offset walk                                                       |
| Admin order tab counts                      | **168 ms**      | sequential scan                                                   |
| Admin order list total                      | 71 ms           | index-only scan                                                   |
| Order expiry worker selection, with lock    | 0.47 ms         | `orders_status_expires_at_idx`                                    |
| Payment reconciliation, all four selections | 0.02 to 0.17 ms | reconcile and session indexes                                     |
| Audit log, page 1                           | 0.04 ms         | `audit_logs_club_id_created_at_idx`                               |
| Audit log, staff or customer filter         | 7 to 12 ms      | same index, filtered                                              |
| Audit log total                             | **196 ms**      | sequential scan                                                   |
| Memberships expiring in 14 days             | 0.89 ms         | `memberships_status_ends_on_idx`                                  |
| Scheduled memberships                       | 0.70 ms         | same                                                              |
| Eligibility, Yalla Start by customer        | 0.06 ms         | customer and enrollment indexes                                   |
| Sign-in by email                            | 0.02 ms         | `digital_enrollments_email_granted_at_idx`                        |
| Wallet entries on the account page          | 0.03 ms         | `wallet_ledger_wallet_created_idx`                                |
| All wallet balances of the club             | 24 ms           | sequential scan                                                   |
| Overview revenue, 30 days                   | 11 ms           | `orders_club_id_paid_at_idx`                                      |
| Overview funnel, 30 days                    | 63 ms           | 58,820 buffers, one lookup per order                              |

The slow plans, condensed:

```text
admin tab counts:  Aggregate -> Seq Scan on orders       Buffers: hit=529 read=7883   167.65 ms
audit total:       Aggregate -> Seq Scan on audit_logs   Buffers: hit=699 read=8860   196.08 ms
```

### Index decisions

| Candidate                                                                     | Before | After                         | Decision                                                                                   |
| ----------------------------------------------------------------------------- | ------ | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `orders(club_id, created_at) INCLUDE (status, expires_at)` for the tab counts | 168 ms | 110 ms                        | Rejected: 11 MB and slower order writes for one admin page                                 |
| Audit log total through the existing index                                    | 196 ms | 115 ms, with parallel workers | Rejected: counting 600,000 rows is the cost. If it matters, cap the count in the interface |

A gym with a few thousand orders sees a small fraction of these times.

### Cost of the wallet triggers

2,000 credits to one wallet that holds about 5,000 entries took 1.2 s without T15 and T16. With them the statements took 1.8 s, plus 13.9 s at commit, about 7 ms per balance change. The commit check looks for a matching entry among the wallet's entries, so its cost grows with that wallet's history. Ordinary wallets hold tens of entries and pay far less. A bulk credit of one very active wallet in a single transaction would be slow; no such path exists.

### Unbounded and repeated queries

None is urgent, and none was changed: they sit in areas other engineers are editing, or their size is naturally small.

| Where                                                        | Note                                                                                                                |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/server/online/engagement.ts:43-45`             | All readiness, sets and activity of an enrollment on every load; bounded in practice by access days                 |
| `apps/web/src/server/online/twin.ts:77`, `portal.ts:36`      | Same shape, bounded by a time window or by the program                                                              |
| `packages/db/src/partners/store.ts:310`                      | Every active offer, no limit                                                                                        |
| `packages/db/src/blog/read.ts:97`                            | Every article with its content                                                                                      |
| `packages/db/src/orders-admin/order-detail.ts:152`           | Full audit trail of one order                                                                                       |
| `packages/db/src/orders-admin/customers.ts` (`loadCustomer`) | All memberships and assessments of one customer                                                                     |
| `packages/db/prisma/recover-abandoned-orders.ts:58`          | `take: 50` without `orderBy`: which orders are picked is undefined (ENG-074)                                        |
| `packages/db/prisma/dispatch-digital-delivery.ts:70-95`      | Rows without a configured connector stay at the head of the batch and starve others (already in the audit register) |

### Work held inside an open transaction

Both 30 s limits apply to every `createDb` user. Each place that holds a transaction or an advisory lock was read for its longest idle gap and longest statement.

| Place                                                                                                                       | Longest duration                                                 | Verdict                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Payment reconciliation lock (`withReconcileLock`)                                                                           | Idle for the whole cycle, up to 5 min                            | **Was broken**: the lock was lost after 30 s and a second cycle could start. Fixed, with a test |
| Tracking retention, closing stale events                                                                                    | One statement over the whole backlog                             | **Could exceed** 30 s on a large backlog. Now in batches of 500                                 |
| Order receipt lock                                                                                                          | Transaction 15 s; idle at most 5 s while the message is sent     | Safe                                                                                            |
| Everything through `inTransaction`: orders, settlement, refunds, wallet, catalog, content, blog import, staff, order expiry | 10 s; no network call inside                                     | Safe                                                                                            |
| Transactions with the Prisma default: partner admin, sign-in codes, support cases, scan review, evaluation cleanup          | 5 s; no network call inside                                      | Safe                                                                                            |
| Digital delivery worker                                                                                                     | Claim transaction 5 s; requests are sent after it commits        | Safe                                                                                            |
| Legacy freeze report                                                                                                        | Up to 5 min in total; idle only while 200 profiles are decrypted | Safe                                                                                            |
| Tracking dispatch, abandoned-order recovery, launch kit                                                                     | No transaction across network calls                              | Safe                                                                                            |
| Backups (`pg_dump`), `prisma migrate`                                                                                       | Own connections                                                  | Not affected                                                                                    |

## 6. Migrations

### Locks taken by `20261226130000`

The first draft deadlocked with a concurrent wallet credit and with a partner claim. No fixed table order avoids this: a credit reads the ledger and then locks the account, a wallet payment does the reverse, and a claim reads redemptions before it writes the code pool. The migration now takes every lock at once with `NOWAIT`, releases them all if one is busy, and tries again for up to 60 s. It never waits while holding a lock.

| Concurrent writer                     | First draft          | Fixed order, account before ledger | Now         |
| ------------------------------------- | -------------------- | ---------------------------------- | ----------- |
| Credit: reads the ledger, then writes | Deadlock             | Deadlock                           | Both commit |
| Account update, then entry            | Deadlock             | Both commit                        | Both commit |
| Partner claim                         | Deadlock, claim lost | Deadlock                           | Both commit |

### `CREATE INDEX CONCURRENTLY`

Tested with Prisma 7.10.1 `migrate deploy` on a scratch database. It succeeds as the only statement in a migration file, and also after a `SET lock_timeout`; both indexes were valid. It cannot be placed between `BEGIN` and `COMMIT`. If it fails halfway it leaves an invalid index and a failed migration record, which stops the container from starting. Migrations here run at container start, while the site is down, so a plain `CREATE INDEX` with `lock_timeout` is the safer default: building an index on 200,000 orders took 0.2 s.

### Compatibility with the live image `79f2c9e`

Proof: the integration tests shipped with `79f2c9e` ran with that commit's own code against a database carrying all eight pending migrations: 582 passed, 4 failed, backup tests excluded. None of the four is caused by the new schema:

- Two create a digital order without the checkout fields that commit's code already requires. The tests were corrected later in `682b2b2`.
- One rebuilds the old migration folder from zero, which that commit cannot do (see the last paragraph).
- One hit the 10 s transaction limit on the loaded machine; its file then passed alone, 10 of 10.

This covers old code on the new schema. It does not cover old code reading rows written by the new code.

| Migration                                       | Change                               | Works with the live image                                                                           |
| ----------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `20261223090000_support_question_envelope`      | Wider CHECK                          | Yes. Its 5 s lock limit is shorter than the others                                                  |
| `20261224090000_late_table_hot_indexes`         | Three indexes, skipped if present    | Yes                                                                                                 |
| `20261224100000_audit_log_wallet_and_messaging` | Wider CHECK lists                    | Yes                                                                                                 |
| `20261224110000_align_wallet_partner_defaults`  | Drops column defaults                | Yes, the Prisma client supplies these values. Hand-written `INSERT` statements must now supply them |
| `20261224120000_digital_enrollment_freezes`     | New table, replaced trigger function | Schema yes. After the first freeze the old image ignores it (see `DEPLOYMENT_PLAN.md`)              |
| `20261225090000_payment_attempt_resume_url`     | Nullable column                      | Schema yes. The old image does not reconcile Tabby and Tamara attempts                              |
| `20261225100000_order_customer_email`           | Nullable column                      | Yes                                                                                                 |
| `20261226130000_integrity_backstops`            | Triggers, `NOT VALID` constraints    | Yes, with one difference: a claim beyond the cap is refused with an error instead of being issued   |

`20261213224500` was edited after being applied (Decision 130). `migrate deploy` does not stop on the changed checksum. The original text cannot build a database from zero, because it indexes `wallet_topups` before that table exists.

## 7. Verification

| Check                                                     | Result                           |
| --------------------------------------------------------- | -------------------------------- |
| All 48 migrations from an empty database                  | Passed                           |
| `prisma migrate diff`, migrations against `schema.prisma` | No difference                    |
| `packages/db` integration                                 | 655 passed, 0 failed, 12 skipped |
| `packages/db` unit                                        | 61 passed                        |
| Payments, tracking and web integration                    | 77, 9 and 103 passed             |
| Web unit tests under `src/server`                         | 1,940 passed                     |
| `pnpm -r typecheck`, `pnpm lint`, `pnpm format:check`     | Passed                           |

The 12 skipped tests are in two files: 5 in `backup-production` and 7 in `backup-scripts`. They need `restic`, which is not installed here. The rest of the web unit tests, the build and the end-to-end tests were not run.

Not verified: production data of any kind, lock waits under production traffic, timings on the production server, the admin page in a browser, and an independent review of this work.

## 8. Findings and owner questions

| Id      | Severity | Finding                                                                                                                                                                                                                                            | State                             |
| ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| ENG-077 | P2       | Wallet and partner rules held only in application code                                                                                                                                                                                             | Fixed locally by `20261226130000` |
| ENG-071 | P1       | The accepted Yalla Start terms text can be edited in place while `terms_version` stays the same. The audit row does not keep the previous text either, so what a customer accepted cannot be proven. **Settle this before Yalla Start sales open** | Open, blocks opening sales        |
| ENG-072 | P3       | The admin panel cannot set `max_redemptions`; every offer it creates has no cap                                                                                                                                                                    | Open                              |
| ENG-073 | P2       | Rules B02 to B11 are not enforced by the database                                                                                                                                                                                                  | Waiting for the detection run     |
| ENG-074 | P3       | Abandoned-order recovery picks its batch without an order                                                                                                                                                                                          | Open, messaging area              |
| ENG-075 | P3       | The wallet ledger and order tables accept `TRUNCATE`. A guard breaks about 25 test files that reset with `TRUNCATE ... CASCADE`, so it needs a test-reset change first                                                                             | Open                              |

1. May staff or the member reissue a QR voucher that cannot be shown again? Reissuing cancels the old one. Today it is refused, and the old voucher stays valid.
2. Does changing access days require a new terms version? Today the new product version keeps the current one.
3. Must a shared-code offer always have a code?
