# Changelog — Masar Al-Abtal & AZM (`masar-fitness`)

All notable changes to this project are documented in this file.  
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

---

## [2.0.0] — 2026-12-01

### Added
- **AZM Digital Portal (`/online`) — Full Integration & Evolution:**
  - **Digital Twin Engine & Cinematic HUD (`@masar/domain` + `/online/today`):** Acute load, 7-day load, training impact, recovery score, muscle readiness segments, encrypted morning readiness check-in (`AES-256-GCM`), and reactive recovery/rank aura.
  - **Next-Action Single-Mission Hero (`NextActionHero`):** Clear above-the-fold mission card directing subscribers to their immediate next step (`Survey` -> `Today's Workout` -> `Meals & Hydration` -> `Weekly Progress`).
  - **Cinematic Workout Arena (`/online/workout`):** Dynamic per-session biomechanics (primary/secondary muscles, prescription, form cues, 3 interactive phases, rest timer, live set logger, and optional on-device 3-1-1 `PoseCoach` + local alignment camera).
  - **Gamification, Hydration & Coach Cases:** XP, ranks (`starter` -> `fighter` -> `champion` -> `elite`), daily streaks, 6 badges, daily water & protein trackers, auto-generated weekly shopping list, interactive SVG weight trend chart, and subscriber-to-coach support cases.
  - **Outbox Worker (`packages/db/prisma/dispatch-digital-delivery.ts`):** Safe concurrent processor using `FOR UPDATE SKIP LOCKED`.
- **Full Dynamic Admin Control Panel for AZM (`/admin/online`):**
  - `/admin/online` — Live AZM KPIs (published offers, active enrollments, open coach cases, logged sets).
  - `/admin/online/programs` — Dynamic JSON/goals editor for `DigitalOffer.content` (sessions, meals, biomechanics, `imageUrl`, hydration & protein goals) validated with Zod 4 + `AuditLog`.
  - `/admin/online/cases` — Coach Support Inbox with club-scoped anti-IDOR protection, instant replies, and `AuditLog`.
  - `/admin/online/enrollments` — Subscriber progress, survey status, logged sets, and expiry tracking.
  - Sidebar navigation group `عَزْم الرقمي` with full RBAC (`requireStaff`) and AST guard coverage (`115/115`).
- **Database Migrations (`35` total):**
  - `20261211090000_digital_programs`
  - `20261212090000_digital_readiness_and_sets`
  - `20261213090000_digital_hydration_and_cases`
- **Masar Al-Abtal Brand & Theme Overhaul:**
  - Obsidian & Championship Gold design system with full **Night & Day Mode** (`[data-theme="light"]`, WCAG AA+ contrast across both Masar & AZM).
  - `MASAR FIT AI` instant fitness assessment calculator + `/account` member portal.
  - Parent-brand unification: AZM explicitly endorsed as `أحد برامج مسار الأبطال` with persistent `موقع مسار الأبطال` return button and parent footer.

### Changed
- Redesigned `/online/survey/*` into a centered, mobile-first Obsidian-Gold wizard with 56px+ thumb-zone choice cards and horizontal scroll-snap steppers on mobile.
- Extended `programSchema` (`apps/web/src/features/online/model.ts`) with optional `biomechanics`, `imageUrl`, and `goals` fields (100% backward compatible).

### Fixed
- Fixed RTL label reversal on Digital Twin stage (`dir="ltr"` overlay so labels align over the correct figures).
- Fixed Day Mode contrast bugs (dark card backgrounds with flipped dark text, bright yellow text on white surfaces).
- Fixed relative CSS module import paths in `/admin/online/{programs,cases,enrollments}/page.tsx`.
- Removed orphaned `coach-journey-bar` component files.

---

## [1.0.0] — Initial Baseline
- Core Masar Al-Abtal club web platform, dynamic `/admin` CMS & Sales catalog, Moyasar payments integration, 2FA/TOTP staff security, and PostgreSQL 16 + Prisma 7 foundation.
