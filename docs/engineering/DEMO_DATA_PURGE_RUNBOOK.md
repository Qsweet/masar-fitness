# Demo data purge and product rename: operator runbook

Status: IMPLEMENTED and TESTED locally. Not reviewed, not deployed, never run on production.
Nothing here may run on production before an independent review and the owner's explicit order.

Tool: `deploy/demo-purge.mjs` (modules in `deploy/demo-purge/`). It runs inside the site container with
the container's own environment. It prints counts, order references, masked mobiles and product names.
It never prints the database address, a secret, a customer name, a full mobile or an email.

## 1. What the tool does

| Mode                  | Writes?                   | Purpose                                                              |
| --------------------- | ------------------------- | -------------------------------------------------------------------- |
| `inventory` (default) | No. READ ONLY transaction | Counts, order list, proof per order, verdict, the purge arguments    |
| `purge --dry-run`     | No. Always rolls back     | Does the whole purge, verifies it, prints the plan, rolls back       |
| `purge`               | Yes, one transaction      | Deletes demo orders and what hangs from them                         |
| `rename`              | Yes, one transaction      | Stored name of the digital product becomes «يلا ستارت» / Yalla Start |

Exit codes: `0` success, `2` wrong usage, `20` refused by a safety condition (nothing changed), `1` failed
(everything rolled back).

### How an order is proven demo

The proof comes from the markers the code itself writes. Anything else counts as real and blocks the
whole purge. There is no override flag.

| Proof                | Data that must hold                                                                                                       | Written by                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `preview`            | `paid_provider = preview`, payment id equals the order id, enrolment email ends in `@preview.invalid`, no payment attempt | `apps/web/src/server/online/purchase-actions.ts` `settlePreview` |
| `demo-seed`          | `paid_provider = demo_seed`, payment id `DEMO-SEED-PAY-001`, the fixed demo mobile, no payment attempt                    | `packages/db/prisma/seed-demo-member.ts`                         |
| `provider-test-mode` | The payment attempt that settled the order has `provider_mode = test`                                                     | `packages/payments/src/start.ts`                                 |
| `unpaid`             | Never paid, not open for payment any more, no live-mode attempt                                                           | Checkout that was abandoned, expired or cancelled                |

Blocks the purge: a refund row, a manual settlement by staff (`manual`), any payment attempt in live mode,
an order still open for payment, a paid order with none of the proofs above.

### Delete and keep

| Deleted (rows created at or before the cutoff)                                                                                    | Kept, untouched                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `orders`, `order_items`, `order_discounts`, `memberships`                                                                         | `clubs` (sales settings, including `membership_start_rule`), `staff_users` and sessions                   |
| `payment_attempts`, `payment_incidents`                                                                                           | `products`, `product_versions`, `product_benefits`, `product_addons`, `digital_offers` (no price changes) |
| `digital_enrollments` and its children (freezes, activity, delivery, proofs, measures, readiness, sets, hydration, support cases) | Content, slider, media, blog, people, showcase offers, tracking integrations                              |
| `order_tracking`, `tracking_outbox` rows of orders, `tracking_browser_purchases`, `order_receipts`                                | `audit_logs` (append-only; the history of the deleted orders stays, it holds no name or mobile)           |
| `customer_sessions` of deleted customers, `customer_otp_challenges`                                                               | `wallet_accounts`, `wallet_ledger_entries`, `wallet_topups` (append-only ledger)                          |
| `customers` with nothing left pointing at them                                                                                    | `partners`, partner offers, code pool, redemptions; `rate_limit_counters` (expire by themselves)          |
| `assessment_requests` only with `--delete-leads=N`                                                                                | `refunds`, `manual_payments` (a row in either blocks the purge)                                           |

A customer who owns a wallet, a partner redemption, a partner code, or (without `--delete-leads`) an
assessment request is kept as is; inventory marks them `KEPT by purge`.

Archived, not deleted, with the same meaning as the admin buttons and an audit row each: the seeded add-on
`demo-addon` («إضافة تجريبية») and the seeded coupons `DEMO10` and `DEMOONCE`. They are matched by slug or
code **and** seeded name together. No version and no price is touched.

The order number sequence `order_reference_seq` is not reset. See section 4.

### Delete guards

The database forbids deleting these rows: `orders`, `order_items`, `order_discounts`, `memberships`,
`payment_attempts`, `payment_incidents`, `customers`, `assessment_requests` and the digital enrolment
tables each carry a trigger that rejects `DELETE` (migrations `20261125090100_commerce`,
`20261125150000_payments`, `20261211090000_digital_programs`, `20261224120000_digital_enrollment_freezes`).
There is no way to delete a demo order without suspending them. This is an owner decision, not a detail:
`purge` refuses without `--suspend-delete-guards=yes` (section 4, decision 1).

