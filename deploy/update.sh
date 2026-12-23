#!/usr/bin/env bash
# يسحب آخر نسخة من الفرع المتتبَّع، يحفظ صورة الموقع السليمة للتراجع، ويعيد البناء والتشغيل مع فحص صحة
# /api/health. إن فشل البناء أو الفحص يعود HEAD إلى ما كان، فلا يُحسب الإيداع المعطوب منشورًا، وإن فشل
# الفحص تُعاد الصورة السابقة آليًّا (docs/DEPLOYMENT.md «النشر الآلي والتراجع»).
# تشغّله مهمة systemd كل دقيقتين ولا يعمل منه نسختان في الوقت نفسه. كل فشل متكرر له حد: لا حلقة
# نسخ احتياطي أو بناء أو إعادة تشغيل كل دقيقتين.
# لا يبني ولا يشغّل آليًّا فوق إصدار لم ينشره هو (صورة رُقّيت مباشرة وإيداعها ليس HEAD) إلا إن كان رأس
# الفرع يحتوي ذلك الإصدار، أو بـ--force: وإلا استبدل بالإصدار المرقّى مصدرًا أقدم دون علم أحد.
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

# وسم الإصدار الذي بُنيت منه حاوية الموقع (APP_VERSION في صورتها)، ويُقرأ من إعداد الحاوية فيصح وهي
# متوقفة أيضًا. HEAD لا يكفي دليلًا على ما يعمل: الترقية بالصورة مباشرة تبدّل الحاوية ولا تحرّك HEAD.
running_commit() {
  docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$APP_CONTAINER" 2>/dev/null |
    sed -n 's/^APP_VERSION=//p' || true
}

# هل لحاوية الموقع وجود (عاملة أو متوقفة)؟ بلا حاوية لا إصدار يُحمى: نشر أول.
container_exists() {
  docker inspect --format '{{.Id}}' "$APP_CONTAINER" >/dev/null 2>&1
}

# يحوّل وسم إصدار إلى إيداع كامل إن كان إيداعًا موجودًا في هذا المستودع، وإلا لا يطبع شيئًا (مجهول).
# الوسم يُقبل بصيغة SHA فقط: «dev» أو اسم فرع قد يطابق مرجعًا محليًّا لا علاقة له بالصورة. ولا جلب
# من الشبكة هنا: إيداع غير موجود محليًّا يبقى مجهولًا، والمجهول يُرفض.
resolve_commit() {
  [[ "$1" =~ ^[0-9a-f]{7,40}$ ]] || return 0
  git rev-parse --verify --quiet "$1^{commit}" 2>/dev/null || true
}

short() { git rev-parse --short "$1"; }

# يرفض النشر الآلي فوق إصدار لم ينشره هذا السكربت، ولا يعود (خروج 1 بلا بناء ولا تشغيل).
refuse_foreign_release() {
  echo "$(date -Is) ERROR: site container ($state) carries release '${running_label:-unknown}', which is not the checkout HEAD $(short "$current") — it was deployed by image, not by update.sh. $1 Refusing to build or start anything automatically (that would replace the promoted release with other source). Get the running release into origin/$BRANCH, or run update.sh --force to replace it with $(short "$target")" >&2
  exit 1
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
# «إصدار غريب»: حاوية موجودة وإيداع صورتها ليس HEAD (أو مجهول). السكربت نفسه يُبقي HEAD على إيداع ما
# يشغّله دائمًا، فالاختلاف دليل ترقية بالصورة من خارجه.
running_label="$(running_commit)"
running="$(resolve_commit "$running_label")"
foreign=0
if container_exists && [ "$running" != "$current" ]; then
  foreign=1
fi
read -r failed_build build_failures <<<"$(mark "$BUILD_FAIL_MARK")" || true
if [ "${failed_build:-}" != "$target" ]; then
  build_failures=0
fi
build_failures="${build_failures:-0}"

if [ "${1:-}" = "--force" ]; then
  # أمر صريح من المالك: محاولة جديدة كاملة، بنسخة احتياطية جديدة
  rm -f "$FAILED_MARK" "$BUILD_FAIL_MARK" "$BACKUP_MARK"
  build_failures=0
  if [ "$foreign" -eq 1 ]; then
    echo "$(date -Is) WARNING: --force replaces release '${running_label:-unknown}' (deployed by image, not by update.sh) with $(short "$target") built from source"
  fi
else
  if [ "$current" = "$target" ] && { [ "$state" = healthy ] || [ "$state" = starting ]; }; then
    exit 0
  fi
  if [ "$foreign" -eq 1 ] && [ "$state" != healthy ] && [ "$state" != starting ] && [ "$running" != "$target" ]; then
    # الحاوية متوقفة أو معطوبة وعليها إصدار مرقّى: البناء من المستودع وتشغيله يبدّله بمصدر آخر بصمت.
    # يُسمح فقط إن كان رأس الفرع هو الإيداع نفسه الذي في الصورة (المجهول لا يساوي شيئًا فيُرفض).
    refuse_foreign_release "The container is $state and the target $(short "$target") is not that release."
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
  if [ "$foreign" -eq 1 ]; then
    # إيداع جديد والإصدار المرقّى يعمل (الحالة هنا healthy أو starting: غيرهما رُفض أعلاه): يُنشر فقط
    # إن كان يحتوي الإصدار العامل (تقدّم لا نكوص). إيداع غير موجود في المستودع لا يُقارن فيُرفض.
    if [ -z "$running" ]; then
      refuse_foreign_release "That release is not a commit in this checkout, so it cannot be compared with the new target $(short "$target")."
    elif ! git merge-base --is-ancestor "$running" "$target"; then
      refuse_foreign_release "The new target $(short "$target") does not contain it."
    fi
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
  # الوسم كما في الصورة، أو unknown: لا يُخمَّن HEAD مكانه (الصورة قد تكون رُقّيت من خارج السكربت)
  previous="$(running_commit)"
  printf '%s\n' "${previous:-unknown}" >"$PREVIOUS_MARK"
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

# المستودع يتبع الصورة السابقة إن كان إيداعها معروفًا هنا. وإلا (صورة رُقّيت وإيداعها ليس في هذا
# المستودع) يعود إلى ما كان عليه قبل هذه الدورة بالضبط: هو compose.yml الذي كانت تعمل به، ولا يُدّعى
# أنه إيداع الصورة. FAILED_MARK كُتب أعلاه، فالدورة التالية لا تعيد النشر ولا تدور.
previous_label="$(mark "$PREVIOUS_MARK")"
previous_commit="$(resolve_commit "$previous_label")"
git reset --quiet --hard "${previous_commit:-$current}"
docker tag masar-app:previous masar-app:latest
if "${COMPOSE[@]}" up -d --no-build && wait_healthy; then
  if [ -n "$previous_commit" ]; then
    echo "$(date -Is) rolled back to masar-app:previous (commit $(short HEAD), checkout moved to the same commit) after failed deploy $APP_VERSION" >&2
  else
    echo "$(date -Is) rolled back the IMAGE to masar-app:previous (image release '${previous_label:-unknown}', not a commit in this checkout) after failed deploy $APP_VERSION; checkout restored to its pre-deploy commit $(short HEAD), which is NOT the commit of the running image" >&2
  fi
else
  echo "$(date -Is) ERROR: rollback to masar-app:previous also failed — site needs manual attention" >&2
  print_recovery
fi
exit 1
# لا تُنظّف صور المضيف المشتركة أو حاويات الخدمات الأخرى أثناء نشر مسار.
