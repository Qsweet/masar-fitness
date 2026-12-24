# ADR-008 — Masar Partner Perks Store (`/store`) & Partner Sales Portal (`/partner`) (`v3.0.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Release Version:** `v3.0.0`  
> **Date:** `2026-12-02`  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Related ADRs:** [ADR-007 (Customer OTP & Wallet)](./WALLET_AND_CUSTOMER_OTP_ADR.md)

---

## 1. Architectural Decisions

### 1.1 Perks-First Ecosystem Model (Zero Delivery / Zero ZATCA Double-Invoicing)

- Partners (healthy restaurants, supplement stores, recovery clinics, specialty coffee shops, sports labs, athletic apparel brands) offer exclusive discounts and complimentary perks to active **Masar Al-Abtal** and **AZM** members.
- Customers redeem via 3 modes: `unique_code` (CSV pool drawn atomically via `FOR UPDATE SKIP LOCKED`), `shared_code` (server-gated to active members), or `qr_voucher` (single-use SHA-256 hashed token verified by the partner cashier).
- Schema includes `commission_bps` and `reported_order_minor` (GMV) so Model 2 (**Prepaid Vouchers via Masar Closed-Loop Wallet**) plugs directly into the same tables without schema rewrites.

### 1.2 Database Schema & Migration `#39` (`20261218090000_masar_partner_store`)

- **`partners`:** Bilingual partner registry (`UNIQUE(club_id, slug)`), category allowlist, `portal_pin_digest` (`CHAR(64)`), `commission_bps`.
- **`partner_offers`:** Bilingual offer catalog with `benefit_kind`, `redemption_mode`, `eligibility_tier`, `quota_period` (`once | weekly | monthly`), `max_redemptions`, and `estimated_savings_minor`.
- **`partner_code_pool`:** Single-use coupon inventory (`UNIQUE(offer_id, code)`), drawn atomically with `FOR UPDATE SKIP LOCKED`.
- **`partner_redemptions`:** Enforces per-member quota via `UNIQUE(offer_id, customer_id, period_key)`, stores `qr_token_digest UNIQUE`, and tracks partner-reported GMV (`reported_order_minor`).

### 1.3 Pure Domain Rules & Web Portals

- **`packages/domain/src/partners/perks.ts` (+ `perks.test.ts`):** `isMemberEligibleForPerk()` & `computePartnerPeriodKey()`.
- **`packages/db/src/partners/store.ts`:** `claimPartnerOffer()`, `redeemPartnerVoucher()`, `readPartnerDashboardMetrics()`.
- **`/[locale]/store`:** Luxury Masar Perks & Store storefront with category filters, interactive claim drawers, and non-member conversion gate.
- **`/[locale]/partner`:** Partner Sales Dashboard (`GMV`, verified visits, AOV) + Cashier QR Voucher Verification console.
