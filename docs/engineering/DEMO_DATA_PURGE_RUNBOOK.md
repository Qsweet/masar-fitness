# Demo data purge and product rename: operator runbook

Status: IMPLEMENTED and TESTED locally, revised after the independent adversarial review of 25 Dec.
Never run on production. Nothing here may run on production before the owner's explicit order.

Tool: `deploy/demo-purge.mjs` (modules in `deploy/demo-purge/`). It runs inside the site container with
the container's own environment. It prints counts, order references, masked mobiles and product names.
It never prints the database address, a secret, a customer name, a full mobile or an email.

## 1. What the tool does

| Mode                  | Writes?                   | Purpose                                                              |
| --------------------- | ------------------------- | -------------------------------------------------------------------- |
| `inventory` (default) | No. READ ONLY transaction | Counts, orders, wallets, proof per row, verdict, the purge arguments |
| `inventory --since=T` | No. READ ONLY transaction | The same, plus the rows that arrived after an earlier purge cutoff   |
| `purge --dry-run`     | No. Always rolls back     | Does the whole purge, verifies it, prints the plan, rolls back       |
| `purge`               | Yes, one transaction      | Deletes demo orders and what hangs from them, zeroes demo balances   |
| `rename`              | Yes, one transaction      | Stored name of the digital product becomes «يلا ستارت» / Yalla Start |

Exit codes: `0` success, `2` wrong usage (nothing changed), `20` refused by a safety condition (nothing
changed), `1` failed. Every ending is one line: `USAGE`, `REFUSED`, `BUSY` (site holds a lock, nothing
changed, try again), `FAILED, everything rolled back`, or `STATE UNKNOWN` (the connection dropped during
COMMIT: run inventory to see which state the database is in).

Flags without a value (`--dry-run`, `--backup-verified`, `--suspend-delete-guards`) are accepted bare or as
`=yes` only. Any other value, an unknown flag, or a repeated flag is a usage error. `--dry-run=true` does
not run anything.

### How an order is proven demo

The proof comes from the markers the code itself writes. Anything else counts as real and blocks the
whole purge. There is no override flag.

| Proof                | Data that must hold                                                                                                       | Written by                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `preview`            | `paid_provider = preview`, payment id equals the order id, enrolment email ends in `@preview.invalid`, no payment attempt | `apps/web/src/server/online/purchase-actions.ts` `settlePreview` |
| `demo-seed`          | `paid_provider = demo_seed`, payment id `DEMO-SEED-PAY-001`, the fixed demo mobile, no payment attempt                    | `packages/db/prisma/seed-demo-member.ts`                         |
| `provider-test-mode` | The payment attempt that settled the order has `provider_mode = test`                                                     | `packages/payments/src/start.ts`                                 |
| `preview-wallet`     | `paid_provider = masar_wallet`, payment id `wallet:<order>`, the debit is in the buyer's wallet, wallet funding is proven | `apps/web/src/server/wallet/pay-order.ts`                        |
| `unpaid`             | Never paid, not open for payment any more                                                                                 | Checkout that was abandoned, expired or cancelled                |

Blocks the purge, whatever else holds: a refund row; a manual settlement by staff; any payment attempt in
live mode; an order still open for payment; a payment incident that is open, or has no attempt, or whose
attempt is not in test mode (pay-later incidents are written with no attempt and no mode, and can mean
captured money); a paid order with none of the proofs above.

### Wallets

Wallet rows and ledger entries are never deleted and their guards are never suspended. A wallet's funding
is proven demo only if every credit is a preview top-up as `settlePreviewTopup` writes it: a
`topup_settled` entry pointing at a `wallet_topups` row with provider `preview`, settled, same amount, no
provider payment id. A top-up paid through Moyasar in TEST mode cannot be proven either and blocks the
purge: the top-up row does not record the mode. A staff credit, a refund credit, a top-up entry without such a row, or a pending or
settled top-up at any other provider blocks the purge like an unproven order (`wallet_topups` has no
test/live column, so nothing else can be proven).