With that flag the tool disables exactly the named trigger of one table, deletes, and enables it again,
all inside the one transaction (`ALTER TABLE ... DISABLE TRIGGER` is transactional). No other session
ever sees a disabled trigger, and a failure restores them with the rollback. Before commit the tool
compares the state of every trigger in the schema with the state before.

Never suspended and never deleted from, checked in code on every run: `audit_logs`, `wallet_accounts`,
`wallet_ledger_entries`, `wallet_topups`, `refunds`, `manual_payments`.

### Refusal conditions of `purge`

1. `--expect-orders` is missing or differs from the number of orders in the database.
2. `--cutoff` is missing, not a full UTC timestamp, or in the future.
3. Any order, customer or assessment request is newer than the cutoff.
4. `--backup-verified=yes` is missing, or the backup record (`last-success.json` in `BACKUP_STATUS_DIR`)
   is missing, failed, or older than 6 hours.
5. `--suspend-delete-guards=yes` is missing.
6. Any order is not provably demo (table above).
7. `--delete-leads=N` differs from the number of assessment requests.
8. A table this tool does not know references a table it deletes from (schema newer than the tool).
9. Lock not obtained in 15 seconds, for example a checkout in flight (exit 1; run again).

It commits only if every delete count equals the plan, every table's remaining count equals
before minus planned, every other table in the schema has exactly the row count it had (the audit log
grows only by the archive rows), and every trigger is enabled. Otherwise it rolls back.

## 2. Commands for the owner (hosting panel terminal, as root)

Never run `docker compose down -v` and never run `docker volume prune`. Both destroy the database and
the uploaded images.

Each command prints counts and flags only. Paste the output back as a screenshot.

### Step 0: confirm the tool is in the running site

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app sh -c 'test -f deploy/demo-purge.mjs && echo tool-present'
```

If it does not print `tool-present`, the release that contains the tool is not deployed yet. Stop.

### Step 1: backup, then prove it restores

```bash
/opt/masar/deploy/backup/backup.sh run
```

Ends with «تمت النسخة الاحتياطية». Then the restore drill, which restores into a side database, compares
the row count of every table, and deletes the side copy. It does not touch the site:

```bash
/opt/masar/deploy/backup/restore.sh
```

Ends with a line starting «نجح التحقق». Then list the snapshots and keep the first 8 characters of the
newest id in a note. It is the id to restore from in step 6:

```bash
/opt/masar/deploy/backup/backup.sh snapshots
```

The purge must run within 6 hours of the backup. After that it refuses until a new backup is taken.

### Step 2: inventory (read-only)

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs inventory
```

Send the whole output to engineering. Continue only if the verdict says `PURGE-ELIGIBLE` and engineering
confirms the list. If it says `DO NOT PURGE`, stop.

The last lines give the exact arguments for the next steps, for example
`--expect-orders=35 --cutoff=2026-12-26T09:15:02.118Z`.

### Step 3: dry run (changes nothing)

Replace `N` and `T` with the two values printed by inventory:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs purge --expect-orders=N --cutoff=T --backup-verified=yes --suspend-delete-guards=yes --dry-run
```

It must end with `DRY RUN, rolled back, nothing changed (verified: every count matches the plan)`.
Send the table to engineering.

### Step 4: purge

Run it at a quiet moment. While it runs (seconds) no order can be created; a checkout submitted in that
instant waits or has to be retried. The same command without `--dry-run`:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs purge --expect-orders=N --cutoff=T --backup-verified=yes --suspend-delete-guards=yes
```

It must end with `COMMITTED (verified: every count matches the plan)`. `REFUSED` or `FAILED` means nothing
changed.

### Step 5: rename the digital product, then verify

Inventory prints `rename command: rename --expect-products=K`. Dry run first, then the real one:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs rename --expect-products=K --dry-run
```

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs rename --expect-products=K
```

