# Database Overview (Phase Zero discovery)

**Baseline:** repo `masar-fitness`, branch `claude/engineering-audit-v1`, commit `6c75049`.
**Scope:** PostgreSQL 16 schema behind MastersWay (club) and Yalla Start (digital programme under `/online`).
**Method:** static read of `packages/db/prisma/schema.prisma` and `packages/db/prisma/migrations/`, the data-access code in `packages/db/src` and `apps/web/src/server`, plus read-only catalog queries (`pg_constraint`, `pg_trigger`, `pg_indexes`, `information_schema`) against the local synthetic database `masar_final_test` (all 44 migrations applied). No production or staging database was touched. No test suite was run for this document; "test" evidence means the test file exists and asserts the behaviour.
**Prior work reused:** `docs/audit/DATABASE_REVIEW.md`, `docs/audit/PAYMENT_REVIEW.md`, `docs/audit/ENGINEERING_AUDIT.md` (finding ids `EA-nnn`, written at `3016e2a`). Where the code at `6c75049` differs from an audit status, this document says so.

Verdict vocabulary: **PASS** (enforced and evidenced), **PARTIAL** (enforced on some paths only), **FAIL** (not enforced, or defect present), **NOT VERIFIED** (could not be established here).

## 1. Model inventory

59 Prisma models, 16 enums, 60 tables in the database (59 + `_prisma_migrations`). 118 foreign keys, 58 user triggers.

| Domain                               | Count | Models (table)                                                                                                                                                                                     |
| ------------------------------------ | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenancy                              |     1 | `Club` (`clubs`)                                                                                                                                                                                   |
| Staff identity                       |     3 | `StaffUser`, `StaffSession`, `StaffRecoveryCode`                                                                                                                                                   |
| Customers and customer auth (OTP)    |     3 | `Customer`, `CustomerOtpChallenge`, `CustomerSession`                                                                                                                                              |
| Catalogue / plans                    |     4 | `Product`, `ProductVersion`, `ProductBenefit`, `ProductAddon`                                                                                                                                      |
| Promotions, coupons, showcase offers |     3 | `Promotion` (coupon when `code` is set, automatic offer when null), `PromotionProduct`, `ShowcaseOffer`                                                                                            |
| Orders                               |     4 | `Order`, `OrderItem`, `OrderDiscount` (the coupon redemption record), `AssessmentRequest` (lead, not a purchase)                                                                                   |
| Memberships                          |     1 | `Membership`                                                                                                                                                                                       |
| Payments                             |     4 | `PaymentAttempt`, `PaymentIncident`, `ManualPayment`, `Refund` (model only, no writer)                                                                                                             |
| Wallet                               |     3 | `WalletAccount`, `WalletLedgerEntry`, `WalletTopup`                                                                                                                                                |
| Digital programme (Yalla Start)      |    10 | `DigitalOffer`, `DigitalEnrollment`, `DigitalAuthProof`, `DigitalActivity`, `DigitalMeasure`, `DigitalDelivery`, `DigitalReadiness`, `DigitalWorkoutSet`, `DigitalHydration`, `DigitalSupportCase` |
| Partners (member perks "store")      |     4 | `Partner`, `PartnerOffer`, `PartnerCodePool`, `PartnerRedemption`                                                                                                                                  |
| Content / CMS                        |     6 | `ContentRelease`, `ContentDraftEntry`, `MediaAsset`, `ContentSlide`, `ContentSliderSettings`, `ContentReleaseMedia`                                                                                |
| Blog                                 |     8 | `Person`, `BlogArticle`, `BlogArticleVersion`, `BlogReference`, `BlogVersionMedia`, `ArticleReview`, `ContentGenerationRun`, `ContentGenerationSettings`                                           |
| Tracking / marketing attribution     |     4 | `TrackingIntegration`, `OrderTracking`, `TrackingOutbox`, `TrackingBrowserPurchase`                                                                                                                |
| Audit                                |     1 | `AuditLog`                                                                                                                                                                                         |