A proven wallet with a balance is zeroed by one reversing ledger entry (`admin_adjustment`, negative,
balance after 0, reference `demo_purge`) plus an audit row `wallet.demo_balance_zeroed`. Inventory prints
`--expect-wallet-zeroing=<wallets>:<total halalas>`; purge refuses unless it matches exactly.

### Delete and keep

| Deleted (rows created at or before the cutoff)                                                                                    | Kept                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `orders`, `order_items`, `order_discounts`, `memberships`                                                                         | `clubs` (sales settings, including `membership_start_rule`), `staff_users` and sessions                   |
| `payment_attempts`, `payment_incidents`                                                                                           | `products`, `product_versions`, `product_benefits`, `product_addons`, `digital_offers` (no price changes) |
| `digital_enrollments` and its children (freezes, activity, delivery, proofs, measures, readiness, sets, hydration, support cases) | Content, slider, media, blog, people, showcase offers, tracking integrations                              |
| `order_tracking`, `tracking_outbox` rows of orders, `tracking_browser_purchases`, `order_receipts`                                | `audit_logs` (append-only; the history of the deleted orders stays, it holds no name or mobile)           |
| `assessment_requests`, and `lead_requests` (trial and contact requests) when that table exists                                    | `wallet_accounts`, `wallet_ledger_entries`, `wallet_topups` (append-only; balances zeroed, rows stay)     |
| `customer_otp_challenges` and `customer_sessions` (all, also for customers whose row remains)                                     | `partners`, partner offers, code pool, redemptions; `rate_limit_counters` (expire by themselves)          |
| `customers` with no wallet and no partner record                                                                                  | `refunds`, `manual_payments` (a row in either blocks the purge)                                           |

Unpaid abandoned pre-launch orders, and the name, mobile and email stored on them, are deleted too.

Customers and visitor requests carry no demo marker. They are deleted because they predate the launch,
and only by exact count: inventory lists customers in three groups (deleted with their orders, deleted
without any order, rows that remain) and prints `--expect-customers` and `--expect-leads`.

A customer row is a mobile number and nothing else. The row of a customer who owns a wallet or a partner
record remains, because what points at it is never deleted. See section 4, decision 4.

Archived, not deleted, with the same meaning as the admin buttons and an audit row each: the seeded add-on
`demo-addon` («إضافة تجريبية») and the seeded coupons `DEMO10` and `DEMOONCE`. They are matched by slug or
code **and** seeded name together. No version and no price is touched.

The order number sequence `order_reference_seq` is never reset (owner decision, 25 Dec).

### Delete guards

The database forbids deleting these rows: `orders`, `order_items`, `order_discounts`, `memberships`,
`payment_attempts`, `payment_incidents`, `customers`, `assessment_requests` and the digital enrolment
tables each carry a trigger that rejects `DELETE`. The owner approved (25 Dec) suspending them inside the
purge transaction only, for this tool's pre-launch run; nothing permanent is added to the database.
`purge` still refuses without `--suspend-delete-guards`.

The tool disables exactly the named trigger of one table, deletes, and enables it again, all inside the
one transaction (`ALTER TABLE ... DISABLE TRIGGER` is transactional). No other session ever sees a disabled
trigger, and a failure or a dropped connection restores them with the rollback. Before commit it compares
the state of every trigger with the state before; after commit it checks on a new connection that every
trigger is enabled. Inventory lists any trigger that is not enabled and then recommends no purge.

Never suspended and never deleted from, checked in code on every run: `audit_logs`, `wallet_accounts`,
`wallet_ledger_entries`, `wallet_topups`, `refunds`, `manual_payments`.

### Locking

Purge takes `EXCLUSIVE` table locks, `orders` first, then `customers`, then the rest in a fixed order.
Pages keep reading; every write and every `SELECT ... FOR UPDATE` on those tables waits. The lock wait is
0.8 seconds, shorter than PostgreSQL's deadlock check, so if the site holds a lock the tool backs off with
`BUSY` instead of making a customer's request fail.

