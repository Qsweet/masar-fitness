#!/usr/bin/env bash
# يسحب آخر نسخة من الفرع المتتبَّع، يحفظ نسخة الصورة السابقة للتراجع الآمن، ويعيد البناء والتشغيل
# مع فحص صحة /api/health تلقائياً. تشغّله مهمة systemd كل دقيقتين ولا يعمل منه نسختان في الوقت نفسه.
set -euo pipefail

DIR=/opt/masar
BRANCH="${BRANCH:-main}"
COMPOSE=(docker compose -f "$DIR/deploy/compose.yml" --env-file "$DIR/deploy/.env")

exec 9>/var/lock/masar-update.lock
flock -n 9 || exit 0

# نسخ احتياطي أو استرجاع يعمل الآن (docs/BACKUP.md): لا نشر يعيد تشغيل الموقع في منتصفه. الدورة التالية تنشر.
BACKUP_LOCK=/run/masar-backup.lock
if [ -e "$BACKUP_LOCK" ] && ! flock -n "$BACKUP_LOCK" true; then
  exit 0
fi

cd "$DIR"
git fetch --quiet origin "$BRANCH"
current="$(git rev-parse HEAD)"
target="$(git rev-parse "origin/$BRANCH")"
running="$("${COMPOSE[@]}" ps --status running --quiet app 2>/dev/null || true)"

if [ "$current" = "$target" ] && [ -n "$running" ] && [ "${1:-}" != "--force" ]; then
  exit 0
fi

# حفظ صورة التشغيل الحالية كمرجع تراجع آمن قبل البناء الجديد
if docker image inspect masar-app:latest >/dev/null 2>&1; then
  docker tag masar-app:latest masar-app:previous
fi

# نسخة احتياطية استباقية تلقائية عند تغيّر ملفات هجرة قاعدة البيانات إذا كان restic مهيّأً
if git diff --name-only "$current" "$target" -- packages/db/prisma/migrations/ | grep -q . \
  && [ -x "$DIR/deploy/backup/backup.sh" ] \
  && grep -q '^RESTIC_REPOSITORY=.\+' "$DIR/deploy/.env" 2>/dev/null; then
  echo "$(date -Is) migration detected — running pre-migration backup"
  "$DIR/deploy/backup/backup.sh" run --no-retention || echo "$(date -Is) pre-migration backup skipped"
fi

git reset --quiet --hard "$target"
export APP_VERSION
APP_VERSION="$(git rev-parse --short HEAD)"
echo "$(date -Is) deploying $APP_VERSION"
"${COMPOSE[@]}" up -d --build --remove-orphans

# التحقق من صحة الحاوية الجديدة حتى 60 ثانية بعد التشغيل
healthy=0
for _ in $(seq 1 20); do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}}' masar-app-1 2>/dev/null || true)"
  if [ "$status" = "healthy" ]; then
    healthy=1
    break
  fi
  sleep 3
done

if [ "$healthy" -ne 1 ]; then
  echo "$(date -Is) ERROR: masar-app-1 failed healthcheck after deploy $APP_VERSION" >&2
  exit 1
fi

echo "$(date -Is) healthy deploy $APP_VERSION"
# تنظيف الصور اليتيمة فقط مع الإبقاء على masar-app:previous محفوظة للتراجع
docker image prune -f --filter "until=24h" >/dev/null || true
