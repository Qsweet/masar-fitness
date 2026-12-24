# ADR-003 — Sprint 2: AZM (`عَزْم`) Unicorn Sports-Tech Portal, Kinetic Emblem & Interactive Performance Lab (`v2.3.0`)

> **Status:** Accepted & Shipped on `preview-v2`  
> **Release Version:** `v2.3.0`  
> **Date:** `2026-12-01`  
> **Lead Architects:** سيف "Aether" (Creative Tech), د. ريان "Kinetic" (Sports Science), ليان "Aura" (UX/UI), باسل "Vortex" (Web Systems), زيد "Cipher" (QA)  
> **Executive Sponsor:** القائد محمد القضاه (CEO)  
> **Related ADRs:** [ADR-001 (Sprint 0 Hardening)](./SPRINT_0_HARDENING_ADR.md) · [ADR-002 (Sprint 1 Revenue & Resilience)](./SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md)

---

## 1. Context & Product Mandate

Previously, **AZM (`عَزْم`)** appeared in the main club navigation as a plain text link (`عَزْم أونلاين`), and the mobile bottom navigation placed a generic sparkle icon (`مسار AI`) in the center slot. Inside `/online`, visitors encountered static editorial sections before seeing how AZM's biomechanical coaching and tempo pacing actually feel.

The CEO mandated transforming AZM into an **unmistakable Unicorn Sports-Tech World**:

1. **Unmistakable Entry Signifiers:** A sculpted kinetic emblem in the desktop/tablet header displaying strictly **`عَزْم`** (Arabic) / **`AZM`** (English), paired with an elevated glowing **AZM Centerpiece Orb** in the center of the mobile bottom `TabBar`.
2. **Immediate Arrival Atmosphere:** Entering `/online` must visually transport the visitor into a **Carbon-Obsidian Performance Lab** without sacrificing Day Mode (`data-theme="light"`) legibility or Lighthouse 100/100 performance.
3. **Clear, Effortless Guided UX + Touch-Before-You-Buy:** Any user—technical or non-technical—must understand the entire AZM journey in 3 seconds and be able to **experience** AZM's interactive goal engine, live anatomical activation map, 42-day progression model, and live 3-1-1 Web Audio tempo pacer _before_ subscribing.

---

## 2. Architectural Decisions & Implementation Ledger

### 2.1 Bespoke Geometric AZM Emblem (`AZM-01`)

- **File:** `apps/web/src/components/ui/azm-portal-glyph.tsx`
- **Decision:** Created a pure, zero-dependency inline React SVG `<AzmPortalGlyph />` depicting the double-chevron kinetic energy mark (`viewBox="0 0 24 24"`, `currentColor` + `aria-hidden="true"`).
- **Invariant:** Works seamlessly across Dark Mode (`#ffd000` accent on obsidian) and Light Mode (`var(--accent-fg)` / dark obsidian contrast) with zero external network requests.

### 2.2 Sculpted Header Portal Pill (`AZM-02`)

- **Files:** `apps/web/src/components/site-header.tsx`, `apps/web/src/components/site-header.module.css`
- **Decision:** Replaced the plain text link for `/online` with a sculpted `.azmPortal` obsidian-gold pill housing `<AzmPortalGlyph />`, the clean brand label (`عَزْم` / `AZM`), a subtle GPU-composited specular sheen sweep (`transform: translateX(...)`), and a calm cyan live-telemetry pulse dot.
- **Performance & Accessibility:** Pure CSS transforms/opacity (zero layout thrash), honors `@media (prefers-reduced-motion: reduce)`, and maintains WCAG AA+ contrast in both `:root` (Dark) and `:root[data-theme="light"]`.

### 2.3 Mobile Bottom TabBar Centerpiece Orb (`AZM-03`)

- **Files:** `apps/web/src/components/tab-bar.tsx`, `apps/web/src/components/tab-bar.module.css`
- **Decision:** Elevated the center slot of the mobile bottom navigation into a floating glowing **AZM Orb** (`الرئيسية · العضويات · [⚡ عَزْم] · الحجوزات · حسابي`) linking directly to `/online`.
- **Day-Mode Safety:** Active tab colors strictly reference `var(--accent-fg)` rather than raw `#ffd000` so Light Mode contrast remains crisp.

### 2.4 Carbon-Obsidian Performance Lab Atmosphere (`AZM-04`)

- **File:** `apps/web/src/app/[locale]/online/[[...screen]]/online.css`
- **Decision:** Applied a lightweight CSS radial horizon glow (gold + subtle telemetry cyan) and micro-grid backdrop onto `.mo` (the `/online` shell). Explicitly overridden on `:root[data-theme="light"] .mo` to preserve a clean daylight athletic lab surface.
- **Performance:** Zero `<canvas>` loops, zero WebGL bundle overhead, zero CLS.

### 2.5 Guided 3-Step Strip & Interactive `AzmLiveLab` Cockpit (`AZM-05`)

- **Files:** `apps/web/src/features/online/azm-live-lab.tsx`, `apps/web/src/features/online/azm-live-lab.module.css`, `apps/web/src/features/online/landing.tsx`
- **Decision:** Mounted `<AzmLiveLab offerHref="#subscribe" />` immediately beneath `<Hero />` on `/online`:
  1. **`GuidedJourneyStrip`:** 3 ultra-clear numbered steps (`1. اختر هدفك` → `2. استلم خطتك وتوأمك الرقمي` → `3. تدرّب بإيقاع ذكي وتابع تقدّمك`) so every visitor immediately grasps how AZM works.
  2. **4 Interactive Sports-Science Goals (`LAB_GOALS`):** `حرق الدهون` (Fat Loss), `بناء العضل` (Hypertrophy), `القوة والأداء` (Strength), and `الاستشفاء والمرونة` (Recovery).
  3. **`BiomechanicalFigure` SVG:** Interactive dual-zone anatomical silhouette illuminating primary (gold) and secondary (cyan) muscle groups in real time as the visitor switches goals.
  4. **`LabTelemetry` Panel:** Displays session duration, tempo (`3-1-1` / `4-1-1` / `2-1-2`), protein target, weekly cadence, an SVG 42-day progression curve, a **1-tap live Web Audio 3-1-1 Tempo Pacer** (`useDemoPacer` with `AudioContext` 660Hz/880Hz ticks + automatic cleanup), and a goal-tailored CTA linking to `#subscribe`.
- **Engineering Hygiene:** Strictly `"use client"` with zero dictionary imports (`content-consumers.test.ts` compliant), zero non-null assertions, and decomposed sub-components (`GuidedJourneyStrip`, `BiomechanicalFigure`, `LabTelemetry`, `AzmLiveLab`) all under ESLint's `max-lines-per-function: 60` ceiling.

---

## 3. Verification Proof (`v2.3.0`)

All strict quality and architectural gates passed with zero errors and zero warnings:

- **Formatting:** `pnpm exec prettier --write` clean across all 9 touched files.
- **Lint:** `pnpm --filter @masar/web exec eslint --max-warnings 0` on all 5 TSX files → **0 errors, 0 warnings**.
- **TypeScript:** `pnpm --filter @masar/web typecheck` (`next typegen && tsc --noEmit`) → **0 errors**.
- **Automated Guard Suites:** `pnpm --filter @masar/web exec vitest run src/app/text-font.test.ts src/server/content/content-consumers.test.ts src/server/admin/guard-coverage.test.ts` → **959 / 959 tests passed** (`8` font/CSS invariants, `115` admin RBAC guards, `836` content-consumer AST checks).