### Refusal conditions of `purge`

1. `--expect-orders`, `--expect-customers`, `--expect-leads` or `--expect-wallet-zeroing` differs from
   what the database holds at that moment.
2. `--cutoff` is in the future, or any order, customer, customer session, visitor request, wallet,
   top-up or ledger entry is newer than it.
3. `--backup-verified` is missing; or, in the container, `last-success.json` is missing, failed or older
   than 6 hours; or `last-drill.json` does not record a successful restore drill of that same snapshot
   with tables and rows counted (written by `restore.sh`: proof the dump restores, not only that it exists).
4. `--suspend-delete-guards` is missing.
5. Sales are open in the container (`CHECKOUT_ENABLED=true`, `ONLINE_SALES_ENABLED=yes` or
   `ONLINE_PREVIEW=yes`), or `SEED_DEMO_DATA=yes` is set (`rename` refuses on the seed flag too).
6. Any order or any wallet is not provably demo.
7. Any trigger in the schema is not enabled.
8. A table this tool does not know references a table it deletes from (schema newer than the tool).

It commits only if every delete count equals the plan, every table in the plan holds exactly before minus
planned, the ledger grew by exactly the zeroing entries, no demo balance is left, no other table lost a
row, and every trigger is enabled. Otherwise it rolls back.

Tables the running site changes are judged by "never fewer rows" (a staff session, an audit row or a
rate-limit counter may appear during the purge). Not checked at all, because normal site work shrinks
them: `rate_limit_counters`, `partner_sessions`, `staff_recovery_codes`, `product_benefits`,
`product_addons`, `promotion_products`, `content_draft_entries`, `content_slides`.

## 2. Commands for the owner (hosting panel terminal, as root)

Never run `docker compose down -v` and never run `docker volume prune`. Both destroy the database and
the uploaded images.

Each command prints counts and flags only. Paste the output back as a screenshot.

