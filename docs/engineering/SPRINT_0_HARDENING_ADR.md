# 🏛️ ADR-001: Sprint 0 Production Hardening, Security, DB & UX Upgrade (`v2.1.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Date:** `2026-12-01`  
> **Authors:** Masar Engineering & Security Guild (`v2.1.0` Sprint 0 War Room)  
> **Audience:** Any backend, frontend, mobile, DevOps, or QA engineer onboarding to or auditing `masar-fitness`.

---

## 1. Purpose & Architectural Context

Following the full 19-domain codebase audit of **Masar Al-Abtal (`masar-fitness`)** and **AZM (`/online`)**, Sprint 0 eliminated **all P0 production-blocking defects** across security, PostgreSQL triggers/indexing, Next.js HTTP headers, Server-Side CAPI attribution, Saudi PDPL/SAMA compliance, dual-theme WCAG contrast, mobile ergonomics, and Docker deployment safety.

Every change below follows four non-negotiable invariants:
1. **Zero silent regressions:** All strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), `ESLint --max-warnings 0`, and AST architectural guards (`guard-coverage.test.ts`, `content-consumers.test.ts`, `text-font.test.ts`) must pass at 100%.
2. **Fail-closed security:** Unauthenticated PII access, preview modes, and disabled feature flags must always fail closed (`404` or rejected result).
3. **Commercial immutability + editorial agility:** Signed legal/commercial contract fields remain database-immutable while program curriculum JSON remains editable with full `AuditLog` accountability.
4. **Reversible, auditable deployments:** Every schema migration is idempotent and forward-safe; every VPS deploy preserves `masar-app:previous` and verifies `/api/health`.

---

## 2. Line-by-Line Engineering Ledger

### 2.1 Security & Access Control (`SEC-01`, `SEC-02`, `SEC-03`)

| ID | Files Modified | Root Cause (Before) | Invariant Enforced (After) |
| :--- | :--- | :--- | :--- |
| **SEC-01** | `apps/web/src/server/account/actions.ts`, `apps/web/src/app/[locale]/account/page.tsx` | `lookupMemberAction` accepted any Saudi phone number with zero OTP/session and returned real `Customer`, `Membership`, and `Order` PII. `AccountPage` unconditionally queried `0550123456` in production. | `AccountPage` returns `notFound()` whenever `SITE_INDEXABLE === "true"` (production public launch without OTP). `lookupMemberAction` rejects all calls in production and in preview restricts lookup strictly to normalized `DEMO_MEMBER_PHONE` (`0550123456`), eliminating customer enumeration. |
| **SEC-02** | `apps/web/src/server/online/config.ts`, `apps/web/src/server/online/auth.ts` | `onlinePreview()` did not guard against `ONLINE_SALES_ENABLED=yes`. Protected AZM actions did not verify `onlineEnabled()`. `currentEnrollment()` ran twice per request. Cookies lacked `__Host-` prefix on HTTPS and `issueClaim` left prior magic-link tokens active. | `onlinePreview()` throws if `ONLINE_SALES_ENABLED === "yes"`, `SITE_INDEXABLE === "true"`, or `PAYMENTS.mode !== "off"`. `requireEnrollment()` calls `if (!onlineEnabled()) notFound()`. `currentEnrollment` is wrapped in React `cache()`. HTTPS cookies use `__Host-masar_online_session` / `__Host-masar_online_purchase`. `issueClaim()` atomically revokes prior unconsumed claims in a transaction. |
| **SEC-03** | `apps/web/src/server/admin/actions/online.ts` | `replySupportCaseAction` mutated `digital_support_cases` under read-only `requireStaff("customers.read")`. `contentJson` had no max byte size before `JSON.parse`. `audit_logs.actor` recorded raw `staff.email` instead of normalized `staffActor(staff.id)`. | Enforced write permission `requireStaff("catalog.write")`, bounded `contentJson` to `100,000` bytes (`CONTENT_JSON_MAX_BYTES`), normalized `actor: staffActor(staff.id)`, and kept commercial offer terms immutable in `updateDigitalOfferContentAction`. |

---

### 2.2 PostgreSQL & Prisma Hardening (`DB-01`–`DB-04`)

