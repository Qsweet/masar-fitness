#!/usr/bin/env bash
# يسحب آخر نسخة من الفرع المتتبَّع، يحفظ صورة الموقع السليمة للتراجع، ويعيد البناء والتشغيل مع فحص صحة
# /api/health. إن فشل البناء أو الفحص يعود HEAD إلى ما كان، فلا يُحسب الإيداع المعطوب منشورًا، وإن فشل
# الفحص تُعاد الصورة السابقة آليًّا (docs/DEPLOYMENT.md «النشر الآلي والتراجع»).
# تشغّله مهمة systemd كل دقيقتين ولا يعمل منه نسختان في الوقت نفسه. كل فشل متكرر له حد: لا حلقة
# نسخ احتياطي أو بناء أو إعادة تشغيل كل دقيقتين.
set -euo pipefail

DIR=/opt/masar
BRANCH="${BRANCH:-main}"
COMPOSE=(docker compose --project-name masar -f "$DIR/deploy/compose.yml" --env-file "$DIR/deploy/.env")
APP_CONTAINER=masar-app-1
# إيداع فشل فحص الصحة بعد نشره: لا يُعاد نشره آليًّا (وإلا انقطاع كل دقيقتين)
FAILED_MARK="$DIR/.git/masar-failed-deploy"
# الإيداع الذي بُنيت منه صورة masar-app:previous، ليعود إليه المستودع (compose.yml) مع الصورة
PREVIOUS_MARK="$DIR/.git/masar-previous-commit"
# «إيداع عدد»: مرات فشل بناء رأس الفرع الحالي. بعد الحد يتوقف البناء حتى إيداع جديد أو --force
BUILD_FAIL_MARK="$DIR/.git/masar-build-failures"
MAX_BUILD_FAILURES=3
# الإيداع الذي أُخذت له نسخة ما قبل الترحيل: إعادة المحاولة على الإيداع نفسه لا تكرر النسخة
BACKUP_MARK="$DIR/.git/masar-backup-done"
# قفل النسخ والاسترجاع (deploy/backup/lib.sh). نمسكه طوال النشر: pg_dump يبدأ في منتصف ترحيل يحجب
# ALTER TABLE حتى lock_timeout، فيبقى سجل ترحيل فاشل (P3009) لا تقلع معه النسخة الجديدة ولا السابقة.
BACKUP_LOCK=/run/masar-backup.lock
# مهلة الإقلاع مطابقة لفحص الصحة في compose.yml: start_period 30 + retries 30 × interval 10 = 330 ثانية،
# وبعدها هامش. Docker يعلن unhealthy عند ذلك الحد، وهذا السقف احتياط إن لم يعلن.
HEALTH_POLL_SECONDS=3
HEALTH_MAX_POLLS=120

mark() { cat "$1" 2>/dev/null || true; }

# حالة حاوية الموقع بكلمة: healthy، أو starting (تقلع ولم تُعِد التشغيل قط)، أو failed (unhealthy أو
# حلقة إعادة تشغيل)، أو down (لا حاوية أو متوقفة). الحاوية في حلقة إعادة تشغيل تتقلب بين running
# وrestarting، فلا يُعتمد على أيٍّ منهما وحده: RestartCount هو الدليل.
app_state() {
  local status="" restarts=0 health=""
  read -r status restarts health < <(docker inspect --format \
    '{{.State.Status}} {{.RestartCount}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' \
    "$APP_CONTAINER" 2>/dev/null) || true
  if [ "$status" = running ] && [ "$health" = healthy ]; then
    echo healthy
  elif [ "$status" = restarting ] || { [ "$status" = running ] && { [ "${restarts:-0}" -gt 0 ] || [ "$health" = unhealthy ]; }; }; then
    echo failed
  elif [ "$status" = running ]; then
    echo starting
  else
    echo down
  fi
}

# ينتظر ما دامت الحاوية تقلع (الترحيلات تجري قبل الموقع وقد تطول). يفشل فور خروجها أو إعادة تشغيلها
# أو إعلانها unhealthy، لا بعد مهلة قصيرة تقتل حاوية ما زالت ترحّل القاعدة.
wait_healthy() {
  local state
  for _ in $(seq 1 "$HEALTH_MAX_POLLS"); do
    state="$(app_state)"
    case "$state" in
      healthy) return 0 ;;
      starting) sleep "$HEALTH_POLL_SECONDS" ;;
      *) return 1 ;;
    esac
  done
  return 1
}