Things that do **not** exist as tables:

- **Inventory / stock.** No quantity column anywhere. `OrderItem` is "one unit, no quantity" (`schema.prisma:392`). The only finite stock is `partner_code_pool` (unique partner codes) and promotion/partner redemption caps.
- **Physical-product store.** `/store` is a partner-perks catalogue (`apps/web/src/server/store/actions.ts`), not a product shop.
- **Messaging log.** OTP and receipts go through a webhook transport (`apps/web/src/server/messaging/transport.ts`); only OTP challenges are persisted. Receipt sends are recorded as `audit_logs` rows.
- **Provider event store.** `provider_events` / `payment_transactions` are deferred (decision 52).
- **Membership freeze records.** No table or column records a freeze period (see `BUSINESS_WORKFLOWS.md` §13).
- **CRM tables.** The CRM is a separate system (decision 1, `CLAUDE.md`).

## 2. ERD: commerce core

```mermaid
erDiagram
  CLUB ||--o{ CUSTOMER : "club_id"
  CLUB ||--o{ ORDER : "club_id"
  CUSTOMER ||--o{ ORDER : "customer_id"
  ORDER ||--|{ ORDER_ITEM : "order_id (insert-only)"
  ORDER ||--o{ ORDER_DISCOUNT : "order_id + customer_id"
  PROMOTION ||--o{ ORDER_DISCOUNT : "promotion_id"
  PRODUCT ||--o{ PRODUCT_VERSION : "product_id"
  PRODUCT_VERSION ||--o{ ORDER_ITEM : "id + price + currency + bonus (FK1), id + duration (FK2)"
  ORDER ||--o{ PAYMENT_ATTEMPT : "order_id"
  PAYMENT_ATTEMPT ||--o{ PAYMENT_INCIDENT : "attempt_id (nullable)"
  ORDER ||--o{ PAYMENT_INCIDENT : "order_id"
  ORDER ||--o| MANUAL_PAYMENT : "order_id UNIQUE"
  ORDER ||--o{ REFUND : "order_id (no writer)"
  ORDER ||--o| MEMBERSHIP : "order_id UNIQUE + paid_at (FK6)"
  ORDER_ITEM ||--o| MEMBERSHIP : "order_item_id UNIQUE (FK5)"
  CUSTOMER ||--o{ MEMBERSHIP : "customer_id"
  CUSTOMER ||--o| WALLET_ACCOUNT : "customer_id UNIQUE"
  WALLET_ACCOUNT ||--o{ WALLET_LEDGER_ENTRY : "wallet_id (append-only)"
  WALLET_ACCOUNT ||--o{ WALLET_TOPUP : "wallet_id"

  ORDER {
    uuid id PK
    text reference UK "MSR-0000001 sequence"
    text public_token UK "43 chars"
    uuid idempotency_key UK
    order_status status
    int total_minor "halalas"
    int vat_minor
    text paid_provider "UNIQUE with paid_provider_payment_id"
    timestamptz paid_at
    timestamptz expires_at
  }
  ORDER_ITEM {
    uuid id PK
    smallint position "UNIQUE per order"
    product_kind kind
    text name_ar "snapshot"
    jsonb benefits "snapshot"
    int list_price_minor
    int total_minor
    int vat_minor
  }
  PAYMENT_ATTEMPT {
    uuid id PK
    text provider "UNIQUE with provider_session_id and provider_payment_id"
    payment_attempt_status status
    int amount_minor
    timestamptz deadline_at
    timestamptz settled_at "written once"
  }
  MEMBERSHIP {
    uuid id PK
    membership_status status
    date starts_on
    date ends_on "exclusive bound"
    int paid_months
    int bonus_months
  }
  WALLET_LEDGER_ENTRY {
    uuid id PK
    text entry_kind
    int amount_minor
    int balance_after_minor
    text idempotency_key UK
  }
```