### Step 0: confirm the tool is in the running site

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app sh -c 'grep -q since= deploy/demo-purge.mjs && echo tool-present'
```

If it does not print `tool-present`, the release that contains this version of the tool is not deployed
yet. Stop.

### Step 1: stop automatic updates, turn the demo seed off, close sales

Everything in this step stays as set until step 8.

**1a. Stop the automatic update timer**, so no deploy restarts the site in the middle:

```bash
systemctl stop masar-update.timer
```

```bash
systemctl is-active masar-update.timer
```

The second command must print `inactive`.

**1b. See the flags.** These lines are switches, not secrets; the command prints only them:

```bash
grep -E '^(SEED_DEMO_DATA|SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION|CHECKOUT_ENABLED|ONLINE_SALES_ENABLED|ONLINE_PREVIEW)=' /opt/masar/deploy/.env
```

Send the output to engineering and keep it: step 8 puts the sales lines back from it.

**1c. Keep a copy of the settings file:**

```bash
cp -p /opt/masar/deploy/.env /opt/masar/deploy/.env.before-purge
```

**1d. Turn the demo seed off.** With `SEED_DEMO_DATA=yes` the site seeds the demo add-on, coupons and
demo member again at every start once the database has no real rows, which is exactly its state after
the purge (`deploy/start.sh`, `deploy/db-check.mjs`). It stays off for good:

```bash
sed -i -E 's/^SEED_DEMO_DATA=.*/SEED_DEMO_DATA=/' /opt/masar/deploy/.env
```

```bash
sed -i -E 's/^SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION=.*/SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION=/' /opt/masar/deploy/.env
```

**1e. Close sales.** `CHECKOUT_ENABLED=true` opens the gym checkout, `ONLINE_SALES_ENABLED=yes` opens
Yalla Start sales, and `ONLINE_PREVIEW=yes` opens Yalla Start preview sales by itself:

```bash
sed -i -E 's/^CHECKOUT_ENABLED=.*/CHECKOUT_ENABLED=false/' /opt/masar/deploy/.env
```

```bash
sed -i -E 's/^ONLINE_SALES_ENABLED=.*/ONLINE_SALES_ENABLED=no/' /opt/masar/deploy/.env
```

```bash
sed -i -E 's/^ONLINE_PREVIEW=.*/ONLINE_PREVIEW=no/' /opt/masar/deploy/.env
```

**1f. Check, then restart the site container with the new values:**

```bash
grep -E '^(SEED_DEMO_DATA|SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION|CHECKOUT_ENABLED|ONLINE_SALES_ENABLED|ONLINE_PREVIEW)=' /opt/masar/deploy/.env
```

```bash
docker compose --project-name masar -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env up -d --no-build app
```

This restart command follows `docs/DEPLOYMENT.md` but has not been rehearsed on the server for a change of
these lines: engineering confirms it with the owner before the day. The check does not depend on it:
step 3 prints every one of these flags as the running site sees them, and purge and rename refuse while
the seed is on or any sale is open.

**What closing sales does not close.** Wallet top-ups, customer sign-in by code, and the trial, contact
and assessment forms stay open: none of them reads these flags. A real person can still top up a wallet
or leave a request during the work. So:

- purge refuses if any such row is newer than the cutoff (run inventory again), and
- before any restore, step 6 counts what arrived after the cutoff. A restore (step 7) puts the database
  back to the backup of step 2 and erases every row that arrived after it.

### Step 2: backup, then prove it restores

```bash
/opt/masar/deploy/backup/backup.sh run
```

Ends with «تمت النسخة الاحتياطية». Then the restore drill, which restores into a side database, compares
the row count of every table, and deletes the side copy. It does not touch the site:

```bash
/opt/masar/deploy/backup/restore.sh
```

Ends with a line starting «نجح التحقق». The purge reads the drill's record and refuses without it. Then
list the snapshots and keep the first 8 characters of the newest id in a note (for step 7):

```bash
/opt/masar/deploy/backup/backup.sh snapshots
```

The purge must run within 6 hours of the backup. After that it refuses until a new backup and drill.

### Step 3: inventory (read-only)

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs inventory
```

Send the whole output to engineering. Continue only if the verdict says `PURGE-ELIGIBLE`, the header shows
`SEED_DEMO_DATA=no` and no `SALES ARE OPEN` line, and engineering and the owner have confirmed the
three customer groups and the wallet list. If it says `DO NOT PURGE`, stop.

The last line gives the exact arguments for the next steps, for example
`--expect-orders=35 --expect-customers=31 --expect-leads=4 --expect-wallet-zeroing=2:40000 --cutoff=2026-12-26T09:15:02.118Z`.

### Step 4: dry run (changes nothing)

Replace `ARGS` with that whole line, exactly as printed:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs purge ARGS --backup-verified --suspend-delete-guards --dry-run
```

It must end with `DRY RUN, rolled back, nothing changed (verified: every count matches the plan)`.
Send the table to engineering.

### Step 5: purge

The same command without `--dry-run`:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs purge ARGS --backup-verified --suspend-delete-guards
```

It must end with `COMMITTED (verified: every count matches the plan; every trigger is enabled)`.
`REFUSED`, `USAGE`, `BUSY` or `FAILED` means nothing changed. `STATE UNKNOWN` means run step 3 and send it.

### Step 6: rename the digital product, then verify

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

Expected: `orders 0`, `paid orders: 0`, every wallet `balance already 0` or `never funded`,
`triggers not enabled: 0`, `rename command: rename --expect-products=0`, the demo add-on and both demo
coupons `archived`, staff and club settings as before, and purge arguments all zero. In the admin panel:
no revenue, no plan sales, and `demo_data_purged` in the audit log.

Then count what arrived after the purge. `T` is the `--cutoff` value used in step 5:

