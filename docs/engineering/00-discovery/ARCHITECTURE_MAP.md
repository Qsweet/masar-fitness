# Architecture Map — Phase Zero Discovery

- **Baseline:** branch `claude/engineering-audit-v1`, commit `6c75049` (2026-12-23).
- **Method:** static inspection (`git grep`, file reads, `package.json` dependency graphs). No build or runtime measurement. Facts taken from the prior audit are cited by id (`EA-NNN`, `docs/audit/ENGINEERING_AUDIT.md`) or by `docs/audit/ARCHITECTURE.md`.
- **Path shorthand:** `web/` = `apps/web/src/`.

## 1. System context (C4 level 1)

```mermaid
flowchart TB
  visitor["Visitor / club customer"]
  member["Yalla Start member"]
  partner["Partner (perks redeemer)"]
  staff["Club staff / owner"]

  system["Masar platform<br/>(one Next.js application + PostgreSQL)"]

  moyasar["Moyasar<br/>hosted card / mada / Apple Pay page"]
  bnpl["Tabby and Tamara<br/>instalments"]
  msg["Messaging webhook<br/>(WhatsApp / SMS gateway, operator-chosen)"]
  mail["Mail HTTP API<br/>(sign-in links)"]
  ads["GA4, GTM, Google Ads, Meta, Snapchat,<br/>TikTok, X, OpenAI ads"]
  search["Search engines<br/>(sitemaps, IndexNow)"]
  cdn["jsDelivr + Google Cloud Storage<br/>(MediaPipe WASM and models)"]
  backup["restic repository<br/>(S3-compatible or other)"]
  crm["CRM (separate repository)"]

  visitor --> system
  member --> system
  partner --> system
  staff --> system
  system --> moyasar
  moyasar -- "webhook + browser return" --> system
  system --> bnpl
  bnpl -- "webhook" --> system
  system --> msg
  system --> mail
  system --> ads
  visitor -. "browser tags (with consent)" .-> ads
  system --> search
  member -. "browser fetch at scan time" .-> cdn
  system --> backup
  crm -. "no integration in this repository" .- system
```

## 2. Containers (C4 level 2)

```mermaid
flowchart TB
  subgraph host["Single production host (Docker Compose project masar)"]
    caddy["caddy:2-alpine<br/>TLS, reverse proxy :80/:443"]
    subgraph app["app container (node:22, next start)"]
      proxy["proxy.ts<br/>CSP nonce, host rewrite, noindex, attribution"]
      rsc["App Router pages<br/>(server components)"]
      actions["Server Actions (44 files)"]
      routes["Route handlers (12)<br/>health, media, webhooks, feeds, exports"]
      workers["CLI workers via docker compose exec<br/>reconcile, expire, tracking dispatch/purge"]
    end
    db[("db container<br/>PostgreSQL 16")]
    media[("volume media-data")]
    bk["backup container<br/>restic (profile backup)"]
    timers["host systemd timers"]
    lab["lab project masar_lab<br/>preview app + isolated PostgreSQL"]
  end

  internet(("Internet")) --> caddy --> proxy
  proxy --> rsc
  proxy --> routes
  rsc --> actions
  rsc --> db
  actions --> db
  routes --> db
  routes --> media
  workers --> db
  timers --> workers
  timers --> bk
  bk --> db
  bk --> media
  lab -. "shares host and Caddy (EA-066)" .-> caddy
```

There is one deployable unit. Workers are not separate services: they are scripts executed inside the running `app` container (`deploy/*/systemd/*.service`).

## 3. Package dependency graph

Verified from `package.json` `dependencies` and from import statements (`git grep -hoE 'from "@masar/…"'`).

```mermaid
flowchart LR
  web["@masar/web"]
  payments["@masar/payments"]
  tracking["@masar/tracking"]
  db["@masar/db"]
  domain["@masar/domain"]

  web --> payments
  web --> tracking
  web --> db
  web --> domain
  payments --> db
  payments --> domain
  tracking --> db
  tracking --> domain
  db --> domain
```

