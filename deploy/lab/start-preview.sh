#!/bin/sh
set -eu
cd /app
node - <<'JS'
const e = process.env;
const db = new URL(e.DATABASE_URL);
if (db.protocol !== "postgresql:" || db.host !== "postgres:5432" ||
    db.username !== "app_staging" || db.pathname !== "/masar_staging" || db.search || db.hash ||
    e.PAYMENTS_MODE !== "off" || e.ONLINE_SALES_ENABLED !== "no" ||
    e.CHECKOUT_ENABLED !== "false" || e.SITE_INDEXABLE !== "false" ||
    e.ONLINE_PREVIEW !== "yes" || e.PAYMENTS_PROVIDER || e.ONLINE_MAIL_URL ||
    Object.keys(e).some(k => /^(MOYASAR|TABBY|TAMARA)_/.test(k))) {
  throw Error("Unsafe lab settings");
}
JS
(cd packages/db && SEED_DEMO_DATA=yes SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION=yes node_modules/.bin/tsx prisma/seed-demo.ts)
cd apps/web
node_modules/.bin/tsx scripts/seed-online-preview.ts
exec node_modules/.bin/next start --hostname 0.0.0.0 --port 3000
