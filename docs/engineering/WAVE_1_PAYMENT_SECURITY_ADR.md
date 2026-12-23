# ADR-004 — Wave 1: Payment State Machine Hardening, PCI v4.0.1 Tracking Isolation & AZM Coupon Fix (`v2.4.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Release Version:** `v2.4.0`  
> **Date:** `2026-12-02`  
> **Governance Pack:** `.agents/` (`software-architect` · `database-engineer` · `payment-engineer` · `application-security-reviewer` · `quality-reviewer` · `code-engineer`)  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Related ADRs:** [ADR-001](./SPRINT_0_HARDENING_ADR.md) · [ADR-002](./SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md) · [ADR-003](./SPRINT_2_AZM_PORTAL_ADR.md)

---

## 1. Context

Following the read-only 5-specialist site-engineering audit (`SITE_ENGINEERING_PAYMENT_SECURITY_AUDIT_AR.md`), Wave 1 closes the highest-impact security, PCI DSS v4.0.1, payment state-machine, and AZM conversion blockers without altering any database schema or breaking existing API contracts.

---

## 2. Decisions & Implementation Ledger

### 2.1 PCI DSS v4.0.1 & Bearer-Token Tracking Isolation (`SEC-W1-01`)

- **Files:** `apps/web/src/proxy.ts`, `apps/web/src/proxy-tracking.test.ts`
- **Problem:** `trackingFor()` only excluded `/admin`, allowing third-party analytics/ad pixels (`TrackingRoot`) to execute on `/checkout/orders/[token]`, `/online/activate#<token>`, `/online/status`, `/online/today`, and `/account`, risking URL bearer-token exfiltration and violating PCI DSS v4.0.1 SAQ A script-integrity hygiene. Those routes also lacked explicit `Cache-Control: private, no-store` headers.
- **Fix:** Added `isSensitiveUserPath()` in `proxy.ts` to block third-party tracking CSP/tags and enforce `Cache-Control: private, no-store` + `X-Robots-Tag: noindex, nofollow` on `/checkout/orders/*`, `/checkout/demo-pay/*`, `/account`, and all non-public `/online/*` routes (preserving tracking on public `/online` and `/online/program/*`). Added 8 regression tests in `proxy-tracking.test.ts`.

### 2.2 Payment State Machine: `authorized` Dead-End & `refunded` Misclassification (`PAY-W1-02`)

- **Files:** `packages/domain/src/payments/verify.ts`, `packages/domain/src/payments/verify.test.ts`
- **Problem:**
  1. `decideUnpaid()` checked `attempt.status !== "pending"` before closing an attempt, trapping `authorized` attempts permanently live if Moyasar voided or closed the invoice without capture (blocking retry, cancel, manual settle, and expiry).
  2. An unsettled `captured` attempt whose provider payment was `refunded` incorrectly emitted `event: "void"`, contradicting `decideSettled()`.
- **Fix:** Extracted `decidePreCaptureTransition()`: emits `event: "void"` when `attempt.status === "authorized"` and no payment is in flight and the payment is reversed or the session is closed; emits `event: null` (incident only) for unsettled `captured` + `refunded`. Added regression tests in `verify.test.ts`.

### 2.3 AZM `/online` Coupon Re-Quoting & Minimum Invoice Guard (`AZM-W1-03`)

- **Files:** `apps/web/src/server/online/purchase-actions.ts`
- **Problem:** `buyOnline` passed the un-discounted `data.amount` alongside `couponCode` to `createOrder()`, causing every valid non-zero coupon to fail `draft.total.amountMinor !== quotedTotalMinor` (`cart.price_changed`). Orders under `100` halalas (1 SAR) were also rejected by Moyasar at payment time.
- **Fix:** Added `resolveQuotedTotal()` calling `quoteCart()` server-side when a coupon is supplied and enforcing `MIN_ONLINE_TOTAL_MINOR = 100` before `createOrder()`.

### 2.4 `/online/status` Rate Limiting & Club `membershipOnly` Guard (`ARCH-W1-04`)

- **Files:** `apps/web/src/features/online/store.tsx`, `apps/web/src/server/checkout/place-order.ts`
- **Fix:** Gated `verifyOrderPayment()` on `/online/status` with `allowPaymentCheck(await requestIp())` (matching `/checkout/orders/[token]/return`) and passed `membershipOnly: true` in `placeOrder()`.

---

## 3. Verification Proof (`v2.4.0`)

- **`ESLint --max-warnings 0`** across all modified files in `@masar/web` and `@masar/domain` → **0 errors, 0 warnings**.
- **`@masar/domain` unit tests (`Vitest`)** → **1,200 / 1,200 passed** (85 files, including 44 in `verify.test.ts`).
- **`@masar/web` security & AST guard tests (`Vitest`)** → **992 / 992 passed** (`proxy.test.ts`, `proxy-tracking.test.ts`, `guard-coverage.test.ts`, `content-consumers.test.ts`).
- **Production Next.js build (`pnpm --filter @masar/web build`)** → **Compiled & typechecked cleanly (`29/29` static pages, exit 0)**.
