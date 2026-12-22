# 🏛️ ADR-002: Sprint 1 Revenue Multipliers, Gym-Floor UX, PDPL Vault & GEO 2.0 (`v2.2.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Date:** `2026-12-01`  
> **Builds On:** [ADR-001: Sprint 0 Hardening](SPRINT_0_HARDENING_ADR.md)  
> **Audience:** All engineering, product, security, and growth contributors working on `masar-fitness`.

---

## 1. Strategic Objective

Sprint 1 (`v2.2.0`) converts the hardened Sprint 0 foundation into measurable **conversion lift, member retention, mobile ergonomics, PDPL data sovereignty, and AI search visibility** — without adding a single third-party runtime dependency or compromising zero-warning static analysis.

---

## 2. Engineering Decision & Change Ledger

### 2.1 Conversion & Revenue Multipliers (`REV-01`–`REV-03`)

| ID         | Files Modified                                                                             | Engineering Decision & Why                                                                                                                                                                                                                                                                                                        |
| :--------- | :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **REV-01** | `apps/web/src/components/plans/plan-grid.tsx`, `plan-grid.module.css`                      | Added bilingual (`ar`/`en`) 4-installment BNPL price anchoring (`Math.ceil(amount / 4)`) with SAMA-compliant eligibility phrasing (`وفق شروط تابي/تمارا`) beneath daily cost on every `PlanGrid` card. Simultaneously upgraded `.daily` color from `var(--yellow)` to `var(--accent-fg)` to satisfy WCAG AA contrast in Day Mode. |
| **REV-02** | `apps/web/src/components/cart/cart-contents.tsx`, `cart.module.css`                        | Added `AzmCrossSellCard` inside the Cart primary column bridging physical club buyers directly to `/online` (`عَزْم أونلاين`) with bilingual copy and zero extra DB queries.                                                                                                                                                      |
| **REV-03** | `apps/web/src/features/online/store.tsx`, `apps/web/src/server/online/purchase-actions.ts` | Enabled optional `coupon` input on `/online/program/[slug]` checkout validated through `@masar/domain`'s branded `parseCouponCode()` (replacing hardcoded `couponCode: null`), unlocking influencer/coach promo attribution on digital programs.                                                                                  |

---

### 2.2 Member Portal QR Pass, Gym-Floor Workout Player & Mobile App Feel (`UX-02`–`UX-05`)

| ID        | Files Modified                                                                                        | Engineering Decision & Why                                                                                                                                                                                                                                                                                                                                      |
| :-------- | :---------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UX-02** | `apps/web/src/components/account/member-qr-pass.tsx`, `member-portal.tsx`, `member-portal.module.css` | Built a zero-external-call **Digital Club Gate QR Pass** using `encode()` from the already-installed `uqr` package. Renders pure React `<svg><rect /></svg>` geometry (zero `dangerouslySetInnerHTML`, 100% strict CSP compatible) encoding `MASAR:<orderReference>` on a high-contrast white scan surface.                                                     |
| **UX-03** | `apps/web/src/features/online/workout-tools.tsx`                                                      | Fixed `RestTimer` getting stuck on `"إيقاف مؤقت"` at `00:00`: timer now auto-stops cleanly, fires a procedural **Web Audio API 880Hz completion chime** + tactile `navigator.vibrate([45, 45, 45])`, and allows 1-tap restart. Bound `key={nextSet}` on `SetInputs` and parameterized `blockIndex` so set numbers auto-increment cleanly after each logged set. |
| **UX-04** | `apps/web/src/features/online/pose-coach.tsx`                                                         | Added `useScreenWakeLock(pacing \|\| cameraOn)` via the browser Screen Wake Lock API so athletes' phones never lock mid-set while pacing or aligning posture, with automatic lock release on unmount.                                                                                                                                                           |
| **UX-05** | `apps/web/src/features/online/frame.tsx`, `apps/web/src/app/[locale]/online/[[...screen]]/online.css` | Shipped a native-grade fixed **AZM Mobile Bottom Tab Bar** (`اليوم · التمرين · خطتي · تقدّمي · حسابي`) with `env(safe-area-inset-bottom)` support on viewports `<= 760px`, hiding the cluttered multi-row top header nav on phones.                                                                                                                             |