| Check                                      | Result                                                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Circular dependencies between packages     | **None.** The graph is a DAG: `domain` ← `db` ← {`payments`, `tracking`} ← `web`. `domain` imports no workspace package.                                   |
| Packages importing from `apps/web` or `@/` | 0 files (`git grep -lE 'from "(@/\|.*apps/web)' -- packages`).                                                                                             |
| Relative imports crossing package roots    | 0 (`git grep` for `../../packages`, `../db/src`, etc.).                                                                                                    |
| `domain` purity                            | Enforced by lint (`no-restricted-imports` in `eslint.config.mjs`); no `@masar/*`, `next`, `react` or Prisma import found.                                  |
| File-level cycle analysis (madge / dpdm)   | **Not run.** Neither tool is installed (`ls node_modules/.bin \| grep -iE 'madge\|dpdm\|depcruise'` is empty) and nothing was installed for this document. |
| Import volume into `web`                   | `@masar/domain` 375 imports, `@masar/db` 245 (+25 test-support), `@masar/payments` 16, `@masar/tracking` 2.                                                |

## 4. Layers inside `apps/web`

```mermaid
flowchart TB
  subgraph weblayers["apps/web/src"]
    proxy["proxy.ts"]
    app["app/ (routes, pages, layouts)"]
    features["features/online (Yalla Start UI)"]
    components["components/ (club, checkout, admin, tracking, ui)"]
    server["server/ (server-only logic, actions, env, http)"]
    config["config/, i18n/, content/, lib/"]
  end
  domain["@masar/domain"]
  db["@masar/db"]
  payments["@masar/payments"]
  tracking["@masar/tracking"]

  proxy --> server
  app --> features
  app --> components
  app --> server
  features --> components
  features --> server
  components --> server
  server -. "23 files import UI modules" .-> components
  server -. "11 files" .-> features
  app -. "31 files call getDb() directly" .-> db
  server --> domain
  server --> db
  server --> payments
  server --> tracking
  components --> domain
```

Measured coupling (`git grep -l`, non-test files):

| Edge                                          | Files                 | Comment                                                                                                                                         |
| --------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `components` → `@/server/*`                   | 90                    | Expected for server components and Server Action imports.                                                                                       |
| `features` → `@/server/*`                     | 26                    | Same.                                                                                                                                           |
| `server` → `@/components/*`                   | 12                    | **Inverted dependency.** Mostly view-model types and static data (`plan-view`, `offer-view`, `store-showcase-data`, `tracking/types`).          |
| `server` → `@/features/online/*`              | 11                    | **Inverted dependency.** `features/online/model` (11 imports), `survey-flow`, `food-catalog` hold schemas and data that server code depends on. |
| `app` / `components` / `features` → `getDb()` | 31                    | Pages and export routes query the database directly, bypassing `server/`.                                                                       |
| Direct Prisma calls in `apps/web/src`         | 149 calls in 50 files | `server/online` 54, `server/admin` 35, `server/account` 8, `server/wallet` 6, `app/admin` 5; these are data operations outside `packages/db`.   |

## 5. Where business rules live, and where they leak

**Intended home (and mostly respected):**

| Rule family                                          | Location                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Money, VAT, rounding, pricing, coupons               | `packages/domain/src/money.ts`, `rounding.ts`, `commerce/`, `catalog/`                     |
| Order / membership lifecycle, settlement decision    | `packages/domain/src/commerce`, `payments`; `packages/db/src/commerce/mark-order-paid.ts`  |
| Yalla Start formulas (profile, body scan, form scan) | `packages/domain/src/online`                                                               |
| Tracking consent, retry and retention decisions      | `packages/domain/src/tracking`                                                             |
| Staff permissions                                    | `packages/domain/src/staff`; guard coverage test `web/server/admin/guard-coverage.test.ts` |

**Leaks found at this commit (concrete, each verified in the file):**