| ID | Files Modified | Root Cause (Before) | Invariant Enforced (After) |
| :--- | :--- | :--- | :--- |
| **DB-01** | `packages/db/prisma/migrations/20261215090000_sprint0_db_hardening/migration.sql` | `protect_digital_offer()` raised `'Digital offer is immutable'` on *every* `UPDATE`, permanently breaking `/admin/online/programs` curriculum updates. | Trigger upgraded via `CREATE OR REPLACE FUNCTION protect_digital_offer()`: `DELETE` and any mutation to commercial terms (`version_id`, `access_days`, `terms_version`, `approved_at`) still raise an exception (keeping `protect_digital_enrollment` 100% intact), while active club staff may update editorial `content` JSONB. |
| **DB-02** | `packages/db/src/client.ts` | `PrismaPg` used default `pg` pool settings (`max: 10`, infinite wait `connectionTimeoutMillis: 0`). | Explicit pool tuning: `max: readPoolMax()` (env `DB_POOL_MAX`, default `20`), `connectionTimeoutMillis: 5000`, `idleTimeoutMillis: 30000`. |
| **DB-03 / DB-04** | `packages/db/prisma/migrations/20261215090000_sprint0_db_hardening/migration.sql` | Leading-column mismatch on `digital_delivery(target, state, updated_at)` for pending worker queries, plus missing composite/partial indexes across `digital_support_cases`, `digital_enrollments`, `orders`, `audit_logs`, `staff_sessions`, and `payment_incidents`. | Added 9 idempotent `CREATE INDEX IF NOT EXISTS` indexes (including partial indexes for `digital_delivery` pending queue and open `payment_incidents`). Applied cleanly as Migration `#36`. |

---

### 2.3 AZM Camera, Server-Side CAPI, SEO & Navigation (`WEB-01`, `CAPI-01`, `SEO-01`)

| ID | Files Modified | Root Cause (Before) | Invariant Enforced (After) |
| :--- | :--- | :--- | :--- |
| **WEB-01** | `apps/web/next.config.ts`, `apps/web/src/features/online/pose-coach.tsx` | Global `Permissions-Policy: camera=()` blocked `getUserMedia` on `/online/workout`. Additionally, `pose-coach.tsx` assigned `videoRef.current.srcObject` before `<video>` mounted on initial click. | Added scoped `Permissions-Policy: camera=(self), microphone=(), geolocation=()` strictly for `/online/:path*` and `/:locale(ar\|en)/online/:path*` while retaining `camera=()` everywhere else. Added `images: { formats: ["image/avif", "image/webp"] }`. Bound `srcObject` inside `useEffect([cameraOn])`. |
| **CAPI-01** | `apps/web/src/server/online/purchase-actions.ts` | `buyOnline()` never called `stampOrderTracking()`, so `enqueuePurchaseConversions`'s `INNER JOIN order_tracking` silently dropped 100% of AZM digital orders from Meta/Snap/TikTok/OpenAI/GA4 CAPI. `startOnlinePayment()` also omitted global payment-start throttling. | `buyOnline()` now invokes `await stampOrderTracking(result.value.orderId, '/online/program/' + data.slug)`. `startOnlinePayment()` enforces both `allowPaymentStart(ip)` and `allowPaymentStartGlobally()`. |
| **SEO-01** | `apps/web/src/app/[locale]/online/[[...screen]]/page.tsx`, `apps/web/src/components/site-header.tsx`, `apps/web/src/features/online/member.tsx` | Static `robots: noindex` de-indexed the public `/online` storefront; English header linked to `/en/online` (404); `SupportLink` fell back to `/contact` (404). | Dynamic `generateMetadata` allows indexing `store` and `program` screens when `SITE_INDEXABLE=true` while keeping member/checkout screens `noindex, nofollow`. Header links to canonical `/online`; `SupportLink` falls back to `/#contact`. |

---

### 2.4 Product Honesty, Checkout i18n, UI/UX & Typography (`PAY-01`, `PDPL-01`, `UX-01`, `QA-01`)

| ID | Files Modified | Root Cause (Before) | Invariant Enforced (After) |
| :--- | :--- | :--- | :--- |
| **QA-01** | `apps/web/src/features/online/food-picker.tsx`, `apps/web/src/features/online/survey-fields.tsx` | `"use client"` component `FoodPicker` imported `@/i18n/dictionaries/survey-flow-ar`, failing `content-consumers.test.ts` (829/830). | Exported `FoodPickerCopy` prop interface and passed strings from Server Component `survey-fields.tsx`. `content-consumers.test.ts` restored to **830 / 830**. |
| **PDPL-01** | `apps/web/src/features/online/digital-twin-hud.tsx`, `apps/web/src/features/online/shopping-and-coach.tsx`, `apps/web/src/components/home/fitness-ai.tsx` | `DigitalTwinHud` displayed fabricated `112+ bpm` HR, `"مزامنة حية"`, and hardcoded `HRV: متوازن` even in `caution` state. `ShoppingAndCoachPanel` leaked `(AZM-09)` and lost checked items on reload. `FitnessAi` allowed age 14 despite 18+ club rule. | Replaced fabricated biometrics with real logged metrics (`حمل التمرين الحالي`, `مؤشر الجاهزية`, dynamic `RECOVERY_LABELS[recoveryBand]`). Removed `(AZM-09)` and persisted grocery checklist in `localStorage`. Raised `MIN_AGE` to `18`. |
| **PAY-01** | `apps/web/src/components/checkout/payment-method-picker.tsx`, `payment-logos.tsx`, `payment-logos.module.css`, `footer-parts.tsx`, `site-footer.module.css` | Hardcoded Arabic hints appeared on `/en/checkout`; unattested `PCI-DSS` badge and absolute BNPL promises violated SAMA copy discipline; payment logos used faux HTML text / double-boxed white stickers. | Full bilingual (`ar`/`en`) hints & SAMA-accurate BNPL eligibility disclosures, `TLS 1.3 · Hosted Gateway` badge, and unified 100% official vector SVG brand marks (`mada.svg`, Visa path, Mastercard 3-path, Apple Pay vector paths without double box, `tabby.svg`, `tamara.svg`, dark glass bank badge). |
| **UX-01** | `cta-band.module.css`, `chat-button.module.css`, `hero.module.css`, `site-header.module.css`, `globals.css`, `layout.tsx`, `page-intro.module.css`, `landing.css`, `digital-twin-hud.module.css`, `next-action-hero.module.css`, `workout-player.module.css`, `highlights.tsx/.module.css`, `highlight-icons.tsx`, `facility-list.tsx/.module.css`, `facility-icons.tsx` | Light Mode dark-on-dark contrast on `CtaBand` & `/online` hero caption; mobile WhatsApp hidden on both `ChatButton` and `TabBar`; mobile Hero face cropped (`object-position: left center`); Arabic Hamza/descender collisions (`line-height: 1.15–1.25`); missing `viewportFit: "cover"`; 4+2 orphan facility grid. | Pinned dark tokens over image scrims; fixed `ChatButton` (`var(--on-yellow)` + floating above mobile tab bar); framed mobile Hero portrait (`60svh`, `object-position: 26% 14%`); raised Arabic heading line-heights to `1.36–1.42` + `row-gap: 0.22em`; enabled `viewportFit: "cover"` & `overflow-x: clip`; shipped kinetic 60fps duotone icons for Trust Bar & symmetric `3×2` In-Club Facilities grid. |

