# Technology Stack — Phase Zero Discovery

- **Baseline:** branch `claude/engineering-audit-v1`, commit `6c75049` (2026-12-23).
- **Method:** read from `package.json` files, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig*.json`, `eslint.config.mjs`, `.github/workflows/ci.yml`, `deploy/*`. Nothing was installed, built or executed.

## 1. Runtime and tooling

| Concern         | Choice              | Version / pin                                                                                         | Source                                        |
| --------------- | ------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Runtime         | Node.js             | `engines.node >=22.12`; `.nvmrc` = `22`; image `node:22-bookworm-slim` (tag, not digest)              | `package.json`, `.nvmrc`, `deploy/Dockerfile` |
| Package manager | pnpm (via Corepack) | `packageManager: pnpm@10.28.0`; lockfile format 9.0; `--frozen-lockfile` in CI and Docker             | `package.json`, `pnpm-lock.yaml`              |
| Language        | TypeScript          | 6.0.3; packages are consumed as TypeScript source (`exports` → `./src/index.ts`, `transpilePackages`) | `package.json`, `apps/web/next.config.ts`     |
| Module system   | ESM                 | `"type": "module"` in every package                                                                   | `*/package.json`                              |
| Script runner   | tsx                 | 4.23.15 (workers and seeds run from source in the production container)                               | `packages/*/package.json`                     |

## 2. Application frameworks and libraries (exact versions)

| Layer             | Library                                                       | Version                                                                        | Where                                              |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------- |
| Web framework     | `next` (App Router, `proxy.ts`)                               | 16.4.6                                                                         | `apps/web`                                         |
| UI                | `react`, `react-dom`                                          | 19.3.1                                                                         | `apps/web`                                         |
| Validation        | `zod`                                                         | 4.6.7                                                                          | `apps/web`                                         |
| Image processing  | `sharp`                                                       | 0.35.5                                                                         | `apps/web` (media upload)                          |
| QR codes          | `uqr`                                                         | 0.1.3                                                                          | `apps/web` (member pass)                           |
| Pose estimation   | `@mediapipe/tasks-vision`                                     | `^1.3.0` (resolved 1.3.0) — the only caret range among production dependencies | `apps/web` (Yalla Start scans)                     |
| Server-only guard | `server-only`                                                 | 0.0.1                                                                          | `apps/web`                                         |
| ORM               | `@prisma/client`, `prisma`, `@prisma/adapter-pg`              | 7.10.1                                                                         | `packages/db`                                      |
| PostgreSQL driver | `pg` (transitive)                                             | 8.23.1                                                                         | lockfile                                           |
| Styling           | CSS Modules + global CSS with design tokens; no CSS framework | —                                                                              | `apps/web/src/app/globals.css`, 130 `*.module.css` |
| Fonts             | Alexandria, self-hosted via `next/font/local`                 | —                                                                              | `apps/web/src/app/fonts.ts`                        |
| i18n              | In-house typed dictionaries (`ar` reference, `en`)            | —                                                                              | `apps/web/src/i18n`                                |
| State management  | None (React state + Server Actions)                           | —                                                                              | —                                                  |

Next.js configuration highlights (`apps/web/next.config.ts`): `reactStrictMode`, `poweredByHeader: false`, AVIF/WebP images, static security headers (HSTS two years, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`), per-request nonce CSP built in `apps/web/src/proxy.ts`.

## 3. TypeScript strictness

Flags enabled in `tsconfig.base.json` (inherited by all five projects):

```json
"strict": true,
"noUncheckedIndexedAccess": true,
"exactOptionalPropertyTypes": true,
"noImplicitOverride": true,
"noFallthroughCasesInSwitch": true,
"noImplicitReturns": true,
"verbatimModuleSyntax": true,
"isolatedModules": true,
"forceConsistentCasingInFileNames": true,
"skipLibCheck": true,
"noEmit": true
```

`target`/`lib` `ES2023`, `module: ESNext`, `moduleResolution: Bundler`. `apps/web/tsconfig.json` adds `allowJs: false`, DOM libs, `jsx: react-jsx`, the `@/*` path alias and includes `src`, `e2e`, `scripts` (tests are type-checked). Not enabled: `noUnusedLocals`, `noUnusedParameters`, `noPropertyAccessFromIndexSignature` (unused code is covered by lint instead).

## 4. Lint rules enforced (`eslint.config.mjs`)

ESLint 10.15.0 flat config; `pnpm lint` runs `next typegen` then `eslint . --max-warnings 0`.

| Rule set / rule                                                                                   | Setting                                                                             |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `@eslint/js` recommended                                                                          | on                                                                                  |
| `typescript-eslint` `strictTypeChecked` + `stylisticTypeChecked`                                  | on, type-aware (`projectService`)                                                   |
| `max-lines-per-function`                                                                          | **60** (blank lines and comments skipped; off in tests and config files)            |
| `max-lines`                                                                                       | **300** per file (blank lines and comments skipped)                                 |
| `complexity`                                                                                      | **10**                                                                              |
| `@typescript-eslint/no-explicit-any`                                                              | error                                                                               |
| `@typescript-eslint/ban-ts-comment`                                                               | error (`ts-expect-error` allowed only with description)                             |
| `@typescript-eslint/no-magic-numbers`                                                             | error (ignores −1, 0, 1, 2, enums, type indexes; off in tests)                      |
| `@typescript-eslint/switch-exhaustiveness-check`                                                  | error                                                                               |
| `@typescript-eslint/consistent-type-imports`                                                      | error (inline type imports)                                                         |
| `no-console`                                                                                      | error (allowed only in `server/logger.ts` and `components/tracking/dev-warning.ts`) |
| `eqeqeq`                                                                                          | error                                                                               |
| `no-restricted-imports` on `packages/domain/**`                                                   | forbids `next`, `react`, `react-dom`, `@masar/db`, `@prisma/*`                      |
| `@next/eslint-plugin-next` recommended + core-web-vitals, `eslint-plugin-react-hooks` recommended | on for `apps/web/**`                                                                |

Not enforced by lint: import boundaries inside `apps/web` (components ↔ server), accessibility rules (`eslint-plugin-jsx-a11y` is not installed; accessibility is checked in Playwright with axe), import cycles.

Suppressions in source: 0 `eslint-disable`, 0 `@ts-ignore`, 0 `@ts-expect-error` (`git grep -c`).

## 5. Formatting

Prettier 3.8.1, `.prettierrc.json` = `{ "printWidth": 100, "trailingComma": "all" }`; `.editorconfig` (UTF-8, LF, 2 spaces). `.prettierignore` excludes the lockfile, generated Prisma client, migrations, test artefacts and Playwright snapshots. `pnpm format:check` is a CI gate.

## 6. Testing tools

| Kind                 | Tool                                                                        | Configuration                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit                 | Vitest 5.1.1                                                                | `vitest.config.ts` per package; `apps/web` stubs `server-only`; `jsdom` 31.0.1 available                                                                                    |
| Integration          | Vitest against real PostgreSQL 16                                           | `vitest.integration.config.ts`; `fileParallelism: false`; root script runs workspaces with `--workspace-concurrency=1`                                                      |
| Browser / end-to-end | Playwright 1.63.0 (Chromium)                                                | `apps/web/playwright.config.ts`: six servers from one production build (default, checkout, payments, admin, preview-admin, indexable), ordered projects, seven screen sizes |
| Accessibility        | `@axe-core/playwright` 4.14.1                                               | `apps/web/e2e/a11y.spec.ts`, `admin-*a11y.spec.ts`                                                                                                                          |
| Backup / restore     | Vitest integration tests driving restic and `pg_dump`                       | `packages/db/src/backup-*.integration.test.ts`; `BACKUP_TESTS_REQUIRED=yes` in CI                                                                                           |
| Shell                | `shellcheck`                                                                | CI step over `deploy/*.sh`, `deploy/backup/*.sh`, `deploy/tracking/*.sh`                                                                                                    |
| Coverage             | **Not configured** (no coverage provider or threshold in any Vitest config) | —                                                                                                                                                                           |

File counts are in `SYSTEM_INVENTORY.md` §2.

## 7. Data layer

- PostgreSQL 16 (`postgres:16-alpine` in production Compose, `postgres:16` in CI and local).
- Prisma 7.10.1 with driver adapter `@prisma/adapter-pg`; client generated into `packages/db/src/generated` on `postinstall`.
- Schema: single file `packages/db/prisma/schema.prisma`, 59 models, 16 enums, UUID v7 keys, `snake_case` table mapping.
- Migrations: 44 SQL migrations, applied by `prisma migrate deploy` inside container start (`deploy/start.sh`, EA-019). Rule: never edit an applied migration (one documented exception, Decision 130).
- Money is stored as integer halalas; arithmetic goes through `money()` in `@masar/domain`.
- Raw SQL is used for locking and queue claims (`FOR UPDATE`, `SKIP LOCKED`) in `packages/db/src`.

## 8. Payments approach

- **No provider SDK and no card fields.** All providers are called over HTTPS with injected `fetch` (`packages/payments/src/moyasar/http.ts`, `packages/payments/src/bnpl/clients.ts`).
- Moyasar: hosted invoice (redirect) behind the `PaymentProvider` port (`packages/payments/src/port.ts`); fake in-memory adapter implements the same port.
- Tabby and Tamara: plain clients outside the port (EA-003).
- Configuration is parsed and validated at boot (`packages/payments/src/config.ts`, `apps/web/src/server/env/parse-env.ts`); `sk_test_`/`sk_live_` prefix checks; `off` by default.

## 9. Deployment stack

| Component     | Detail                                                                                                                                                          |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host          | One Linux VPS, Docker Compose project `masar` (`deploy/compose.yml`)                                                                                            |
| Image         | Single-stage `deploy/Dockerfile` on `node:22-bookworm-slim`; installs all dependencies (including dev), builds, runs as user `node`; not Next.js `standalone`   |
| Reverse proxy | `caddy:2-alpine`, automatic TLS, `encode zstd gzip`, `reverse_proxy app:3000` (`deploy/Caddyfile`, 4 lines)                                                     |
| Database      | `postgres:16-alpine` container with named volume `db-data`; no exposed port                                                                                     |
| Backups       | `restic/restic:0.20.0` pinned by sha256 digest; systemd timers                                                                                                  |
| Release       | Pull-based: `masar-update.timer` runs `deploy/update.sh` every 2 minutes against a tracked branch; alternative image-only promotion via `deploy/lab/promote.py` |
| Scheduling    | Host systemd timers calling `docker compose exec` (see `SYSTEM_INVENTORY.md` §5)                                                                                |
| Secrets       | Host file `deploy/.env` (not in Git), passed as container environment variables                                                                                 |
| Image pinning | Only `restic` and the lab `postgres` image are digest-pinned; `node`, `postgres` (production) and `caddy` use floating tags                                     |

## 10. CI workflow (`.github/workflows/ci.yml`)

Trigger: push to `main`, `claude/**`, `preview-v2`, `staging/**`, and all pull requests. One job `verify` (`ubuntu-latest`, 20-minute timeout, `permissions: contents: read`, concurrency cancel-in-progress), `postgres:16` service.

| #   | Step                                                                                          |
| --- | --------------------------------------------------------------------------------------------- |
| 1   | `actions/checkout@v4`, `pnpm/action-setup@v4`, `actions/setup-node@v4` (`.nvmrc`, pnpm cache) |
| 2   | `pnpm install --frozen-lockfile`                                                              |
| 3   | `pnpm audit --prod --audit-level high`                                                        |
| 4   | `pnpm lint`                                                                                   |
| 5   | `pnpm format:check`                                                                           |
| 6   | `pnpm typecheck`                                                                              |
| 7   | `pnpm test` (unit)                                                                            |
| 8   | `shellcheck -x` on deploy scripts                                                             |
| 9   | Install restic 0.20.0 with checksum verification; check PostgreSQL client tools               |
| 10  | `pnpm db:migrate` + `migrate:status`                                                          |
| 11  | `pnpm test:integration` (`BACKUP_TESTS_REQUIRED=yes`)                                         |
| 12  | `pnpm build`                                                                                  |
| 13  | Install Chromium, `pnpm db:seed:demo`, `pnpm e2e`                                             |
| 14  | Upload `apps/web/screens` artefact (14 days)                                                  |

CI does not build the Docker image, does not run `docker compose config`, produces no coverage report, and does not gate deployment: the workflow comment states that blocking depends on GitHub branch protection, which is not visible from the repository (EA-033, EA-068).

## 11. Dependencies

| Package           | Production deps (external / workspace) | Dev deps |
| ----------------- | -------------------------------------- | -------- |
| root              | 0                                      | 10       |
| `@masar/web`      | 8 / 4                                  | 6        |
| `@masar/db`       | 2 / 1                                  | 2        |
| `@masar/domain`   | 0 / 0                                  | 0        |
| `@masar/payments` | 0 / 2                                  | 1        |
| `@masar/tracking` | 0 / 2                                  | 1        |

Total: 10 direct external production dependencies; 473 resolved packages in the lockfile (`awk` count of the `packages:` section).

Supply-chain controls in `pnpm-workspace.yaml`:

- `onlyBuiltDependencies`: `@prisma/engines`, `prisma`, `esbuild` (no other install scripts run).
- `overrides` (each tied to an advisory in a comment): `effect@<3.22.1 → 3.22.5`, `cross-spawn@<7.1.1 → 7.1.2`, `mysql2@<3.25.0 → 3.27.0`.
- Policy (`CLAUDE.md`): no new dependency without a recorded decision in `docs/DECISIONS.md`.

## 12. Observations

1. **Production image carries dev dependencies and source, and runs TypeScript through `tsx`** for migrations and workers (`deploy/Dockerfile`, `deploy/start.sh`): larger attack surface and image than a multi-stage/standalone build.
2. **Floating base image tags** for `node`, `postgres` and `caddy` in production (`deploy/Dockerfile`, `deploy/compose.yml`), while `restic` is digest-pinned.
3. **No coverage measurement** exists, so "meaningful testing targets" cannot currently be evidenced numerically (no `coverage` key in any `vitest*.config.ts`).
4. **`@mediapipe/tasks-vision` uses a caret range** in `apps/web/package.json` while the runtime WASM URL is hard-pinned to `1.3.0` in `apps/web/src/features/online/form-scan-vision.ts:7`; a lockfile refresh could desynchronise the JS API and the WASM binary.
5. **Lint enforces size and complexity but not layering inside `apps/web`**; the bidirectional `server` ↔ `components`/`features` imports listed in `ARCHITECTURE_MAP.md` §4 are not prevented by tooling.
6. **CI is informative, not a release gate**, and never builds the deployable image (`.github/workflows/ci.yml` header comment).
7. **Node is pinned to a major only** (`.nvmrc` = `22`, image tag `node:22-…`); patch-level drift between CI and production is possible.

## 13. Not determined

- Whether GitHub branch protection (required status checks) is configured for `preview-v2` or `main`.
- Licence inventory of the 473 resolved packages (no licence report exists in the repo).