Note: wallet payment of an order writes no `payment_attempts` row. It is linked to the order only by `orders.paid_provider = 'masar_wallet'`, `orders.paid_provider_payment_id = 'wallet:<orderId>'` and the ledger entry key `wallet-order:<orderId>` (`apps/web/src/server/wallet/pay-order.ts:104-121`). Tabby and Tamara also write no `payment_attempts` row (EA-003, decision 134).

## 3. ERD: Yalla Start digital domain

```mermaid
erDiagram
  PRODUCT ||--o{ PRODUCT_VERSION : "kind = digital_program"
  PRODUCT_VERSION ||--o| DIGITAL_OFFER : "version_id PK"
  STAFF_USER ||--o{ DIGITAL_OFFER : "approved_by_id"
  ORDER ||--o| DIGITAL_ENROLLMENT : "order_id PK"
  ORDER_ITEM ||--o| DIGITAL_ENROLLMENT : "order_id + version_id"
  DIGITAL_OFFER ||--o{ DIGITAL_ENROLLMENT : "version_id"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_AUTH_PROOF : "CASCADE"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_ACTIVITY : "RESTRICT"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_DELIVERY : "RESTRICT"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_MEASURE : "CASCADE"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_READINESS : "CASCADE"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_WORKOUT_SET : "CASCADE"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_HYDRATION : "CASCADE"
  DIGITAL_ENROLLMENT ||--o{ DIGITAL_SUPPORT_CASE : "CASCADE"

  DIGITAL_OFFER {
    uuid version_id PK
    smallint access_days "immutable (trigger)"
    text terms_version "immutable"
    jsonb content
    timestamptz approved_at
  }
  DIGITAL_ENROLLMENT {
    uuid order_id PK
    text email
    timestamptz terms_accepted_at "= order.created_at"
    timestamptz granted_at "= order.paid_at"
    timestamptz expires_at "= paid_at + access_days x 24h, immutable once granted"
    jsonb profile "application-encrypted string (online/vault.ts), survey answers and extended profile"
    int profile_revision "optimistic lock"
    timestamptz survey_completed_at
  }
  DIGITAL_AUTH_PROOF {
    char64 digest PK
    text purpose "claim or session"
    timestamptz expires_at
    timestamptz consumed_at
  }
  DIGITAL_DELIVERY {
    uuid order_id PK
    text target PK "nadaro, daftra, activation"
    text state "pending, sending, received, review"
  }
```

The enrolment is keyed by **order**, not by customer. A renewal is a new order and therefore a new, unrelated enrolment with its own profile and history (EA-027).

## 4. Integrity assessment