| #   | Leak                                                                                                                                                                                                            | Path                                                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Referral reward ("+7 days / wallet credit"), a fallback code and a **hard-coded hosting-provider hostname** in the share link, all inside a client component. `SITE_URL` is not used, contrary to Decision 132. | `web/components/account/member-referral-card.tsx:19,27,42,56`                                                                         |
| 2   | Per-day price derived in the UI layer with `Math.round(totalMinor / accessDays)`, outside `money()`.                                                                                                            | `web/features/online/landing-price.ts:4`                                                                                              |
| 3   | Competitor price range written as a literal in a marketing component.                                                                                                                                           | `web/features/online/landing-proof.tsx:81`                                                                                            |
| 4   | Halala-to-riyal conversion re-implemented locally: `const HALALA_PER_SAR = 100` is declared in 17 files, 14 of them in `apps/web` (pages, components, export routes).                                           | e.g. `web/components/account/member-wallet-card.tsx:10`, `web/app/admin/(panel)/sales/orders/export/route.ts:6`                       |
| 5   | Payment-method availability decided in UI components by reading `process.env` directly.                                                                                                                         | `web/components/checkout/payment-panel.tsx:17`, `web/features/online/store-payment.tsx:144`, `store-checkout.tsx:154`, `frame.tsx:46` |
| 6   | Payment-method labels and hints in both languages hard-coded in a component (project rule: all customer text from dictionaries).                                                                                | `web/components/checkout/payment-method-picker.tsx:25-45`                                                                             |
| 7   | Eligibility-tier labels, placeholder codes and a **sample-data fallback when the offers table is empty or the query fails** in server code.                                                                     | `web/server/store/queries.ts:10-22,50-64`, `web/components/store/store-showcase-data.ts` (EA-050)                                     |
| 8   | Page title, description and lead copy written inline in a page.                                                                                                                                                 | `web/app/[locale]/store/page.tsx:16-40`                                                                                               |
| 9   | Financial settlement logic for wallet and instalments in the app layer rather than `packages/db` / the provider port.                                                                                           | `web/server/wallet/pay-order.ts`, `web/server/payments/bnpl-runtime.ts`, `bnpl-settlement.ts` (EA-001, EA-003)                        |
| 10  | Environment access outside the validated `getEnv()`: 25 non-test files under `web/` read `process.env` directly.                                                                                                | e.g. `web/server/online/config.ts`, `web/server/messaging/transport.ts`, `web/server/online/vault.ts` (EA-056)                        |
| 11  | Sign-in e-mail HTML, subject and provider detection embedded in a Server Action.                                                                                                                                | `web/server/online/auth-actions.ts:16-41`                                                                                             |
| 12  | Yalla Start schemas and catalogues that the server depends on live in the UI feature folder.                                                                                                                    | `web/features/online/model.ts`, `survey-flow.ts`, `food-catalog.ts`                                                                   |

Indicator (heuristic, Arabic literals on non-comment lines of `.tsx` files): `features/online` 45 of 52 files, `components` 24 of 250, `app` 15 of 106. This overstates slightly (it also matches `aria-label` defaults) but shows that dictionary discipline holds for the club UI and not for Yalla Start, the partner store and parts of admin (EA-055).

## 6. Multi-brand structure today

The data model has a tenant entity, `Club` (`packages/db/prisma/schema.prisma:15`), referenced by 33 models. **Brands are not tenants:** both brands run inside a single club row, and Yalla Start is modelled as a product kind (`ProductKind.digital_program` + `DigitalOffer`), not as a second club or a brand entity. There is no `brand` column or type anywhere in the schema.