---

### 2.3 PDPL Data Sovereignty, Concurrency & Performance (`SEC-04`, `DB-05`, `PERF-01`)

| ID          | Files Modified                                                                                                                                          | Engineering Decision & Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| :---------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **SEC-04**  | `apps/web/src/server/online/vault.ts`, `engagement-actions.ts`, `engagement.ts`, `server/admin/online/queries.ts`, `server/admin/actions/online.ts`     | Hardened `reveal()` against truncated buffers (`data.length <= HEADER_BYTES`). Added version-prefixed `sealText` (`enc:v1:...`) / `revealText` helpers using `AES-256-GCM` bound to AAD `digital_support_case:${orderId}` — encrypting all new subscriber questions & coach answers at rest while remaining 100% backward-compatible with any legacy plaintext rows. Capped open support cases per enrollment to `5` (`MAX_OPEN_CASES`) and switched `listAdminSupportCases` to minimal `select` (stopping 100× JSONB over-fetching). |
| **DB-05**   | `apps/web/src/server/online/engagement-actions.ts`, `portal-actions.ts`                                                                                 | Replaced read-modify-write hydration updates with a single **atomic PostgreSQL `INSERT ... ON CONFLICT DO UPDATE`** (`LEAST`/`GREATEST` bounds enforced in SQL), eliminating lost rapid taps. Extended `eraseProfile()` to also delete `digital_activity` rows for complete PDPL right-to-erasure compliance.                                                                                                                                                                                                                         |
| **PERF-01** | `apps/web/src/app/[locale]/page.tsx`, `apps/web/src/server/online/offers.ts`, `features/online/store.tsx`, `digital-twin-hud.tsx`, `workout-player.tsx` | Parallelized `HomePage` content + plans queries via `Promise.all`; wrapped `onlineOffers()` in React `cache()` to eliminate double DB queries on `/online`; removed `unoptimized` on the three ~670KB AZM hero/twin JPEGs so Next.js serves automatic AVIF/WebP with responsive `sizes`.                                                                                                                                                                                                                                              |

---

### 2.4 PWA Installability & GEO 2.0 Agentic Discovery (`PWA-01`, `GEO-01`)

| ID         | Files Modified                                                               | Engineering Decision & Why                                                                                                                                                                                                               |
| :--------- | :--------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PWA-01** | `apps/web/src/app/manifest.ts`                                               | Added Next.js native Web App Manifest (`standalone`, `dir: "rtl"`, `lang: "ar"`, `#09090b` theme/background) enabling 1-tap Home Screen installation on iOS & Android.                                                                   |
| **GEO-01** | `apps/web/src/server/llms.ts`, `apps/web/src/server/club-structured-data.ts` | Added canonical `/online` (`عَزْم أونلاين`) link into `/llms.txt`, and dynamically emitted Schema.org `amenityFeature` (`LocationFeatureSpecification`) inside `ExerciseGym` JSON-LD directly from confirmed `home.facilities` settings. |

---

## 3. Verification Proof

```text
ESLint           : 0 errors, 0 warnings (--max-warnings 0) across all 26 Sprint 1 files
TypeScript       : next typegen && tsc --noEmit -> Passed (0 errors)
Vitest Suites    : 5 / 5 files | 975 / 975 tests passed:
  - src/app/text-font.test.ts                    (8 / 8)
  - src/server/admin/guard-coverage.test.ts    (115 / 115)
  - src/server/structured-data.test.ts          (17 / 17)
  - src/server/llms.test.ts                      (2 / 2)
  - src/server/content/content-consumers.test.ts (833 / 833)
```