# الإيداع الذي بُنيت منه الحاوية العاملة (APP_VERSION في الصورة). HEAD لا يكفي دليلًا: بعد فشل بلا
# صورة سابقة يعود HEAD والحاوية باقية على الإيداع الفاشل.
running_commit() {
  docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$APP_CONTAINER" 2>/dev/null |
    sed -n 's/^APP_VERSION=//p' || true
}

# الترحيل الفاشل يمنع إقلاع أي نسخة، والتراجع الآلي لا يحله: هذه أوامر حله بيد المالك.
print_recovery() {
  local c="docker compose -f $DIR/deploy/compose.yml --env-file $DIR/deploy/.env"
  cat >&2 <<RECOVERY
  Manual recovery (docs/DEPLOYMENT.md «استعادة يدوية بعد ترحيل فاشل»):
    $c logs --tail 80 app        # look for Prisma P3009 and the failed migration name
    $c run --rm app pnpm --filter @masar/db exec prisma migrate resolve --rolled-back <migration_name>
    $DIR/deploy/update.sh --force
RECOVERY
}

exec 9>/var/lock/masar-update.lock
flock -n 9 || exit 0

cd "$DIR"
git fetch --quiet origin "$BRANCH"
current="$(git rev-parse HEAD)"
target="$(git rev-parse "origin/$BRANCH")"
state="$(app_state)"
read -r failed_build build_failures <<<"$(mark "$BUILD_FAIL_MARK")" || true
if [ "${failed_build:-}" != "$target" ]; then
  build_failures=0
fi
build_failures="${build_failures:-0}"

if [ "${1:-}" = "--force" ]; then
  # أمر صريح من المالك: محاولة جديدة كاملة، بنسخة احتياطية جديدة
  rm -f "$FAILED_MARK" "$BUILD_FAIL_MARK" "$BACKUP_MARK"
  build_failures=0
else
  if [ "$current" = "$target" ] && { [ "$state" = healthy ] || [ "$state" = starting ]; }; then
    exit 0
  fi
  if [ "$(mark "$FAILED_MARK")" = "$target" ]; then
    if [ "$state" = healthy ] || [ "$state" = starting ]; then
      echo "$(date -Is) ERROR: $target failed its health check earlier and was rolled back; not redeploying it. Push a fix, or run update.sh --force" >&2
    else
      # التراجع لم ينجح أيضًا: إعادة النشر كل دقيقتين لا تصلح شيئًا وتعيد النسخ والبناء بلا نهاية
      echo "$(date -Is) ERROR: $target failed its health check earlier and the site container is $state — manual intervention needed, not redeploying automatically" >&2
      print_recovery
    fi
    exit 1
  fi
  if [ "$build_failures" -ge "$MAX_BUILD_FAILURES" ]; then
    echo "$(date -Is) ERROR: build of $target failed $build_failures times; not retrying. Push a fix, or run update.sh --force" >&2
    exit 1
  fi
  if [ "$current" = "$target" ] && [ "$state" = failed ]; then
    # الصورة نفسها في حلقة إعادة تشغيل: Docker يعيد تشغيلها، وإعادة نشرها لا تغيّر شيئًا
    echo "$(date -Is) ERROR: site container is unhealthy or restart-looping on the deployed commit $target — manual attention needed, see: docker logs $APP_CONTAINER" >&2
    exit 1
  fi
fi

# نسخ احتياطي أو استرجاع يعمل الآن (docs/BACKUP.md): لا نشر في منتصفه، والدورة التالية تنشر. وإلا
# نمسك قفله حتى نهاية الدورة، فلا يبدأ نسخ ليلي أثناء الترحيل (ينتظر دوره حتى 30 دقيقة).
(umask 077 && : >>"$BACKUP_LOCK")
exec 8>>"$BACKUP_LOCK"
if ! flock -n 8; then
  echo "$(date -Is) backup or restore in progress — deploy postponed to the next cycle"
  exit 0
fi

