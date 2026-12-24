# ADR-007 — Customer OTP Auth & Closed-Loop Wallet Ledger Foundation (`v2.7.0`)

> **Status:** Accepted & Shipped on `preview-v2` (Phase 1 + Phase 2 Foundation)  
> **Release Version:** `v2.7.0`  
> **Date:** `2026-12-02`  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Regulatory Scope:** Saudi Closed-Loop Store Credit (SAMA non-EMI) · ZATCA Multi-Purpose Voucher (VAT collected at purchase, not on top-up) · PDPL  
> **Related ADRs:** [ADR-001](./SPRINT_0_HARDENING_ADR.md) · [ADR-004](./WAVE_1_PAYMENT_SECURITY_ADR.md) · [ADR-005](./WAVE_2_CONCURRENCY_DB_OPS_ADR.md) · [ADR-006](./WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md)

---

## 1. Architectural Decisions

### 1.1 Closed-Loop Store Credit Policy (SAMA & ZATCA Compliance)

- **Strict Closed-Loop Scope:** Wallet balance is denominated exclusively in `SAR` halalas (`INTEGER`), redeemable solely for Masar Al-Abtal club memberships, AZM digital programs, and the upcoming club store. No P2P transfers and no bank cash-out are permitted.
- **ZATCA VAT Rule:** Top-ups (`wallet_topups`) carry 0% VAT at funding time (advance multi-purpose voucher); 15% VAT is calculated and invoiced at actual order checkout.
- **Bonus Credit Ready:** `wallet_accounts.bonus_balance_minor` and `wallet_ledger_entries.bonus_amount_minor` are built into the schema and domain debit planner (`bonus` spent before `main`) while defaulting to `0` (1:1 top-up) until enabled by admin policy.

### 1.2 Database Schema & Migration `#38` (`20261217090000_customer_otp_and_wallet_ledger`)

- **`customer_otp_challenges`:** Stores only `SHA-256` digests of 6-digit OTP codes, `attempts <= 10`, 5-minute TTL, and single-use `consumed_at`.
- **`customer_sessions`:** Stores only `SHA-256` digests of 32-byte random session tokens with 30-day TTL and `revoked_at`.
- **`wallet_accounts`:** `UNIQUE(club_id, customer_id)`, `CHECK (currency = 'SAR')`, `CHECK (balance_minor >= 0)`, `CHECK (bonus_balance_minor >= 0)`, plus `BEFORE DELETE` immutability trigger (`wallet_accounts_forbid_delete`).
- **`wallet_ledger_entries`:** Strictly append-only (`BEFORE UPDATE OR DELETE` trigger `wallet_ledger_forbid_mutation`), `UNIQUE(idempotency_key)`, `CHECK (balance_after_minor >= 0)`.
- **`wallet_topups`:** `CHECK (amount_minor BETWEEN 5000 AND 500000)`, `UNIQUE(provider, provider_session_id)`, `UNIQUE(provider, provider_payment_id)` preventing double-credit on webhook/return replay.

### 1.3 Pure Domain Rules & Transactional DB Adapters

- **`packages/domain/src/wallet/wallet.ts` (+ `wallet.test.ts`):** `validateWalletTopupAmount`, `decideWalletDebit`, `totalSpendableMinor`, `WALLET_TOPUP_PRESETS_MINOR` (`100 / 250 / 500 / 1000 SAR`).
- **`packages/db/src/wallet/ledger.ts`:** `getOrCreateWalletAccount`, `creditWalletLedger` (`FOR UPDATE` + idempotent replay), `debitWalletLedger` (`FOR UPDATE` + `decideWalletDebit` + idempotent replay), `readWalletSummary`.
- **`packages/db/src/account/otp-session.ts`:** `issueCustomerOtpChallenge`, `verifyCustomerOtpChallenge` (`timingSafeEqual`, max 5 attempts), `createCustomerSession`, `readCustomerSession`.

### 1.4 Unified `/account` Portal Wallet Card

- **`apps/web/src/components/account/member-wallet-card.tsx` (+ `.module.css`) & `server/account/lookup.ts`:** Displays spendable SAR balance, bonus badge, quick top-up presets, closed-loop badge, and append-only ledger history inside `/account` alongside the Digital QR Gate Pass and Membership card.

---

## 2. Next Phase (Phase 3 — Live Moyasar Top-up & Wallet Checkout)

Once `MOYASAR_SECRET_KEY` (`sk_test_...`) and SMS OTP credentials are configured:

1. Wire `startWalletTopup` to Moyasar Hosted Invoice + webhook settlement calling `creditWalletLedger`.
2. Add "Pay with Wallet" option inside `/checkout` and `/online` calling `debitWalletLedger` + `settleInTransaction(provider: "wallet")` in a single DB transaction.
3. Add `/admin/sales/wallets` management view.
