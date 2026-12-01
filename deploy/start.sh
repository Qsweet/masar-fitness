#!/bin/sh
# إقلاع الحاوية: ترحيلات القاعدة أولًا ثم الموقع. أي خطأ يوقف الإقلاع.
set -eu

pnpm --filter @masar/db migrate:deploy
# مقالات المدونة القديمة إلى القاعدة مرة واحدة لكل مقال (القرار 124)؛ ما وُجد لا يُمس. فشلها لا يمنع
# الإقلاع (القرار 129): يُسجَّل ويُعاد في الإقلاع التالي، والموقع يعمل بما في القاعدة
pnpm --filter @masar/db blog:import || echo '{"event":"blog.import_failed"}' >&2

# البيانات التجريبية للمعاينة فقط، ولا تعمل إلا بالقيمة yes صراحةً (لا تُضبط على قاعدة إنتاج أبدًا)
if [ "${SEED_DEMO_DATA:-}" = "yes" ]; then
  pnpm --filter @masar/db seed:demo
  pnpm --filter @masar/db seed:demo-member || true
fi
if [ "${ONLINE_PREVIEW:-}" = "yes" ]; then
  pnpm --filter @masar/web exec tsx scripts/seed-online-preview.ts || true
fi

cd apps/web
exec pnpm exec next start --hostname 0.0.0.0 --port "${PORT:-3000}"