# مرجع التراجع: صورة الحاوية العاملة الآن، وفقط إن كانت سليمة. حاوية معطوبة (حلقة إعادة تشغيل) لا
# تكتب فوق masar-app:previous، فيبقى آخر مرجع سليم.
if [ "$(app_state)" = healthy ]; then
  docker tag "$(docker inspect --format '{{.Image}}' "$APP_CONTAINER")" masar-app:previous
  previous="$(running_commit)"
  printf '%s\n' "${previous:-$current}" >"$PREVIOUS_MARK"
fi

# نسخة احتياطية قبل ترحيل القاعدة إذا كان restic مهيّأً، مرة واحدة لكل إيداع. فشلها يوقف النشر قبل
# أي تغيير: لا ترحيل بلا نسخة. HEAD لم يتحرك بعد، فالدورة التالية تعيد المحاولة.
migrations=0
changed_migrations="$(git diff --name-only "$current" "$target" -- packages/db/prisma/migrations/)"
if [ -n "$changed_migrations" ]; then
  migrations=1
fi
if [ "$migrations" -eq 1 ] && [ "$(mark "$BACKUP_MARK")" != "$target" ] \
  && grep -q '^RESTIC_REPOSITORY=.\+' "$DIR/deploy/.env" 2>/dev/null; then
  echo "$(date -Is) migration detected — running pre-migration backup"
  # القفل ممسوك هنا (الواصف 8)؛ backup.sh لا يطلبه ثانيةً وإلا انتظر نفسه
  if ! BACKUP_LOCK_HELD=yes "$DIR/deploy/backup/backup.sh" run --no-retention; then
    echo "$(date -Is) ERROR: pre-migration backup failed — deploy of $target aborted, nothing changed" >&2
    exit 1
  fi
  printf '%s\n' "$target" >"$BACKUP_MARK"
fi

git reset --quiet --hard "$target"
export APP_VERSION
APP_VERSION="$(git rev-parse --short HEAD)"
echo "$(date -Is) deploying $APP_VERSION"

# البناء أولًا ووحده: فشله لا يمس الحاوية العاملة. HEAD يعود فتعيد الدورة التالية المحاولة، حتى الحد.
if ! "${COMPOSE[@]}" build; then
  git reset --quiet --hard "$current"
  build_failures=$((build_failures + 1))
  printf '%s %s\n' "$target" "$build_failures" >"$BUILD_FAIL_MARK"
  echo "$(date -Is) ERROR: build failed for $APP_VERSION (attempt $build_failures of $MAX_BUILD_FAILURES) — running site untouched" >&2
  exit 1
fi

if "${COMPOSE[@]}" up -d && wait_healthy; then
  rm -f "$FAILED_MARK" "$BUILD_FAIL_MARK" "$BACKUP_MARK"
  echo "$(date -Is) healthy deploy $APP_VERSION"
  exit 0
fi

echo "$(date -Is) ERROR: $APP_CONTAINER failed healthcheck after deploy $APP_VERSION (state: $(app_state))" >&2
printf '%s\n' "$target" >"$FAILED_MARK"
if [ "$migrations" -eq 1 ]; then
  echo "$(date -Is) WARNING: $APP_VERSION carried database migrations that may already be applied (rollback does not revert them), or one may have failed midway" >&2
fi

if ! docker image inspect masar-app:previous >/dev/null 2>&1; then
  # HEAD يبقى على الإيداع الفاشل: حاويته هي القائمة، فإن صحّت وحدها لاحقًا طابق HEAD ما يعمل فعلًا
  echo "$(date -Is) ERROR: no masar-app:previous image to restore — site needs manual attention" >&2
  print_recovery
  exit 1
fi

rollback="$(mark "$PREVIOUS_MARK")"
if ! git cat-file -e "${rollback:-none}^{commit}" 2>/dev/null; then
  rollback="$current"
fi
git reset --quiet --hard "$rollback"
docker tag masar-app:previous masar-app:latest
if "${COMPOSE[@]}" up -d --no-build && wait_healthy; then
  echo "$(date -Is) rolled back to masar-app:previous ($(git rev-parse --short HEAD)) after failed deploy $APP_VERSION" >&2
else
  echo "$(date -Is) ERROR: rollback to masar-app:previous also failed — site needs manual attention" >&2
  print_recovery
fi
exit 1
# لا تُنظّف صور المضيف المشتركة أو حاويات الخدمات الأخرى أثناء نشر مسار.
