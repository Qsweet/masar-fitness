# ADR-005 — Wave 2: Payment Lease Integrity, `23505` Race Handling, Migration #37 Indexes, Webhook Rate Limit & Systemd Timers (`v2.5.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Release Version:** `v2.5.0`  
> **Date:** `2026-12-02`  
> **Governance Pack:** `.agents/` (`database-engineer` · `payment-engineer` · `application-security-reviewer` · `quality-reviewer` · `code-engineer`)  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Related ADRs:** [ADR-001](./SPRINT_0_HARDENING_ADR.md) · [ADR-002](./SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md) · [ADR-003](./SPRINT_2_AZM_PORTAL_ADR.md) · [ADR-004](./WAVE_1_PAYMENT_SECURITY_ADR.md)

---

## 1. Decisions & Implementation Ledger

### 1.1 Payment Sync Lease Continuity & `23505` Unique-Race Guard (`DB-W2-01`)

- **Files:** `packages/db/src/payments/snapshot-plan.ts`, `packages/db/src/payments/apply-snapshot.ts`
- **Fix:**
  1. Preserved `sync_lease_until` across Step 2 (`markOrderPaid`) whenever `plan.payment !== null`, releasing `sync_lease_until = NULL` atomically inside Step 3 (`recordSettlement`) so a concurrent worker cannot jump in between Tx 1 and Tx 3 and record `'replayed'` instead of `'paid'`.
  2. Caught PostgreSQL `23505` (`isUniqueViolation`) on `payment_attempts_provider_provider_payment_id_key` inside `applyProviderSnapshot()`, returning a clean `DomainError("conflict", "payment.already_used")` instead of an unhandled 500 error.

### 1.2 Webhook Endpoint Rate Limiting (`SEC-W2-02`)

- **Files:** `apps/web/src/server/payments/throttle.ts`, `apps/web/src/server/payments/webhook.ts`
- **Fix:** Added `allowWebhookFromIp(ip)` (`120` requests per window per IP) to `handleWebhook()`, returning `429 Too Many Requests` on burst abuse before reading the body or emitting `payment.webhook_auth_failed` logs.

### 1.3 Schema Sync & Migration `#37` (`DB-W2-03`)

- **Files:** `packages/db/prisma/schema.prisma`, `packages/db/prisma/migrations/20261216090000_wave2_db_indexes/migration.sql`, `.github/workflows/ci.yml`
- **Fix:**
  1. Declared all 7 non-partial Sprint 0 indexes in `schema.prisma` to eliminate Prisma schema drift.
  2. Added **Migration `#37`** (`20261216090000_wave2_db_indexes`):
     - `order_items_product_version_idx` on `order_items(product_version_id)` (eliminates sequential scan inside `product_benefits_guard` trigger `T5b`).
     - `payment_attempts_reconcile_settled_idx` on `payment_attempts(provider, status, settled_at)` (keeps `listSettledForRecheck` O(log N)).
     - Partial unique index `payment_incidents_null_attempt_unique_idx` on `payment_incidents(order_id, kind) WHERE attempt_id IS NULL` (closes the PostgreSQL `NULLS DISTINCT` duplicate-incident trap).
  3. Added `pnpm --filter @masar/db migrate:status` verification step to `.github/workflows/ci.yml`.

### 1.4 Scheduled Production Workers (`OPS-W2-04`)

- **Files:** `deploy/payments/systemd/masar-payments-reconcile.{service,timer}`, `deploy/payments/systemd/masar-orders-expire.{service,timer}`
- **Fix:** Added ready-to-install systemd service/timer units mirroring `deploy/tracking/systemd/` for `payments:reconcile` (every 2 minutes) and `orders:expire` (every 5 minutes).

### 1.5 `/account` SEC-01 Regression Coverage (`QA-W2-05`)

- **File:** `apps/web/src/server/account/actions.test.ts`
- **Fix:** Added unit tests proving `lookupMemberAction` fails closed when `SITE_INDEXABLE=true` and rejects all non-demo mobile numbers in preview mode.

---

## 2. Verification Proof (`v2.5.0`)

- **`ESLint --max-warnings 0`** across `@masar/db` and `@masar/web` modified files → **0 errors, 0 warnings**.
- **`@masar/db` typecheck & `prisma generate`** → **0 errors**.
- **`Vitest`** (`webhook.test.ts`, `actions.test.ts`, `guard-coverage.test.ts`, `content-consumers.test.ts`) → **976 / 976 passed**.
- **Production `next build`** → **Compiled & typechecked cleanly (`29/29` static pages, exit 0)**.