---

### 2.5 DevOps & Deployment Hardening (`DEVOPS-01`–`DEVOPS-04`)

| File | Upgrade | Operational Impact |
| :--- | :--- | :--- |
| `deploy/compose.yml` | Forwarded `ONLINE_ENABLED`, `ONLINE_SALES_ENABLED`, `ONLINE_MAIL_URL`, `ONLINE_MAIL_TOKEN`, `ONLINE_SUPPORT_EMAIL`, `DB_POOL_MAX`; added `caddy.depends_on.app.condition: service_healthy`; added `443:443/udp` (HTTP/3) and `json-file` log rotation (`20m × 5`). | Eliminates silent production `/online` 404/email failures, eliminates 502s during deploys, prevents disk exhaustion from unbounded container logs. |
| `deploy/update.sh` | Tags `masar-app:previous` before building; triggers automatic `backup.sh run --no-retention` if `migrations/` changed and `RESTIC_REPOSITORY` is set; polls `masar-app-1` healthcheck up to 60s before finishing; prunes only dangling images older than 24h. | Preserves last known-good image for instant rollback and guards schema migrations with automatic pre-migration snapshots. |
| `deploy/.env.example` | Documented all `ONLINE_*` and `DB_POOL_MAX` variables with exact generation commands. | Zero tribal knowledge needed during production cutover. |
| `.gitattributes` | Enforced `*.sh text eol=lf`, `Dockerfile text eol=lf`, `*.sql text eol=lf`. | Prevents Windows CRLF line endings from breaking Linux Docker entrypoints. |

---

## 3. Verification Proof (Executed Locally Before Push)

```text
Migration Status : 36 / 36 Prisma Migrations Applied (PostgreSQL 16)
ESLint           : 0 errors, 0 warnings (--max-warnings 0) across all modified files
TypeScript       : next typegen && tsc --noEmit -> Passed (0 errors)
Vitest Suites    : 4 / 4 files | 975 / 975 tests passed:
  - src/app/text-font.test.ts                    (8 / 8)
  - src/server/admin/guard-coverage.test.ts    (115 / 115)
  - src/config/site-settings/defaults.test.ts   (22 / 22)
  - src/server/content/content-consumers.test.ts (830 / 830)
```

---

## 4. Pre-Production Go-Live Gate (Before Setting `SITE_INDEXABLE=true`)

Before opening public commercial sales on production (`mmastersway.com`):
1. Confirm `deploy/.env` contains production `ADMIN_SECRET_KEY`, `ONLINE_DATA_KEY` (`openssl rand -hex 32`), `ONLINE_ENABLED=yes`, `ONLINE_SALES_ENABLED=yes`, `ONLINE_MAIL_URL`, `ONLINE_MAIL_TOKEN`, `PAYMENTS_MODE=live`, and **zero** `ONLINE_PREVIEW` / `SEED_DEMO_DATA`.
2. Confirm `/terms` and `/returns` are published in `/admin/content` and `club.facts` (`commercialRegistration`, `vatNumber`) are visible in the footer (Saudi E-Commerce Law Art. 6 & ZATCA).
3. Complete **Sprint 1** priorities: wire real Tabby/Tamara BNPL gateway adapters, complete OTP login for `/account`, encrypt `DigitalSupportCase` fields, and add Playwright E2E coverage for `/online/*` & `/admin/online/*`.