Verify with a second inventory:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs inventory
```

Expected: `orders 0`, `paid orders: 0`, `rename command: rename --expect-products=0`, the demo add-on and
both demo coupons `archived`, staff and club settings as before. In the admin panel: overview shows no
revenue and no plan sales, the audit log shows `demo_data_purged`.

### Step 6: if anything looks wrong, restore

This puts the database and the images back as they were at the backup of step 1. The site stops for the
duration. It asks for two typed confirmations and keeps the replaced database under another name:

```bash
/opt/masar/deploy/backup/restore.sh --production --snapshot XXXXXXXX
```

`XXXXXXXX` is the snapshot id noted in step 1. Details: `docs/BACKUP.md` §6.2 and §6.3.

## 3. Facts the design rests on

- Verified on a scratch database seeded with the real demo seed (`seed-demo.ts`, `seed-demo-member.ts`):
  the seeded member's order is the one on «12 شهرًا + شهران مجانًا» and is proven by the `demo-seed` marker.
- No invoice table and no invoice counter exist. `order_receipts` is a delivery queue, not a numbering. The only sequence is `order_reference_seq`
  (`MSR-0001000` upward), an order reference (migration `20261125090100_commerce`).
- A demo order is distinguishable from a real one by data only through the markers in section 1. A manual
  settlement is not distinguishable.
- `wallet_topups` has no test or live column. A settled top-up by a real provider cannot be proven demo.
- The admin panel cannot rename a digital product: `lockEditableProduct` in
  `packages/db/src/catalog-admin/write-product.ts` refuses every kind except membership and add-on.
- «المبيعات حسب الاشتراك» in the admin overview shows the name stored on the latest order line
  (`packages/db/src/staff/overview-period.ts`), not the product name. The old name disappears from it when
  the demo orders go, and new orders copy the renamed product. No admin code changes.
- The storefront masks the old name with `sanitizeProgramName`
  (`apps/web/src/features/online/online-display.ts`). After the rename the mask no longer fires.

## 4. Decisions for the owner before the purge

1. **Suspending the delete guards.** The schema was built so that orders, customers and memberships can
   never be deleted. Engineering recommends (a); it needs the owner's explicit yes and the independent
   review. Options:
   - (a) This tool: suspend the named guards inside one transaction, delete, restore, verify. History in
     `audit_logs` stays and will mention order ids that no longer exist.
   - (b) Delete nothing: demo orders stay in the admin lists and in the revenue figures for good.
   - (c) A new empty database with staff, settings, catalog, content and articles copied over. No guard
     is touched and numbering starts clean, but copying configuration by hand is the larger risk, and
     the tool for it does not exist.
2. **Displayed name.** Today the storefront shows «يلا ستارت — Yalla Start» (the mask). The rename stores
   Arabic «يلا ستارت» and English «Yalla Start», the pair the brand dictionary and the preview seed use.
   After it the storefront heading reads «يلا ستارت». Confirm this wording, or ask for the long form.
3. **Order numbers.** They continue after the gap (first real order is not `MSR-0001000`). Restarting the
   sequence would reuse references that remain in the audit log. Recommended: keep the gap.
4. **Wallets.** Any wallet, ledger entry or top-up stays, with its owner. A preview top-up leaves a balance
   that can buy a real product. If inventory shows a balance, decide before opening sales.
5. **Leads.** Assessment requests stay unless `--delete-leads=N` is added.
6. **Seeded plans and prices.** `three-months`, `six-months`, `one-year` carry the provisional prices from
   the seed. They are kept and never changed here. Confirm them in the admin panel.
7. **Preview reviewer account.** If inventory shows a `preview reviewer` staff account, it is kept: the
   digital offer needs an active approver. Decide separately.
8. **Audit history.** Audit rows of the deleted orders stay (append-only, never touched).
9. **If inventory says `DO NOT PURGE`.** A manual settlement, a refund, a live-mode attempt or a paid
   order without a demo marker cannot be proven demo from data, and the tool has no override. The owner
   then says, order by order, what each one was, and engineering proposes a separate reviewed change.

## 5. Not in this tool

- Historical documents that still say «عزم»/AZM are not rewritten: `docs/online-subscriptions/AZM-PRD.md`,
  `docs/online-subscriptions/azm-review.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`, and in
  `docs/engineering/`: `SPRINT_0_HARDENING_ADR.md`, `SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md`,
  `SPRINT_2_AZM_PORTAL_ADR.md`, `WAVE_1_PAYMENT_SECURITY_ADR.md`, `WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md`,
  `MASAR_PARTNER_STORE_ADR.md`, `WALLET_AND_CUSTOMER_OTP_ADR.md`.
- Comments in two applied migrations (`20261213090000_digital_hydration_and_cases`,
  `20261215090000_sprint0_db_hardening`) say «عزم». An applied migration is never edited.
- The internal code `active_azm_member` (partner eligibility, in a CHECK constraint) is an identifier, not
  a displayed name. Its labels already say «يلا ستارت».
- Text inside articles, CMS entries or program content is reported by inventory and never edited.
