# 🧭 Project Status & Engineering Handoff Log (`masar-fitness`)

> هذه لقطة تاريخية. راجع [سجل التسليم الحالي لفرع المختبر](PROJECT_HANDOFF.md) لحالة الكود والبيانات والنشر.

> **Current Release Version:** `v3.0.0` (Masar Partner Perks Store `/store` + Partner Portal `/partner` + Migration #39)  
> **Last Updated:** `2026-12-02`  
> **Active Preview Branch:** `preview-v2` → Auto-deploying to `https://srv2195572.hstgr.cloud`  
> **Database Schema Level:** `39 Prisma Migrations` (PostgreSQL 16 + Prisma 7.10.1 + Wallet Ledger + Partner Store)  
> **Quality Status:** `2,310+` Domain/Payment/Security/AST Tests Verified Green · `0` TypeScript Errors · `0` ESLint Errors/Warnings · Full `next build` Verified  
> **Engineering References:**
>
> - [docs/engineering/SPRINT_0_HARDENING_ADR.md](docs/engineering/SPRINT_0_HARDENING_ADR.md) (ADR-001 — Security, DB #36, CAPI & DevOps)
> - [docs/engineering/SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md](docs/engineering/SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md) (ADR-002 — Revenue, QR Pass, PDPL Vault, PWA & GEO 2.0)
> - [docs/engineering/SPRINT_2_AZM_PORTAL_ADR.md](docs/engineering/SPRINT_2_AZM_PORTAL_ADR.md) (ADR-003 — AZM Kinetic Emblem, Mobile Orb & Interactive Lab)
> - [docs/engineering/WAVE_1_PAYMENT_SECURITY_ADR.md](docs/engineering/WAVE_1_PAYMENT_SECURITY_ADR.md) (ADR-004 — Wave 1 PCI Tracking Isolation, `authorized` Fix & AZM Coupons)
> - [docs/engineering/WAVE_2_CONCURRENCY_DB_OPS_ADR.md](docs/engineering/WAVE_2_CONCURRENCY_DB_OPS_ADR.md) (ADR-005 — Wave 2 Lease Integrity, Migration #37, Webhook Throttle & Timers)
> - [docs/engineering/WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md](docs/engineering/WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md) (ADR-006 — Wave 3 Unified AZM State, /online Tests, Log Scrubbing & Outbox)
> - [docs/engineering/WALLET_AND_CUSTOMER_OTP_ADR.md](docs/engineering/WALLET_AND_CUSTOMER_OTP_ADR.md) (ADR-007 — Customer OTP Auth & Closed-Loop Wallet Ledger Migration #38)
> - [docs/engineering/MASAR_PARTNER_STORE_ADR.md](docs/engineering/MASAR_PARTNER_STORE_ADR.md) (ADR-008 — Masar Partner Perks Store `/store` & Partner Portal `/partner` Migration #39)

---

## 1. System Overview & Monorepo Map

This repository powers the unified **Masar Al-Abtal (مسار الأبطال)** club platform, the **AZM (عَزْم)** digital training & nutrition portal, and the **Full Dynamic Admin Panel (`/admin`)**.

| Package / Directory | Responsibility                                                                                                                                                                   |
| :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/domain`   | Pure business logic, zero DB/Next.js dependencies (pricing, VAT, state machines, Digital Twin, Gamification, Coaching & Biomechanics engine, RBAC permissions).                  |
| `packages/db`       | Prisma 7 schema (`schema.prisma`), **36 SQL migrations**, tuned `pg.Pool` client (`src/client.ts`), seeds, staff CLI, and Outbox Worker (`prisma/dispatch-digital-delivery.ts`). |
| `packages/payments` | Payment gateway adapters (Moyasar + local Fake provider) and server-to-server webhook verification.                                                                              |
| `packages/tracking` | Server-side CAPI conversion & analytics payloads (Meta, GA4, TikTok, Snap, X, OpenAI ChatGPT Ads).                                                                               |
| `apps/web`          | Next.js 16 (App Router, React 19) web app: Public Club (`/`), AZM Portal (`/online/*`), and Admin Panel (`/admin/*` + `/admin/online/*`).                                        |
| `deploy/`           | Production Docker + Caddy + systemd auto-deploy stack (`compose.yml`, `Dockerfile`, `bootstrap.sh`, `update.sh`, `backup/`, `tracking/`).                                        |
| `docs/engineering/` | Unicorn-grade Architecture Decision Records (ADRs) and operational runbooks (`SPRINT_0_HARDENING_ADR.md`).                                                                       |

---

## 2. Module Status Matrix (`v2.1.0`)

| Module                                       | Route(s)                                  |            Admin Dynamic?             |              Status               |
| :------------------------------------------- | :---------------------------------------- | :-----------------------------------: | :-------------------------------: |
| **Masar Public Club, Kinetic UI & Checkout** | `/`, `/memberships`, `/cart`, `/checkout` | ✅ `/admin/content` & `/admin/sales`  |        Hardened & Verified        |
| **Member Portal (Preview-Gated)**            | `/account`                                |             ✅ DB-backed              | Secured (`404` in prod until OTP) |
| **AZM Landing & Onboarding**                 | `/online`, `/online/survey/*`             |      ✅ `/admin/online/programs`      |        Hardened & Verified        |
| **AZM Daily Hub & Digital Twin**             | `/online/today`                           |      ✅ `/admin/online/programs`      |    Honest Telemetry & Verified    |
| **AZM Workout Arena & PoseCoach**            | `/online/workout`                         | ✅ Dynamic biomechanics & `imageUrl`  |     Camera Policy & Ref Fixed     |
| **AZM Nutrition, Shopping & Coach**          | `/online/plan`                            | ✅ `/admin/online/cases` & `programs` |  Persistent Checklist & Verified  |
| **AZM Progress & Weight Chart**              | `/online/week`, `/online/account`         |    ✅ `/admin/online/enrollments`     |             Verified              |
| **Admin Panel + 2FA/TOTP + Audit**           | `/admin/*`, `/admin/online/*`             |  ✅ Full RBAC (`115/115` AST Guard)   |       Trigger & RBAC Fixed        |

---

## 3. Local Development Quickstart

```powershell
# 1. Start PostgreSQL 16 (Docker)
docker compose up -d db

# 2. Apply all 36 migrations & regenerate Prisma Client
pnpm --filter @masar/db migrate:deploy
pnpm --filter @masar/db exec prisma generate

# 3. Start Next.js dev server
pnpm --filter @masar/web dev

# 4. Run quality & architectural guard gates before every push
pnpm --filter @masar/web typecheck
pnpm lint
pnpm --filter @masar/web exec vitest run src/app/text-font.test.ts src/server/admin/guard-coverage.test.ts src/server/content/content-consumers.test.ts src/config/site-settings/defaults.test.ts
```

> **Security Rule:** Local secrets live strictly in `apps/web/.env.local` (gitignored). Never commit `.env*` files or print credentials.

---

## 4. VPS Auto-Deployment Architecture (Hostinger Ubuntu 26.04)

- **Preview Server:** `https://srv2195572.hstgr.cloud` (systemd drop-in `/etc/systemd/system/masar-update.service.d/branch.conf` pins `BRANCH="preview-v2"`).
- **Hardened Pull Pipeline (`deploy/update.sh`):**
  1. Acquires `/var/lock/masar-update.lock` (defers cleanly if `masar-backup.lock` is active).
  2. Tags `masar-app:latest` → `masar-app:previous` before building so rollback is always preserved.
  3. Automatically runs pre-migration encrypted `restic` backup when `packages/db/prisma/migrations/` changes (if configured).
  4. Runs `docker compose up -d --build --remove-orphans` and polls `masar-app-1` `/api/health` for up to 60s before pruning stale images (>24h).

---

## 5. Prioritized Roadmap (Post-Sprint 0)

### Sprint 1 — Completed (`v2.2.0`) & Remaining External-Credential Integrations

- [x] **BNPL 4× Anchoring, Club × AZM Cross-Sell & AZM Coupons:** Shipped in `v2.2.0`.
- [x] **Digital QR Club Gate Pass (`uqr`), Gym-Floor RestTimer Audio/Haptics, Wake Lock & AZM Mobile Tab Bar:** Shipped in `v2.2.0`.
- [x] **AES-256-GCM Support Case Vault, Atomic SQL Hydration, PDPL Activity Erasure, PWA Manifest & GEO 2.0:** Shipped in `v2.2.0`.
- [ ] **Live Tabby & Tamara Gateway Adapters:** Requires merchant API keys from Tabby/Tamara accounts.
- [ ] **SMS/WhatsApp OTP Provider for `/account`:** Requires approved KSA SMS/WhatsApp Business sender ID before un-gating `/account` in production.
- [ ] **AZM Playwright E2E Suite & Multi-Stage `Dockerfile` (`output: "standalone"`):** Next engineering hardening batch.

### Sprint 2 — Uncopyable Competitive Moat (Weeks 3–6)

- [ ] **`PoseCoach 2.0` (On-Device MediaPipe NPU Vision):** Real-time 30–60fps local joint tracking, automatic rep counting, Web Audio cues, and Screen Wake Lock API.
- [ ] **AZM Telegram Bot + Mini App (`/tma`):** Free daily `reminderTime` workout notifications, 1-tap `initData` login, and viral referral links.
- [ ] **Agentic Discovery (GEO 2.0):** Enrich `/llms.txt` with live plans/hours/facilities, add `/llms-full.txt`, and expose read-only `/api/ask` (NLWeb) + `/api/mcp`.
- [ ] **Admin Attribution ROI & Churn Radar:** Aggregate `OrderTracking` (`utm_source`/`utm_campaign`) and flag expiring memberships & inactive AZM streaks.
- [ ] **PWA + Offline Gym Mode + Capacitor Shell:** Add `app/manifest.ts`, IndexedDB offline workout sync, and Apple Health / Health Connect integration.