| #   | Requirement                                                  | Verdict     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Money as integer minor units everywhere                      | **PASS**    | Every money column is `Int` (`*_minor`, `*_bps`). Catalog query: zero `numeric`/`real`/`double precision` columns in the public schema. Decisions 6 and 28. Domain guard `money()` (`packages/domain/src/money.ts`). VAT formula is a CHECK (`order_items_vat_formula`), totals balance by CHECK (`orders_total_balanced`, `order_items_total_balanced`) and by the deferred constraint trigger `orders_assert_totals`. BNPL amounts are parsed from text to halalas (decision 134-4). Display-only division by 100 exists in message text (`order-receipt.ts:8-11`), not in any calculation.                                                                                                                                                                                                                                                                                                                          |
| 2   | Unique order identifiers                                     | **PASS**    | `orders.reference` UNIQUE from sequence `order_reference_seq` + CHECK `orders_reference_shape`; `public_token` UNIQUE (CHECK length 43); `idempotency_key` UNIQUE with request fingerprint. Test: `packages/db/src/commerce-concurrency.integration.test.ts` (20 concurrent calls, one order).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 3   | Payment events cannot create duplicate orders or settlements | **PARTIAL** | Enforced: `UNIQUE(paid_provider, paid_provider_payment_id)` on `orders`; `UNIQUE(provider, provider_session_id)` and `UNIQUE(provider, provider_payment_id)` on `payment_attempts` and `wallet_topups`; `memberships.order_id` UNIQUE; `wallet_ledger_entries.idempotency_key` UNIQUE; `manual_payments.order_id` UNIQUE and `UNIQUE(club_id, reference_key)`; one settlement path (`settleInTransaction`, guarded by `packages/db/src/settle-single-path.test.ts`). Tests: `commerce-mark-paid`, `payments-settle`, `commerce-concurrency` integration tests, `apps/web/e2e/payments.spec.ts`. Gaps: Tabby/Tamara have no attempt row, so wallet payment cannot see an open BNPL session (EA-095, double collection possible); receipt de-duplication is check-then-send (EA-106); wallet top-up credit and status update are two statements, protected only by the ledger key (`wallet-topup-settlement.ts:88-107`). |
| 4   | Membership activation consistency                            | **PARTIAL** | Activation is inside the settlement transaction, once per order (`membership-write.ts:61-98`); trigger `memberships_guard` checks the snapshot on insert; FK6 ties the membership to a paid order; customer row lock serialises overlapping purchases. Gap: a membership created `scheduled` (renewal while another is live, or `on_first_visit`) is never activated by any code (EA-046; confirmed, the only `membership.update*` in the repo is in `prisma/seed-eval.ts`). No code writes `expired`, `frozen` or `cancelled`; expiry is derived at read time (`membership-state.ts:136-149`).                                                                                                                                                                                                                                                                                                                        |
| 5   | Inventory concurrency safety                                 | **PARTIAL** | No inventory exists. The finite resources that do exist are safe: coupon limits under `FOR UPDATE` on the promotion plus trigger `order_discounts_redemption_limit` (decision 30; test `commerce-concurrency` "ten customers, coupon limit 1"); partner cap under `FOR UPDATE` on the offer and unique codes with `FOR UPDATE SKIP LOCKED` (`packages/db/src/partners/store.ts:72-165`; test `partners/store.integration.test.ts`, 20 parallel claims, cap 3). The audit lists EA-048 as partially fixed; the cap part is fixed at this baseline, the lost-QR-token-on-replay part remains (`store.ts:135`, replay returns `qrToken: null`).                                                                                                                                                                                                                                                                           |
| 6   | Refund traceability                                          | **FAIL**    | `refunds` table, trigger `refunds_guard` and a domain state machine exist, but nothing writes a refund (`schema.prisma:498`, `refund-state.ts:5`, EA-045). No link from a wallet credit of kind `order_refund_credit` to an order is ever produced. A refund made in the provider dashboard is detected only as a `provider_reversed` incident during the settled-recheck window (`packages/domain/src/payments/verify.ts:128`), with no entitlement withdrawal.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 7   | Historical order price preservation                          | **PASS**    | `order_items` and `order_discounts` are insert-only (`forbid_mutation` triggers); item rows snapshot name, summary, benefits, duration, VAT rate and prices; `orders_guard_update` freezes every order column except status, `paid_*` and transition timestamps (decision 29); composite FK1/FK2 pin the item to the sold version, and `product_versions_guard` makes pricing columns immutable. Tests: `commerce-schema`, `commerce-guards`, `version-terms-immutable.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 8   | Time zone handling                                           | **PARTIAL** | Storage: 125 `timestamptz` columns, 4 `date` columns, zero `timestamp without time zone` (catalog query). Business days: membership start uses `clubs.timezone` (`membership-write.ts:50`, `plainDateInZone`), month arithmetic is clamped and tested (decision 36, `commerce-month-arithmetic.integration.test.ts`). Gaps: member account dates and remaining days use UTC slicing (`apps/web/src/server/account/lookup.ts:54-61`); store eligibility compares the `date` column `ends_on` to an instant (`store/eligibility.ts:36`); Yalla Start journey day is not computed in Riyadh time (EA-085); digital access is a fixed `access_days x 24h` from payment.                                                                                                                                                                                                                                                    |
| 9   | Customer data isolation between brands                       | **PARTIAL** | There is no brand column. MastersWay and Yalla Start share one `clubs` row, one `customers` row per phone, one wallet and one staff/permission set. Tenant isolation by `club_id` is applied in admin queries (`staff.clubId`), but public flows pick the club with `db.club.findFirst()` (`account/actions.ts:105,147`, `partner/actions.ts:108`, `store/queries.ts:53`). Health data is sealed per enrolment (`online/vault.ts`), yet the sales role can read it without a separate permission (EA-042). See §6.                                                                                                                                                                                                                                                                                                                                                                                                     |
| 10  | Auditability of critical changes                             | **PARTIAL** | `audit_logs` is append-only (`audit_logs_forbid_mutation`), with CHECKs on actor and entity type; settlement, rejection, fulfilment, membership creation, manual payment, cancellation, admin wallet credit and receipt send are audited inside or next to their transaction. Gaps: wallet ledger and wallet accounts block UPDATE/DELETE per row but not TRUNCATE (EA-082); digital enrolment profile edits, freeze requests and profile erasure write no audit row; payment-attempt transitions rely on the attempt row itself plus logs.                                                                                                                                                                                                                                                                                                                                                                            |
| 11  | FK coverage and ON DELETE behaviour                          | **PARTIAL** | 118 FKs; 110 are `RESTRICT`. Deletes are additionally blocked by triggers on `orders`, `customers`, `memberships`, `payment_attempts`, `payment_incidents`, `refunds`, `staff_users`. The 8 `CASCADE` FKs: `product_benefits`, `promotion_products`, and six digital child tables (`digital_auth_proofs`, `digital_measures`, `digital_readiness`, `digital_workout_sets`, `digital_hydration`, `digital_support_cases`). The cascade cannot fire in practice because trigger `digital_enrollment_integrity` forbids deleting an enrolment; member history is destroyed instead by the explicit `eraseProfile` action (`online/portal-actions.ts:142-161`), by design. Missing FK: `partner_code_pool.claimed_by_customer_id` (EA-082).                                                                                                                                                                                |
| 12  | Missing unique constraints / indexes on hot paths            | **PARTIAL** | Hot lookups are indexed (`orders(status, expires_at)`, `payment_attempts(status, deadline_at)`, `customer_otp(club_id, phone, created_at desc)`, `tracking_outbox(status, next_attempt_at)`, partial unique indexes `tracking_outbox_live_event_key` and `payment_incidents_null_attempt_unique_idx`). Gaps: no unique key prevents two receipts for one order (EA-106); no exclusion constraint against overlapping memberships (decision 35, deferred on purpose); a catalog query finds 34 FKs without a leading index (the earlier audit counted 28 with a different method; none measured as slow); no `statement_timeout` or `idle_in_transaction_session_timeout` on the pool (EA-081, `packages/db/src/client.ts`).                                                                                                                                                                                            |
| 13  | N+1 patterns actually found                                  | **PASS**    | Searched `apps/web/src/server`, `apps/web/src/app`, `packages/db/src`, `packages/payments/src`, `packages/tracking/src` for awaited queries inside loops. Found only bounded batch loops: the digital delivery worker updates rows one by one inside a batch of 20 (`packages/db/prisma/dispatch-digital-delivery.ts:70-74,86-95`), the reconcile job iterates a capped batch (`packages/payments/src/reconcile.ts:83-90`), and the account page checks at most 3 pending top-ups (`wallet-topup-settlement.ts:111-132`). List pages use `_count`, `groupBy` and `Promise.all` (`orders-admin/list-orders.ts:180-188`, `partners/admin.ts:37-71`). No request-path N+1 found. Query plans were not measured.                                                                                                                                                                                                           |
| 14  | Transaction boundaries on money paths                        | **PARTIAL** | Order creation, settlement, manual payment, wallet debit + settlement, admin wallet credit + audit, and coupon counting each run in one `READ COMMITTED` transaction with explicit row or advisory locks (`commerce/transaction.ts`, `commerce/locks.ts`). EA-001 (wallet debit committed when settlement was refused) is fixed at this baseline by a thrown rollback (`wallet/pay-order.ts:47-55,125-127`; test `pay-order.integration.test.ts`). Known trap: `inTransaction` commits when the callback returns `err` (by design, to keep rejection audits); a full review of every caller was not done (`DATABASE_REVIEW.md` §4). BNPL incident insert and settlement are separate statements; top-up credit and status flip are separate statements.                                                                                                                                                                |

## 5. Migration management

| Topic                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Count                   | 44 migration directories (`20261124175743_init_clubs` to `20261224110000_align_wallet_partner_defaults`). The earlier audit counted 41 at `3016e2a`; three were added in the audit batch.                                                                                                                                                                                                                                     |
| Naming                  | `YYYYMMDDHHMMSS_snake_case_topic`. Timestamps are synthetic ordering keys (dated late 2026), not wall-clock authoring times.                                                                                                                                                                                                                                                                                                  |
| Authoring               | Hand-written SQL for CHECKs, triggers and sequences that Prisma cannot express; structural SQL generated with `prisma migrate diff` (decision 34). A schema-drift test runs `migrate diff --exit-code` against a shadow database (`commerce-schema.integration.test.ts`).                                                                                                                                                     |
| Rule                    | "Every structural change is a new migration; an applied migration is never edited" (`CLAUDE.md`, `schema.prisma:1`).                                                                                                                                                                                                                                                                                                          |
| Documented exception    | Decision 130: three index statements were removed from the applied migration `20261213224500_add_hot_multitenant_indexes` because they referenced tables created later (EA-018, `migrate deploy` failed on an empty database). The indexes are recreated with `IF NOT EXISTS` in `20261224090000_late_table_hot_indexes`. The decision is recorded as awaiting owner approval and was not exercised on staging or production. |
| Forward-only / rollback | Forward-only. No down migrations. Recovery from a failed migration is `prisma migrate resolve --rolled-back <name>` then redeploy (`deploy/update.sh:102`, EA-019). Image rollback does not roll the schema back (EA-034, EA-070).                                                                                                                                                                                            |
| `lock_timeout` practice | Only 3 of 44 migrations set it: `20261223090000` uses `5s`; `20261224100000` and `20261224110000` use `60s` (decision 136, because the site is stopped while the container boots). There is no project-wide convention.                                                                                                                                                                                                       |
| How migrations run      | Inside container start: `deploy/start.sh` runs `pnpm --filter @masar/db migrate:deploy` before `next start`. A failed migration stops the new container (EA-019). `deploy/update.sh` takes a pre-migration backup when a migration is detected and `RESTIC_REPOSITORY` is set, and aborts the deploy if that backup fails (`update.sh:201-205`); with no repository configured the backup is skipped (EA-034).                |
| Environments            | The lab environment applies SQL without `_prisma_migrations` (EA-067), so `migrate deploy` on an existing database is not rehearsed before production. EA-104 reports four migrations pending on production at audit time; the production migration table was not inspected here.                                                                                                                                             |
| Backup mechanism        | restic, client-side encrypted, image pinned by digest (decision 80); nightly `pg_dump` plus slider media to S3-compatible storage (`docs/BACKUP.md` §3); each dump is verified with `pg_restore` and row counts before upload.                                                                                                                                                                                                |
| Restore tested?         | Locally yes: `packages/db/src/backup-scripts.integration.test.ts` runs the real scripts (backup, side restore, production-style restore) and a manual compose trial is recorded for 2026-11-27 (`docs/BACKUP.md` §11). On the server: **not installed/verified** per the status line of `docs/BACKUP.md` ("not yet installed on the server"). Quarterly restore drill is a documented procedure (§6.4), with no recorded run. |
| Retention policies      | Backups: 14 daily, 8 weekly, 12 monthly (`docs/BACKUP.md` §4). Tracking identifiers: purged after 90 days by `tracking:purge` (decision 90, `packages/db/src/tracking/retention.ts`, daily timer). **Absent:** OTP challenges, customer sessions, expired digital auth proofs (only deleted on sign-out), audit logs, health profiles after access expiry (EA-028), server-side data copies (EA-102).                         |

## 6. Multi-brand data model

How a row is attributed today:

| Level   | Mechanism                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant  | `club_id` on 33 of 59 tables; the rest inherit it through a parent (order, wallet, partner, enrolment, version). Decision 7: the column exists "from the start, with no multi-tenant logic". One club row in practice.                            |
| Brand   | **No column.** A Yalla Start sale is an order whose primary item has `kind = 'digital_program'` and which has a `digital_enrollments` row; a MastersWay sale has `kind = 'membership'`. The split is also by route (`/online` vs the club pages). |
| Channel | `order_tracking.page_url`, first/last touch JSON and click ids, stamped at order creation (`stampOrderTracking`).                                                                                                                                 |

Risks:

| Risk                                                                                                                                                                                                                                                   | Evidence                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Public flows resolve the tenant with `club.findFirst()` (no ordering, no slug). A second club row would make OTP login, partner login and store queries bind to an arbitrary club.                                                                     | `account/actions.ts:105,147`, `partner/actions.ts:108`, `store/queries.ts:53`                       |
| Globally unique keys that are not scoped by club: `products.slug`, `staff_users.email`, `orders.reference`, `wallet_accounts.customer_id`. Fine for one club, a blocker for a second tenant.                                                           | `schema.prisma` (`Product`, `StaffUser`, `Order`, `WalletAccount`)                                  |
| Brand reporting depends on joining to item kind. Revenue views keyed on `orders(club_id, paid_at)` mix both brands unless they filter by kind.                                                                                                         | index `orders(club_id, paid_at)`; no brand column                                                   |
| Wrong brand in customer messages: the payment receipt always says "Masar Al-Abtal" and links to the club order page, and it is also sent for Yalla Start orders (the `/online` status screen calls the same verification that dispatches the receipt). | `messaging/order-receipt.ts:22-27`, `features/online/store-payment.tsx:22`, `payments/verify.ts:22` |
| Shared wallet and shared customer: a balance topped up in one brand context pays orders of the other. No rule in `docs/DECISIONS.md` says whether that is intended.                                                                                    | `wallet/pay-order.ts`, `WalletAccount.customerId @unique`                                           |
| Partner tables carry tenant only through `partners.club_id`; a claim does not check that the customer and the offer belong to the same club.                                                                                                           | `packages/db/src/partners/store.ts:125-165`                                                         |
| The Yalla Start host serves every club page (EA-051) and post-payment sign-in breaks when the request host differs from `SITE_URL` (EA-021). These are routing issues, but they are what "brand separation" means to a visitor.                        | EA-021, EA-051                                                                                      |

## 7. Not determined

- Production and staging state: `_prisma_migrations`, row volumes, query plans, whether backups and timers are installed (owner-side checks are listed in `docs/audit/DATABASE_REVIEW.md` §8).
- Performance of the 34 unindexed FK columns and of `force-dynamic` public pages (EA-058): not measured.
- Whether every `inTransaction` caller that writes before a late `return err` is safe (only the wallet path was reviewed).
- Whether a shared wallet and shared customer across the two brands is an intended business rule.
