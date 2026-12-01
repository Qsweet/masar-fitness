# 🧭 Project Status & Engineering Handoff Log (`masar-fitness`)

> **Current Release Version:** `v2.0.0`  
> **Last Updated:** `2026-12-01`  
> **Database Schema Level:** `35 Prisma Migrations` (PostgreSQL 16 + Prisma 7.10.1)  
> **Quality Status:** `1,490 / 1,490` Tests Passing · `0` TypeScript Errors · `0` ESLint Errors/Warnings

---

## 1. System Overview & Monorepo Map

This repository powers the unified **Masar Al-Abtal (مسار الأبطال)** club platform, the **AZM (عَزْم)** digital training & nutrition portal, and the **Full Dynamic Admin Panel (`/admin`)**.

| Package / Directory | Responsibility |
| :--- | :--- |
| `packages/domain` | Pure business logic, zero DB/Next.js dependencies (pricing, VAT, state machines, Digital Twin, Gamification, Coaching & Biomechanics engine, RBAC permissions). |
| `packages/db` | Prisma 7 schema (`schema.prisma`), 35 SQL migrations, seeds, staff CLI, and Outbox Worker (`prisma/dispatch-digital-delivery.ts`). |
| `packages/payments` | Payment gateway adapters (Moyasar + local Fake provider) and webhook verification. |
| `packages/tracking` | Server-side conversion & analytics payloads (Meta, GA4, TikTok, Snap, X, OpenAI). |
| `apps/web` | Next.js 16 (App Router) web app: Public Club (`/`), AZM Portal (`/online/*`), and Admin Panel (`/admin/*` + `/admin/online/*`). |
| `deploy/` | Production Docker + Caddy + systemd auto-deploy stack (`compose.yml`, `Dockerfile`, `bootstrap.sh`, `update.sh`, `masar-update.timer`). |

---

## 2. Module Status Matrix

| Module | Route(s) | Admin Dynamic? | Status |
| :--- | :--- | :---: | :---: |
| **Masar Public Club & Store** | `/`, `/memberships`, `/checkout`, `/account` | ✅ `/admin/content` & `/admin/sales` | Verified |
| **AZM Landing & Onboarding** | `/online`, `/online/survey/*` | ✅ `/admin/online/programs` | Verified |
| **AZM Daily Hub & Digital Twin** | `/online/today` | ✅ `/admin/online/programs` | Verified |
| **AZM Workout Arena & PoseCoach** | `/online/workout` | ✅ Dynamic biomechanics & `imageUrl` | Verified |
| **AZM Nutrition, Shopping & Coach** | `/online/plan` | ✅ `/admin/online/cases` & `programs` | Verified |
| **AZM Progress & Weight Chart** | `/online/week`, `/online/account` | ✅ `/admin/online/enrollments` | Verified |
| **Admin Panel + 2FA/TOTP + Audit** | `/admin/*`, `/admin/online/*` | ✅ Full RBAC (`115/115` AST Guard) | Verified |

---

## 3. Local Development Quickstart

```powershell
# 1. Start PostgreSQL 16 (Docker)
docker compose up -d db

# 2. Apply migrations & regenerate Prisma Client
pnpm --filter @masar/db exec prisma migrate deploy
pnpm --filter @masar/db exec prisma generate

# 3. Start Next.js dev server
pnpm --filter @masar/web dev

# 4. Run full quality gate before any commit/push
pnpm -r typecheck
pnpm lint
pnpm --filter @masar/domain test
```

> **Note:** Local secrets live strictly in `apps/web/.env.local` (gitignored). Never commit `.env*` files.

---

## 4. VPS Auto-Deployment Architecture (Hostinger Ubuntu 26.04)

This repository includes a built-in pull-based zero-manual-upload deployment pipeline in `deploy/`:
- **One-time server bootstrap:** `deploy/bootstrap.sh` clones the repo to `/opt/masar`, configures `deploy/.env`, and installs `masar-update.timer`.
- **Automatic continuous deployment:** Every **2 minutes**, `deploy/update.sh` checks `git fetch origin main`. If a new commit was pushed:
  1. Acquires `/var/lock/masar-update.lock` (skips safely if a backup is running).
  2. Resets to `origin/main` and sets `APP_VERSION` to the short git commit SHA.
  3. Runs `docker compose -f /opt/masar/deploy/compose.yml --env-file /opt/masar/deploy/.env up -d --build --remove-orphans`.
  4. `deploy/start.sh` runs `prisma migrate deploy` automatically before serving traffic via Caddy HTTPS.

---

## 5. What's Next (Prioritized Roadmap)

- [ ] **P1 — VPS First-Time Bootstrap:** Connect Hostinger VPS (`187.7.74.194`), configure `deploy/.env` with fresh production secrets (`ADMIN_SECRET_KEY`, `ONLINE_DATA_KEY`, `DATABASE_URL`, `SITE_URL`), and enable `masar-update.timer` + UFW firewall + automated backups.
- [ ] **P1 — SonarQube Cloud CI Link:** Authenticate `sonar auth login -o <org-key>` and run `sonar init` for continuous static security scanning.
- [ ] **P2 — AZM Copy CMS Binding:** Optionally bind static labels in `online-ar.ts` into `/admin/content/texts` for live copy editing.
- [ ] **P2 — 4-Week Progressive Overload Mesocycle:** Auto-suggest next target weight/reps from previous week's `DigitalWorkoutSet` history.
- [ ] **P3 — External Connectors for Outbox Worker:** Wire WhatsApp/Email/Daftra credentials into `dispatch-digital-delivery.ts` cron job.
