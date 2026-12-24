#!/bin/sh
# إقلاع الحاوية: يتحقق أن المخطط يطابق هذه الصورة ثم يشغّل الموقع. لا يرحّل قاعدة فيها بيانات أبدًا:
# الترحيل خطوة منفصلة في deploy/update.sh قبل تبديل الحاوية وبعد نسخة احتياطية (EA-019). القاعدة الفارغة
# وحدها تُنشأ هنا (أول إقلاع بـ`docker compose up`): لا بيانات تُفقد ولا موقع يعمل عليها.
# sh لا bash: dash في الصورة بلا pipefail، ولا أنابيب هنا.
set -eu

DB_EMPTY=13
code=0
node deploy/db-check.mjs boot || code=$?
if [ "$code" -eq "$DB_EMPTY" ]; then
  echo "first boot: creating the schema in an empty database"
  pnpm --filter @masar/db migrate:deploy
elif [ "$code" -ne 0 ]; then
  exit "$code"
fi

# مقالات المدونة القديمة إلى القاعدة مرة واحدة لكل مقال (القرار 124)؛ ما وُجد لا يُمس. فشلها لا يمنع
# الإقلاع (القرار 129): يُسجَّل ويُعاد في الإقلاع التالي، والموقع يعمل بما في القاعدة
pnpm --filter @masar/db blog:import || echo '{"event":"blog.import_failed"}' >&2

# البيانات التجريبية مطفأة افتراضيًا (EA-035). تُطلب بـyes صراحةً، ثم يرفضها db-check على قاعدة فيها صفوف
# حقيقية، وعلى بيئة إنتاج بلا متغير الإقرار. الرفض لا يمنع إقلاع الموقع.
if [ "${SEED_DEMO_DATA:-}" = "yes" ]; then
  if node deploy/db-check.mjs seed; then
    pnpm --filter @masar/db seed:demo
    pnpm --filter @masar/db seed:demo-member || true
  else
    echo '{"event":"demo_seed.refused"}' >&2
  fi
fi
if [ "${ONLINE_PREVIEW:-}" = "yes" ]; then
  pnpm --filter @masar/web exec tsx scripts/seed-online-preview.ts || true
fi

cd apps/web
exec pnpm exec next start --hostname 0.0.0.0 --port "${PORT:-3000}"