| Dimension              | MastersWay (club)                                                                                 | Yalla Start                                                                                                                                                            | Shared / separation quality                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Routes                 | `web/app/[locale]/*` (`ar`, `en`)                                                                 | `web/app/[locale]/online/[[...screen]]/page.tsx` (Arabic only, one catch-all for 13 screens; EA-053)                                                                   | Same app, same layout root.                                                                                                   |
| Hostnames              | `SITE_URL` origin                                                                                 | Hard-coded host set plus `YALLA_START_DOMAIN`; only `/` is rewritten to `/ar/online` (`web/proxy.ts:65-80,190-197`)                                                    | **Weak.** Every club path is also served on the Yalla Start host (EA-051); robots and sitemap do not vary by host (EA-077).   |
| Theme / tokens         | `web/app/globals.css`, CSS Modules                                                                | Global stylesheets beside the page (`online.css`, `landing.css`, `member-shell.css`, `yalla-pages.css`, `online-mobile-native.css`) + CSS Modules in `features/online` | Separate files, no shared token contract; Yalla Start styles are global class names (`mo-*`).                                 |
| Logo / brand component | `web/components/ui/logo.tsx`, `web/assets/brand`                                                  | `web/features/online/brand.tsx`, dictionary `online-brand-ar.ts`                                                                                                       | Separate.                                                                                                                     |
| Content                | Dictionaries `*-ar.ts`/`*-en.ts` + CMS with release cycle (`ContentRelease`, `ContentDraftEntry`) | Dictionaries `online-*.ts` (Arabic only) + `web/server/online/cms.ts`                                                                                                  | Shared CMS tables; Yalla Start public content is read from the **draft** table, bypassing publish (EA-054).                   |
| Catalogue / offers     | `Product` kinds `membership`, `assessed_service`, `addon`; `ShowcaseOffer`                        | `Product` kind `digital_program` + `DigitalOffer`; `web/server/online/offers.ts`                                                                                       | One catalogue. The Yalla Start offer query filters by kind and slug only, **not by `clubId`**.                                |
| Pricing                | `ProductVersion.priceMinor`, promotions, `quoteCart`                                              | Same tables and `quoteCart`                                                                                                                                            | Fully shared engine.                                                                                                          |
| Checkout UI            | `/cart`, `/checkout/*` (`web/components/checkout`)                                                | `/online` screens `store`, `program`, `payment`, `status` (`web/features/online/store*.tsx`)                                                                           | Two front-ends, one order pipeline.                                                                                           |
| Customer identity      | `Customer` (mobile number, unique per club), OTP, `CustomerSession`                               | `DigitalEnrollment` (e-mail, keyed by order), purchase cookie or e-mail claim                                                                                          | **Separate identities, no link.** A person buying both is two unrelated records. Perks tiers (`any_active_member`) span both. |
| Member area            | `/account`                                                                                        | `/online/today` … `/online/account`                                                                                                                                    | Separate UIs and cookies (`masar_customer_session` vs `__Host-masar_online_session`).                                         |
| Payment configuration  | `PAYMENTS_*`, `MOYASAR_*`, `TABBY_*`, `TAMARA_*`                                                  | Same variables, same merchant accounts, same webhook endpoint                                                                                                          | Fully shared; no per-brand merchant, descriptor or settlement split.                                                          |
| Analytics              | `TrackingIntegration` per club; tags on public pages                                              | Same integrations; tags are blocked on member screens and allowed on `/online` and `/online/program/*` (`web/proxy.ts:93-119`)                                         | Shared pixels and conversion destinations; no brand dimension in purchase payloads was found.                                 |
| Admin                  | `/admin/sales`, `/admin/content`, …                                                               | `/admin/online/*`                                                                                                                                                      | One panel, one staff role model.                                                                                              |
| Code ownership         | —                                                                                                 | `web/features/online` is a declared separate ownership zone (`CLAUDE.md`)                                                                                              | Organisational boundary exists; technical boundary is partial (see §4).                                                       |

**Identity models** (from `docs/audit/ARCHITECTURE.md` §4, re-confirmed by file presence): staff (password + TOTP, DB session), club customer (mobile OTP, DB session), Yalla Start member (purchase cookie or e-mail proof, order-bound session), partner (slug + PIN, stateless HMAC cookie, 12 h; `web/server/partner/session.ts`).

## 7. Modular-monolith fitness

**Verdict: a sound modular monolith at package level; modularity erodes inside `apps/web` for the newer modules.**

Strengths (evidence):

- Acyclic package graph with a lint-enforced pure domain (§3).
- A real provider port with a fake adapter (`packages/payments/src/port.ts`, `fake/`), injected `fetch` and clock throughout payments and tracking.
- Transactional outbox for conversions (`packages/db/src/tracking/enqueue.ts` called inside `mark-order-paid.ts:220`).
- Boot-time environment validation (`web/server/env/parse-env.ts`, 295 lines, six test files).
- Enforced size limits and zero lint suppressions.
- 69 database integration test files covering commerce, payments, content, staff.

Specific boundary violations:

| #   | Violation                                                                                                     | Evidence                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | Second settlement path outside the payment port (no `payment_attempt`, no reconciliation)                     | `web/server/payments/bnpl-runtime.ts`; EA-003, EA-095                            |
| 2   | Wallet settlement logic in the app layer                                                                      | `web/server/wallet/pay-order.ts`; EA-001, EA-013                                 |
| 3   | Data access bypasses `packages/db`: 149 direct Prisma calls in `apps/web`, 54 of them in `server/online`      | §4                                                                               |
| 4   | `server` depends on UI folders (23 files)                                                                     | §4                                                                               |
| 5   | Configuration read outside the validated env module (25 files)                                                | §5 item 10                                                                       |
| 6   | Workers run from `packages/db/prisma/*.ts` scripts that embed integration logic (HTTP calls, env parsing)     | `packages/db/prisma/dispatch-digital-delivery.ts`, `recover-abandoned-orders.ts` |
| 7   | "Site club" is resolved as "oldest club" or `findFirst()` rather than by configuration                        | `web/server/content/site-content.ts:38`, `web/server/store/queries.ts:53`        |
| 8   | Brand is implicit (product kind + URL prefix + host set), so cross-brand isolation cannot be asserted in data | §6                                                                               |
| 9   | Per-process state (rate limiter, tracking config cache) assumes a single instance                             | `web/server/rate-limit/fixed-window.ts`, `web/server/tracking/site-config.ts`    |
| 10  | One catch-all route multiplexes public and authenticated Yalla Start screens                                  | `web/app/[locale]/online/[[...screen]]/page.tsx`; EA-053                         |

## 8. Monorepo versus separate repositories

**Recommendation: keep one monorepo and one deployable; do not split by brand now.** Make the brand boundary explicit inside the monorepo first.

| Option                                                             | Benefits                                                                                                                        | Costs / risks                                                                                                                                                                                |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Monorepo, one app (current), with explicit modules**          | Atomic changes across schema, domain and UI; one CI; one migration history; lowest operating cost for a single-host deployment. | Requires discipline: import-boundary lint rules, moving Yalla Start server logic and schemas out of UI folders, a brand/tenant key in data.                                                  |
| B. Monorepo, two apps (`apps/club`, `apps/start`) sharing packages | Independent deploys and release cadence per brand; clean host separation; smaller blast radius.                                 | Shared database and order pipeline still couple them; shared UI must be extracted into a package first; duplicate proxy/CSP/session code; doubles build and runtime footprint on one host.   |
| C. Separate repositories per brand                                 | Clear ownership for a sale or spin-off of one brand.                                                                            | Shared packages must be versioned and published; schema ownership becomes ambiguous (one database); cross-repo changes for every pricing or payment change; weakest fit to current coupling. |

Rationale from the code: both brands share one `Club`, one catalogue, one order and payment pipeline, one admin panel and one set of merchant accounts (§6). Splitting repositories before that shared core has stable, versioned interfaces would turn every commerce change into a multi-repo change. Option B becomes reasonable once (1) brand is a first-class key in data and configuration, (2) `features/online` no longer exports modules consumed by `server/`, and (3) shared UI lives in a package.

## 9. Observations

1. **Brand is not a data concept** (§6): no schema field distinguishes the brands, and the Yalla Start offer query is not club-scoped (`web/server/online/offers.ts`).
2. **A hosting-provider hostname is hard-coded in a customer-facing share link** (`web/components/account/member-referral-card.tsx:42`); the owned-domain guard test only blocks one specific forbidden host and a `SITE_URL ??` fallback pattern, so this passes.
3. **Dependency direction is inverted in 23 server files** that import from `components/` or `features/` (§4).
4. **Two settlement paths** exist for money (port-based Moyasar; ad-hoc instalments and wallet) (§7 items 1–2).
5. **The data-access boundary is porous**: 31 UI-layer files call `getDb()` and 149 Prisma calls live in the app (§4).
6. **Yalla Start host isolation is a single rewrite rule**, leaving duplicate content across hosts and a post-payment session risk when hosts differ (EA-021, EA-051).
7. **Text and money formatting are duplicated** (17 `HALALA_PER_SAR` declarations; inline bilingual strings in the perks store and payment picker).
8. **No tooling enforces intra-app layering or detects file-level cycles** (no madge/dependency-cruiser; lint has only the `domain` restriction).

## 10. Not determined

- File-level import cycles inside `apps/web` (tool not installed; not run).
- Runtime behaviour of CSP/Permissions-Policy across soft navigation into `/online` (EA-052), and actual production values of `SITE_URL` / `YALLA_START_DOMAIN`.
- Whether the production database contains more than one `clubs` row.
