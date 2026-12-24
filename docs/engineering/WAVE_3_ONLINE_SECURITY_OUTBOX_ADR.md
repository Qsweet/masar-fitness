# ADR-006 — Wave 3: Unified AZM Enrollment Domain Rule, `/online` Test Coverage, Log PII Scrubbing, Moyasar Host Allowlist & Digital Delivery Outbox (`v2.6.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Release Version:** `v2.6.0`  
> **Date:** `2026-12-02`  
> **Governance Pack:** `.agents/` (`software-architect` · `payment-engineer` · `application-security-reviewer` · `quality-reviewer` · `code-engineer`)  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Related ADRs:** [ADR-001](./SPRINT_0_HARDENING_ADR.md) · [ADR-002](./SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md) · [ADR-003](./SPRINT_2_AZM_PORTAL_ADR.md) · [ADR-004](./WAVE_1_PAYMENT_SECURITY_ADR.md) · [ADR-005](./WAVE_2_CONCURRENCY_DB_OPS_ADR.md)

---

## 1. Decisions & Implementation Ledger

### 1.1 Single Canonical AZM Enrollment Active Rule (`ARCH-W3-01`)

- **Files:** `packages/domain/src/online/enrollment-state.ts`, `enrollment-state.test.ts`, `packages/domain/src/index.ts`, `apps/web/src/server/online/auth.ts`, `apps/web/src/features/online/store.tsx`
- **Fix:** Centralized `DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES` and `isDigitalEnrollmentActive()` in `@masar/domain` with full unit coverage, eliminating status-set divergence across `auth.ts` and `store.tsx`.

### 1.2 Automated `/online` Security & Crypto Test Suites + Vault Alerting (`QA-W3-02`)

- **Files:** `apps/web/src/server/online/vault.ts`, `vault.test.ts`, `config.test.ts`
- **Fix:** Added regression tests covering AES-256-GCM + AAD encryption/tamper rejection, legacy plaintext compatibility, `enc:v1:` decryption failure warning (zero plaintext/ciphertext logged via `process.stderr.write`), and `onlinePreview()` fail-closed behavior when `ONLINE_SALES_ENABLED=yes`.

### 1.3 Non-Prisma Log PII/Secret Redaction & Moyasar Redirect Host Allowlist (`SEC-W3-03`)

- **Files:** `apps/web/src/server/log-entry.ts`, `packages/payments/src/moyasar/adapter.ts`
- **Fix:**
  1. Added `scrubSensitiveText()` in `log-entry.ts` redacting Saudi mobile numbers, `sk_test_`/`sk_live_` keys, and 40+ char bearer tokens inside non-Prisma `error.message`/`error.stack`.
  2. Upgraded `isHttpsUrl()` to `isTrustedHostedUrl()` in `moyasar/adapter.ts`, validating `https:` AND hostname allowlist (`moyasar.com`, `*.moyasar.com`, or configured `MOYASAR_HOSTED_PAGE_ORIGIN`).

### 1.4 Real Idempotent Digital Delivery Outbox Dispatcher (`OPS-W3-04`)

- **Files:** `packages/db/prisma/dispatch-digital-delivery.ts`, `packages/db/package.json`
- **Fix:** Upgraded `dispatch-digital-delivery.ts` from a dry-run stub into a real outbox dispatcher (`pending → sending → received | review`) with `FOR UPDATE SKIP LOCKED`, `Idempotency-Key`, 10s request timeout, and `external_ref` persistence for `activation`, `nadaro`, and `daftra` connectors when configured, plus `"digital:dispatch"` script in `packages/db/package.json`.

---

## 2. Verification Proof (`v2.6.0`)

- **`ESLint --max-warnings 0`** across `@masar/domain`, `@masar/payments`, `@masar/web` → **0 errors, 0 warnings**.
- **`@masar/domain` Vitest** → **1,208 / 1,208 passed** (86 files).
- **`@masar/payments` Vitest** → **118 / 118 passed** (6 files).
- **`@masar/web` Vitest** (`vault`, `config`, `log-entry`, `account/actions`, `guard-coverage`, `content-consumers`) → **971 / 971 passed**.
- **Production `next build`** → **Compiled & typechecked cleanly (`29/29` static pages, exit 0)**.