```bash
docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env exec -T app node deploy/demo-purge.mjs inventory --since=T
```

The section `rows newer than T` must end with `NOTHING NEW since the cutoff.` If it ends with
`NEW ROWS since the cutoff: N`, real people acted during the work (a top-up, a sign-in, a request): send
the output to engineering, and do **not** restore without the owner deciding what happens to those rows.

### Step 7: if anything looks wrong, restore (before step 8, and only after the count in step 6)

This puts the database and the images back as they were at the backup of step 2. The site stops for the
duration. It asks for two typed confirmations and keeps the replaced database under another name:

```bash
/opt/masar/deploy/backup/restore.sh --production --snapshot XXXXXXXX
```

`XXXXXXXX` is the snapshot id noted in step 2. Details: `docs/BACKUP.md` §6.2 and §6.3.

**Never restore this backup after sales have reopened:** it erases every real order and payment taken
since. From the first real order on, a mistake found in the purge is repaired forward, not by restore.

### Step 8: reopen sales and restart the automatic updates

Only after step 6 passed. Run only the lines for sales that were open in the output kept from step 1b.
`SEED_DEMO_DATA` stays off. `ONLINE_PREVIEW` is a preview switch, not a sales switch for a live site:
it is put back only on engineering's word.

Gym checkout:

```bash
sed -i -E 's/^CHECKOUT_ENABLED=.*/CHECKOUT_ENABLED=true/' /opt/masar/deploy/.env
```

```bash
grep -E '^CHECKOUT_ENABLED=' /opt/masar/deploy/.env
```

Yalla Start sales:

```bash
sed -i -E 's/^ONLINE_SALES_ENABLED=.*/ONLINE_SALES_ENABLED=yes/' /opt/masar/deploy/.env
```

```bash
grep -E '^ONLINE_SALES_ENABLED=' /opt/masar/deploy/.env
```

Restart the site container:

```bash
docker compose --project-name masar -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env up -d --no-build app
```

Start the automatic updates again and check:

```bash
systemctl start masar-update.timer
```

```bash
systemctl is-active masar-update.timer
```

The last command must print `active`.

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

## 4. Owner decisions

Decided on 25 Dec:

1. **Delete guards:** suspended inside the purge transaction only, for this one pre-launch run. No
   permanent bypass is added to the database.
2. **Stored name:** «يلا ستارت» (Arabic) and "Yalla Start" (English). The storefront heading shortens
   from the masked «يلا ستارت — Yalla Start» to the name in the page's language.
3. **Order numbers** continue after the gap; `order_reference_seq` is never reset.
4. **Nothing demo stays:** preview wallet balances are zeroed; trial, contact and assessment requests
   are deleted with the rest.

Still open:

5. **Shell customers.** After zeroing, the row of every customer who owns a wallet remains: one mobile
   number, the empty wallet, its ledger and its top-up rows. Their sign-in sessions are deleted. Inventory
   counts them («rows that REMAIN»). Deleting them needs the wallet guards suspended, which this tool
   never does. Replacing the mobile with a placeholder is **not possible today**: the constraint
   `customers_phone_shape` accepts only a valid Saudi mobile, so anonymising needs a migration and an
   owner decision. If nothing is done, a demo mobile stays in the database, and whoever signs in with it
   sees an empty wallet with its history. The owner decides after seeing the inventory.
6. **Seeded plans and prices.** `three-months`, `six-months`, `one-year` carry the provisional prices from
   the seed. They are kept and never changed here. Confirm them in the admin panel.
7. **Preview reviewer account.** If inventory shows a `preview reviewer` staff account, it is kept: the
   digital offer needs an active approver. Decide separately.
8. **If inventory says `DO NOT PURGE`.** A manual settlement, a refund, a live-mode attempt, a payment
   incident, unprovable wallet funding or a paid order without a demo marker cannot be proven demo from
   data, and the tool has no override. The owner then says, row by row, what each one was, and
   engineering proposes a separate reviewed change.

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
