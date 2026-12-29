#!/usr/bin/env bash
# ينشر رأس الفرع المتتبَّع (docs/DEPLOYMENT.md «النشر الآلي والتراجع»). تشغّله مهمة systemd كل دقيقتين.
#   update.sh                                 ينشر إن تغيّر الفرع أو توقف الموقع
#   update.sh --dry-run                       يقول ما سيفعله (يجلب الفرع فقط، ولا يكتب حالة ولا سجلًا)
#   update.sh --force                         محاولة كاملة جديدة على رأس الفرع، بنسخة احتياطية جديدة
#   update.sh --first-install-without-backup  أول تثبيت فقط: يرحّل قاعدة فارغة بلا نسخة. على قاعدة فيها
#                                             جداول لا أثر له: النسخة تبقى شرطًا
# الفرع من BRANCH، وإلا من إعداد masar-update.service، وإلا يُرفض التشغيل: لا فرع افتراضي.
# الترتيب المضمون، ولا تبدأ خطوة قبل نجاح التي قبلها:
#   1 بناء الصورة الجديدة وفحص إعداد Caddy  2 فحص القاعدة بها  3 نسخة احتياطية  4 الترحيل بها  5 تأكيد المخطط
#   6 حفظ صورة التراجع  7 تبديل الحاوية  8 فحص الصحة والتشغيل والمخطط  9 تحريك masar-app:previous
# فشل أي خطوة قبل 7: الحاوية العاملة لم تُمس. فشل 7 أو 8: تراجع آلي إلى الصورة السابقة (الكود لا المخطط).
# كل فشل له حد: لا حلقة نسخ أو بناء أو إعادة تشغيل كل دقيقتين. كل نتيجة تُكتب حيث يقرؤها deploy-status.sh.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=update-lib.sh
. "$HERE/update-lib.sh"

BRANCH="${BRANCH:-}"
UPDATE_LOCK="${MASAR_UPDATE_LOCK:-/var/lock/$PROJECT-update.lock}"
# قفل النسخ والاسترجاع (deploy/backup/lib.sh). نمسكه طوال النشر: pg_dump يبدأ في منتصف ترحيل يحجب
# ALTER TABLE حتى lock_timeout، فيبقى سجل ترحيل فاشل (P3009).
BACKUP_LOCK="${BACKUP_LOCK_FILE:-/run/masar-backup.lock}"
# مهلة الإقلاع مطابقة لفحص الصحة في compose.yml: start_period 30 + retries 30 × interval 10 = 330 ثانية،
# وبعدها هامش. Docker يعلن unhealthy عند ذلك الحد، وهذا السقف احتياط إن لم يعلن.
HEALTH_POLL_SECONDS=3
HEALTH_MAX_POLLS=120
DB_WAIT_SECONDS=120
SMOKE_ATTEMPTS=3
# رموز deploy/db-check.mjs
DB_PENDING=10
DB_FAILED=11
DB_EMPTY=13
# يُقرأ الآن: المستودع يتحرك أثناء النشر، وقد يعود إلى إيداع لا يحوي الملف
SMOKE_JS="$(cat "$HERE/smoke.mjs")"

FORCE=0
DRY_RUN=0
FIRST_INSTALL=0
STEP=start
FINISHED=1
BACKUP_LOCKED=0
ROLLBACK_READY=0
MIGRATED=0
# 1: الحاوية القائمة لا تقلع لأن القاعدة أقدم من صورتها، ولم توجد صورة سابقة تخدم مكانها
SCHEMA_BEHIND=0
# حال الموقع في رسالة أي فشل قبل التبديل
SITE_NOTE="the running site was not touched"
attempt=0
prior_failed=""
current=""
target=""

parse_args() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --force) FORCE=1 ;;
      --dry-run) DRY_RUN=1 ;;
      --first-install-without-backup) FIRST_INSTALL=1 ;;
      -h | --help)
        sed -n '2,8p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
      *)
        error "unknown argument: $arg (see --help)"
        exit 2
        ;;
    esac
  done
}

# finish <رمز> <state> <message>: نتيجة نهائية للدورة، مكتوبة قبل الخروج.
finish() {
  FINISHED=1
  [ "$DRY_RUN" -eq 1 ] || record_status "$2" "$STEP" "$target" "$3"
  if [ "$1" -eq 0 ]; then info "$3"; else error "$3"; fi
  exit "$1"
}

# خروج غير متوقع أثناء نشر (قتل، أو أمر فشل بلا معالجة): يُسجَّل، وعلامة PROGRESS_MARK تبقى للدورة التالية.
# shellcheck disable=SC2317,SC2329 # تستدعيها المصيدة
on_exit() {
  local code="$1"
  [ "$FINISHED" -eq 0 ] || return 0
  record_status failed "$STEP" "$target" "deploy stopped unexpectedly (exit $code)"
  error "deploy of $target stopped unexpectedly in step $STEP (exit $code); the next cycle recovers"
}

progress() {
  printf '%s %s %s %s\n' "$current" "$target" "$1" "$ROLLBACK_READY" >"$PROGRESS_MARK.tmp"
  mv -f "$PROGRESS_MARK.tmp" "$PROGRESS_MARK"
}

take_backup_lock() {
  [ "$BACKUP_LOCKED" -eq 0 ] || return 0
  (umask 077 && : >>"$BACKUP_LOCK")
  exec 8>>"$BACKUP_LOCK"
  if ! flock -n 8; then
    info "backup or restore in progress — deploy postponed to the next cycle"
    exit 0
  fi
  BACKUP_LOCKED=1
}

# ---------- الفرع والجلب ----------

# preflight_failed <step> <state> <message>: لا نشر ممكن أصلًا. يُكتب في الحالة، ونتيجة آخر نشر تُحفظ جانبًا.
preflight_failed() {
  STEP="$1"
  if [ "$DRY_RUN" -eq 0 ] && [ -f "$STATUS_FILE" ] && ! preflight_recorded; then
    cp "$STATUS_FILE" "$SAVED_STATUS_FILE"
  fi
  finish 1 "$2" "$3"
}

preflight_recorded() { [[ "$(status_value step)" =~ ^(branch|fetch)$ ]]; }

# زال السبب: تعود نتيجة آخر نشر، وإلا بقي deploy-status.sh يعرض عطلًا انتهى.
preflight_passed() {
  [ "$DRY_RUN" -eq 0 ] && preflight_recorded || return 0
  if [ -f "$SAVED_STATUS_FILE" ]; then
    mv -f "$SAVED_STATUS_FILE" "$STATUS_FILE"
  else
    rm -f "$STATUS_FILE"
  fi
}

resolve_branch() {
  [ -n "$BRANCH" ] || BRANCH="$(service_branch)"
  [ -n "$BRANCH" ] ||
    preflight_failed branch refused "the branch to deploy is unknown: BRANCH is not set and $PROJECT-update.service does not set it. Nothing was fetched or changed. Run: BRANCH=<deployed branch> $DIR/deploy/update.sh"
  git check-ref-format --branch "$BRANCH" >/dev/null 2>&1 ||
    preflight_failed branch refused "invalid branch name BRANCH=$BRANCH; nothing was fetched or changed"
}

fetch_branch() {
  git fetch --quiet origin "$BRANCH" ||
    preflight_failed fetch failed "git fetch of branch $BRANCH failed, so new commits are NOT being deployed; the running site was not touched. Check the network, the deploy key and that the branch exists"
  preflight_passed
}

# ---------- هل يُنشر؟ ----------

# رأس فرع بلا هذه السكربتات (فرع خاطئ، أو git revert لها، أو فرع أُعيد إلى الوراء) يُرفض، ومع --force أيضًا.
guard_target_scripts() {
  if ! has_hardened_scripts "$target"; then
    STEP=release_guard
    finish 1 refused "$(short "$target") (branch $BRANCH) predates the current deploy scripts; checking it out would put the old update.sh back on this server. Nothing was changed. Check BRANCH, or see docs/audit/ROLLBACK_PLAN.md for a manual rollback with the timer stopped"
  fi
}

# يرفض النشر الآلي فوق إصدار لم ينشره هذا السكربت، ولا يعود (خروج 1 بلا بناء ولا تشغيل).
refuse_foreign_release() {
  STEP=release_guard
  finish 1 refused "site container ($1) carries release '${2:-unknown}', which is not the checkout HEAD $(short "$current") — it was deployed by image, not by update.sh. $3 Refusing to build or start anything automatically (that would replace the promoted release with other source). Get the running release into origin/$BRANCH, or run update.sh --force to replace it with $(short "$target")"
}

# «إصدار غريب»: حاوية موجودة وإيداع صورتها ليس HEAD (أو مجهول). السكربت نفسه يُبقي HEAD على إيداع ما
# يشغّله دائمًا، فالاختلاف دليل ترقية بالصورة من خارجه.
guard_foreign_release() {
  local state="$1" label running
  container_exists || return 0
  label="$(running_commit)"
  running="$(resolve_commit "$label")"
  [ "$running" != "$current" ] || return 0
  if [ "$FORCE" -eq 1 ]; then
    info "WARNING: --force replaces release '${label:-unknown}' (deployed by image, not by update.sh) with $(short "$target") built from source"
  elif [ "$state" != healthy ] && [ "$state" != starting ]; then
    # متوقفة أو معطوبة وعليها إصدار مرقّى: يُسمح فقط إن كان رأس الفرع هو الإيداع نفسه الذي في الصورة
    [ "$running" = "$target" ] ||
      refuse_foreign_release "$state" "$label" "The container is $state and the target $(short "$target") is not that release."
  elif [ -z "$running" ]; then
    refuse_foreign_release "$state" "$label" "That release is not a commit in this checkout, so it cannot be compared with the new target $(short "$target")."
  elif ! git merge-base --is-ancestor "$running" "$target"; then
    refuse_foreign_release "$state" "$label" "The new target $(short "$target") does not contain it."
  fi
}

attempts_of_target() {
  local commit="" count=0
  read -r commit count 2>/dev/null <"$ATTEMPTS_MARK" || true
  if [ "$commit" = "$target" ]; then echo "${count:-0}"; else echo 0; fi
}

# حدود التكرار، ولا تنطبق مع --force. الرفض المتكرر لا يكتب فوق سجل الفشل الأصلي.
guard_repeats() {
  local state="$1"
  if [ "$(mark "$FAILED_MARK")" = "$target" ]; then
    if [ "$state" = healthy ] || [ "$state" = starting ]; then
      error "$target failed earlier and is not running (the previous release is); not redeploying it. See deploy/deploy-status.sh, push a fix, or run update.sh --force"
    else
      error "$target failed earlier and the site container is $state — manual intervention needed, not redeploying automatically. See: docker logs $APP_CONTAINER"
    fi
    exit 1
  fi
  if [ "$(attempts_of_target)" -ge "$MAX_ATTEMPTS" ]; then
    error "$target was attempted $MAX_ATTEMPTS times without success; not retrying. See deploy/deploy-status.sh, push a fix, or run update.sh --force"
    exit 1
  fi
  if [ "$(mark "$NO_BACKUP_MARK")" = "$target" ] && ! backup_configured; then
    error "$target carries database migrations and no backup repository is configured in deploy/.env (docs/BACKUP.md); waiting, nothing was changed"
    exit 1
  fi
}

# الصورة المنشورة نفسها في حلقة إعادة تشغيل: Docker يعيد تشغيلها، وإعادة نشرها لا تغيّر شيئًا. الاستثناء:
# القاعدة أقدم من الصورة (السكربت القديم نشر الترحيلات وstart.sh الجديد معًا). الفحص قراءة فقط بحاوية مؤقتة،
# ولا يُعاد كل دورة بعد أن ثبت أن المخطط مطابق. مع --force لا يُرفض شيء هنا، لكن الموقع يعود للخدمة أولًا.
guard_restart_loop() {
  local code=0
  if [ "$current" = "$target" ] && [ "$1" = failed ]; then
    STEP=site
    if [ "$FORCE" -eq 1 ] || [ "$(status_value step) $(status_value target)" != "site $target" ]; then
      "${COMPOSE[@]}" run --rm --no-deps -T app node deploy/db-check.mjs plan </dev/null || code=$?
    fi
    if [ "$code" -eq "$DB_PENDING" ]; then
      recover_behind_schema
      return 0
    fi
    [ "$FORCE" -eq 0 ] || return 0
    if [ "$code" -eq "$DB_FAILED" ]; then print_migration_recovery; fi
    [ "$code" -eq 0 ] || STEP=database
    finish 1 failed "site container is unhealthy or restart-looping on the deployed commit $target (db-check exit $code) — manual attention needed, see: docker logs $APP_CONTAINER"
  fi
}

# الموقع متوقف لأن الحاوية تنتظر ترحيلًا. الخدمة أولًا: السابقة تعود قبل أي بناء أو نسخة، بلا ترحيل وHEAD كما هو،
# والحالة failed حتى يكتمل النشر. ثم يُكمَل (بناء، نسخة، ترحيل، تبديل) إن كان مستودع النسخ مهيَّأً، وإلا يتوقف هنا.
# بعد التوقف لا إعادة آلية: الموقع سليم، والإكمال بـ--force.
recover_behind_schema() {
  local why remedy
  why="the database is behind the deployed commit $(short "$target"), which was started without migrating"
  remedy="run: BRANCH=$BRANCH $DIR/deploy/update.sh --force"
  STEP=schema
  if [ "$DRY_RUN" -eq 1 ]; then
    info "the site is DOWN: $why; would first restore $IMAGE:previous, then complete the deploy only if a backup repository is configured"
    return 0
  fi
  # قبل اللمس: انقطاع في منتصف الاستعادة لا يترك موقعًا على السابقة بلا سبب مكتوب
  record_status failed "$STEP" "$target" "$why; restoring the previous release first. This deploy is NOT complete; $remedy"
  if restore_previous_service; then
    SITE_NOTE="the previous release $(running_commit) is serving and this deploy is NOT complete; once the cause is fixed, $remedy"
  else
    SCHEMA_BEHIND=1
    SITE_NOTE="the site is DOWN and stays down until this deploy completes; $remedy"
  fi
  backup_configured ||
    finish 1 failed "$why, and no backup repository is configured (RESTIC_REPOSITORY and RESTIC_PASSWORD in deploy/.env, docs/BACKUP.md), so nothing was migrated; $SITE_NOTE"
  record_status failed "$STEP" "$target" "$why; $SITE_NOTE"
  info "$why; completing the deploy (backup, migrate, replace the container)"
}

# يعيد masar-app:previous إلى الخدمة. يفشل إن لم توجد، أو كانت الإصدار المتوقف نفسه، أو لم تصحّ.
restore_previous_service() {
  local label
  docker image inspect "$IMAGE:previous" >/dev/null 2>&1 || return 1
  label="$(version_of image inspect "$IMAGE:previous")"
  [ "$(resolve_commit "$label")" != "$target" ] || return 1
  info "the site is DOWN; restoring the previous release ${label:-unknown} first"
  docker tag "$IMAGE:previous" "$IMAGE:latest"
  start_latest && wait_healthy && smoke
}

print_plan() {
  local files
  info "dry run: would deploy $(short "$current") -> $(short "$target") from branch $BRANCH; nothing was changed"
  files="$(git diff --name-only --diff-filter=A "$current" "$target" -- packages/db/prisma/migrations/ | sed -n 's|.*/migrations/\([^/]*\)/migration.sql$|\1|p')"
  echo "  new migration files since the checkout (the database itself is checked after the build):"
  files="${files:-none}"
  printf '    %s\n' "${files//$'\n'/$'\n    '}"
  if backup_configured; then echo "  backup repository: configured"; else echo "  backup repository: NOT configured (pending migrations would be refused)"; fi
  echo "  order: build, check database, backup, migrate, replace the container, verify, move $IMAGE:previous"
}

# ---------- الخطوات ----------

# فشل قبل تبديل الحاوية: latest لم يتحرك، والحاوية العاملة كما هي، والمستودع يعود إلى ما كان.
abort_before_switch() {
  git reset --quiet --hard "$current"
  rm -f "$PROGRESS_MARK"
  finish 1 failed "$1 — deploy of $target aborted, $SITE_NOTE"
}

# فشل لا تصلحه الإعادة: لا محاولة آلية ثانية.
abort_for_good() {
  printf '%s\n' "$target" >"$FAILED_MARK"
  abort_before_switch "$1"
}

candidate_run() { MASAR_APP_TAG=candidate "${COMPOSE[@]}" run --rm --no-deps -T app "$@" </dev/null; }

begin_attempt() {
  STEP=start
  attempt=$(($(attempts_of_target) + 1))
  printf '%s %s\n' "$target" "$attempt" >"$ATTEMPTS_MARK"
  progress prepare
  remember_images
  FINISHED=0
  record_status in_progress "$STEP" "$target" "attempt $attempt of $MAX_ATTEMPTS"
  git reset --quiet --hard "$target"
  APP_VERSION="$(short HEAD)"
  export APP_VERSION
  info "deploying $APP_VERSION from branch $BRANCH"
}

# البناء بوسم candidate وحده: فشله لا يمس الحاوية العاملة ولا latest. ثم يُتأكد أن الوسم من هذا الإيداع
# (compose.yml بلا MASAR_APP_TAG كان سيترك صورة قديمة تحت الوسم).
build_candidate() {
  STEP=build
  MASAR_APP_TAG=candidate "${COMPOSE[@]}" build ||
    abort_before_switch "build failed for $APP_VERSION (attempt $attempt of $MAX_ATTEMPTS)"
  [ "$(version_of image inspect "$IMAGE:candidate")" = "$APP_VERSION" ] ||
    abort_for_good "$IMAGE:candidate was not built from $APP_VERSION"
}

# إعداد الوكيل الذي سيُحمَّل عند أي إعادة إنشاء، مع ملفات المواقع المستقلة إن وُجدت: ملف تالف يمنع Caddy من
# الإقلاع فيسقط الموقع كله، وفحوص ما بعد التبديل من داخل حاوية الموقع ولا تراه.
proxy_run() { "${COMPOSE[@]}" run --rm --no-deps -T caddy "$@" </dev/null; }

# أسماء ملفات المواقع التالفة وحدها، بلا محتواها. رسالة Caddy نفسها قد تسمّي ملفًا سليمًا بجوار التالف.
broken_site_files() {
  # shellcheck disable=SC2016 # يتوسع داخل الحاوية
  proxy_run sh -c 'for f in /etc/caddy/sites/*.caddy; do [ -e "$f" ] || continue
    caddy validate --config "$f" --adapter caddyfile >/dev/null 2>&1 || basename "$f"; done' | tr '\n' ' ' || true
}

check_proxy_config() {
  local broken
  STEP=proxy
  if proxy_run caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
    return 0
  fi
  broken="$(broken_site_files)"
  abort_before_switch "the Caddy configuration was rejected, broken site files: ${broken:-none, check deploy/Caddyfile or two files claiming one host} (attempt $attempt of $MAX_ATTEMPTS)"
}

# قاعدة عاملة لا تُمس (لا إعادة إنشاء قبل التبديل)؛ تُشغَّل فقط إن كانت متوقفة أو أول تثبيت.
ensure_database() {
  STEP=database
  if [ -z "$("${COMPOSE[@]}" ps --quiet --status running db)" ]; then
    "${COMPOSE[@]}" up -d --no-build --wait --wait-timeout "$DB_WAIT_SECONDS" db ||
      abort_before_switch "the database did not start (attempt $attempt of $MAX_ATTEMPTS)"
  fi
}

# نسخة قبل الترحيل، وإلا فلا ترحيل. الاستثناء الوحيد: قاعدة فارغة مع خيار أول تثبيت.
backup_or_refuse() {
  STEP=backup
  if [ "$1" -eq "$DB_EMPTY" ]; then
    [ "$FIRST_INSTALL" -eq 1 ] ||
      abort_for_good "the database is EMPTY and this is not a declared first install. If data was expected here, stop: the volume may be lost. For a new server run update.sh --force --first-install-without-backup"
    info "first install: the database is empty, nothing to back up"
    return 0
  fi
  if ! backup_configured; then
    printf '%s\n' "$target" >"$NO_BACKUP_MARK"
    rm -f "$ATTEMPTS_MARK"
    abort_before_switch "database migrations are pending and no backup repository is configured (RESTIC_REPOSITORY and RESTIC_PASSWORD in deploy/.env, docs/BACKUP.md)"
  fi
  info "pending migrations — taking a backup first"
  # القفل ممسوك هنا (الواصف 8)؛ backup.sh لا يطلبه ثانيةً وإلا انتظر نفسه
  BACKUP_LOCK_HELD=yes "$DIR/deploy/backup/backup.sh" run --no-retention </dev/null ||
    abort_before_switch "the pre-migration backup failed (attempt $attempt of $MAX_ATTEMPTS), so nothing was migrated"
}

# الترحيل بالصورة الجديدة والموقع القديم ما زال يخدم.
migrate_database() {
  local code=0
  STEP=database
  candidate_run node deploy/db-check.mjs plan || code=$?
  case "$code" in
    0) return 0 ;;
    "$DB_PENDING" | "$DB_EMPTY") ;;
    "$DB_FAILED")
      print_migration_recovery
      abort_for_good "the database already has a FAILED migration"
      ;;
    *) abort_before_switch "cannot read the migration state (db-check exit $code, attempt $attempt of $MAX_ATTEMPTS)" ;;
  esac
  backup_or_refuse "$code"
  STEP=migrate
  info "applying migrations with the new image; the current site keeps serving"
  if ! candidate_run pnpm --filter @masar/db migrate:deploy; then
    print_migration_recovery
    abort_for_good "database migration FAILED (earlier migrations of this deploy may be applied)"
  fi
  MIGRATED=1
  candidate_run node deploy/db-check.mjs plan ||
    abort_for_good "migrations ran but the database is still not at the version this image needs"
}

# صورة ما قبل النشر، إن كانت سليمة وليست إصدارًا فشل من قبل. previous لا تُلمس هنا.
preserve_running_image() {
  local label
  label="$(running_commit)"
  ROLLBACK_READY=0
  # SCHEMA_BEHIND: الحاوية قد تصح لحظة انتهاء الترحيل، وهي الإصدار نفسه لا سابقه
  if [ "$SCHEMA_BEHIND" -eq 1 ] || [ "$(app_state)" != healthy ]; then
    return 0
  fi
  if [ -n "$prior_failed" ] && [ "$(resolve_commit "$label")" = "$prior_failed" ]; then
    info "the running release failed verification earlier; it is not kept as a rollback image"
    return 0
  fi
  docker tag "$(app_image)" "$IMAGE:rollback"
  # الوسم كما في الصورة، أو unknown: لا يُخمَّن HEAD مكانه (الصورة قد تكون رُقّيت من خارج السكربت)
  printf '%s\n' "${label:-unknown}" >"$ROLLBACK_MARK"
  ROLLBACK_READY=1
}

# ينتظر ما دامت الحاوية تقلع، ويفشل فور خروجها أو إعادة تشغيلها أو إعلانها unhealthy.
wait_healthy() {
  local poll
  for ((poll = 0; poll < HEALTH_MAX_POLLS; poll++)); do
    case "$(app_state)" in
      healthy) return 0 ;;
      starting) sleep "$HEALTH_POLL_SECONDS" ;;
      *) return 1 ;;
    esac
  done
  return 1
}

# smoke [الإصدار المنتظر]: الموقع يجيب والقاعدة متصلة، من داخل الحاوية.
smoke() {
  local try
  for ((try = 1; try <= SMOKE_ATTEMPTS; try++)); do
    if docker exec -i -e "EXPECT_VERSION=${1:-}" "$APP_CONTAINER" node --input-type=module - <<<"$SMOKE_JS"; then
      return 0
    fi
    sleep "$HEALTH_POLL_SECONDS"
  done
  return 1
}

start_latest() { MASAR_APP_TAG=latest "${COMPOSE[@]}" up -d --no-build; }

verify_release() {
  wait_healthy && smoke "$APP_VERSION" && docker exec "$APP_CONTAINER" node deploy/db-check.mjs boot
}

# النشر الجديد مُثبَت: الآن فقط تصير الصورة السابقة له masar-app:previous. إعادة نشر الصورة نفسها لا تحرّكها.
accept_release() {
  local message="healthy deploy $APP_VERSION"
  if [ "$ROLLBACK_READY" -eq 1 ] &&
    [ "$(docker image inspect --format '{{.Id}}' "$IMAGE:rollback")" != "$(app_image)" ]; then
    docker tag "$IMAGE:rollback" "$IMAGE:previous"
    cp "$ROLLBACK_MARK" "$PREVIOUS_MARK"
  fi
  rm -f "$FAILED_MARK" "$ATTEMPTS_MARK" "$NO_BACKUP_MARK" "$PROGRESS_MARK"
  # النتيجة تُكتب قبل التنظيف: انقطاعه أو فشله لا يقلب نشرًا ناجحًا
  FINISHED=1
  record_status success "$STEP" "$target" "$message"
  remove_retired_images || info "WARNING: old site images were not fully removed; the next deploy retries"
  finish 0 success "$message"
}

# الصورة السابقة وإيداعها. المستودع يتبع الصورة إن كان إيداعها معروفًا هنا، وإلا يعود إلى ما كان عليه قبل
# هذه الدورة (هو compose.yml الذي كانت تعمل به) ولا يُدّعى أنه إيداع الصورة.
roll_back() {
  local from=previous label commit note result=rolled_back
  error "$APP_CONTAINER failed verification after deploy $APP_VERSION (state: $(app_state))"
  printf '%s\n' "$target" >"$FAILED_MARK"
  if [ "$MIGRATED" -eq 1 ]; then
    info "WARNING: $APP_VERSION applied database migrations; the rollback does not revert them" >&2
  fi
  [ "$ROLLBACK_READY" -eq 0 ] || from=rollback
  if ! docker image inspect "$IMAGE:$from" >/dev/null 2>&1; then
    # HEAD يبقى على الإيداع الفاشل: حاويته هي القائمة، فإن صحّت وحدها لاحقًا طابق HEAD ما يعمل فعلًا
    rm -f "$PROGRESS_MARK"
    finish 1 failed "$APP_VERSION failed and there is no previous image to restore — site needs manual attention, see: docker logs $APP_CONTAINER"
  fi
  if [ "$from" = rollback ]; then label="$(mark "$ROLLBACK_MARK")"; else label="$(mark "$PREVIOUS_MARK")"; fi
  commit="$(resolve_commit "$label")"
  if [ -n "$commit" ] && ! has_hardened_scripts "$commit"; then
    git reset --quiet --hard "$current"
    result=failed
    note="release $label is serving. It predates the current deploy scripts, so the checkout stays at $(short HEAD); push a fix to $BRANCH, or run: BRANCH=$BRANCH $DIR/deploy/update.sh --force"
  else
    git reset --quiet --hard "${commit:-$current}"
    note="commit $(short HEAD)"
  fi
  [ -n "$commit" ] ||
    note="image release '${label:-unknown}', not a commit in this checkout; the checkout is at $(short HEAD), which is NOT the commit of the running image"
  docker tag "$IMAGE:$from" "$IMAGE:latest"
  if start_latest && wait_healthy && smoke; then
    rm -f "$PROGRESS_MARK"
    finish 1 "$result" "$APP_VERSION failed; rolled back to the image that ran before it ($IMAGE:$from, $note)"
  fi
  rm -f "$PROGRESS_MARK"
  finish 1 failed "$APP_VERSION failed and the rollback to $IMAGE:$from also failed — the site needs manual attention NOW, see: docker logs $APP_CONTAINER"
}

switch_release() {
  STEP=switch
  preserve_running_image
  progress switch
  docker tag "$IMAGE:candidate" "$IMAGE:latest"
  if start_latest && verify_release; then
    accept_release
  fi
  roll_back
}

# نشر سابق انقطع (إعادة تشغيل المضيف مثلًا). بلا هذا يبدو HEAD على الهدف والحاوية القديمة سليمة فيُحسب
# الإيداع منشورًا. إن كانت الحاوية الجديدة قد حلّت يُستكمل التحقق منها، وإلا يعود كل شيء إلى ما قبله.
recover_interrupted() {
  local phase="" image head="$target" saved_current="" saved_target="" saved_ready=0
  [ -f "$PROGRESS_MARK" ] || return 0
  if [ "$DRY_RUN" -eq 1 ]; then
    info "dry run: an interrupted deploy would be recovered first: $(mark "$PROGRESS_MARK")"
    exit 0
  fi
  take_backup_lock
  read -r saved_current saved_target phase saved_ready <"$PROGRESS_MARK" || true
  if [ -z "$(resolve_commit "$saved_current")" ] || [ -z "$(resolve_commit "$saved_target")" ]; then
    info "WARNING: unreadable $PROGRESS_MARK from an interrupted deploy; ignoring it"
    rm -f "$PROGRESS_MARK"
    return 0
  fi
  current="$saved_current"
  target="$saved_target"
  ROLLBACK_READY="$saved_ready"
  if [ "$phase" = switch ] && [ "$(resolve_commit "$(running_commit)")" = "$target" ]; then
    info "an earlier deploy of $target was interrupted after the container was replaced; verifying it"
    STEP=switch
    FINISHED=0
    git reset --quiet --hard "$target"
    APP_VERSION="$(short HEAD)"
    export APP_VERSION
    if verify_release; then accept_release; fi
    roll_back
  fi
  info "an earlier deploy of $target was interrupted before the container was replaced; restoring the checkout to $(short "$current")"
  git reset --quiet --hard "$current"
  image="$(app_image)"
  [ -z "$image" ] || docker tag "$image" "$IMAGE:latest"
  rm -f "$PROGRESS_MARK"
  record_status failed "$phase" "$target" "deploy interrupted before the container was replaced; the running site was not touched"
  target="$head"
  ROLLBACK_READY=0
}

main() {
  local state
  parse_args "$@"
  exec 9>"$UPDATE_LOCK"
  if ! flock -n 9; then
    info "another update is running"
    exit 0
  fi
  trap 'on_exit $?' EXIT
  trap 'exit 143' TERM
  trap 'exit 130' INT

  cd "$DIR"
  resolve_branch
  fetch_branch
  current="$(git rev-parse HEAD)"
  target="$(git rev-parse "origin/$BRANCH")"
  recover_interrupted
  guard_target_scripts
  prior_failed="$(mark "$FAILED_MARK")"
  state="$(app_state)"

  if [ "$FORCE" -eq 0 ]; then
    if [ "$current" = "$target" ] && { [ "$state" = healthy ] || [ "$state" = starting ]; }; then
      exit 0
    fi
    guard_repeats "$state"
  fi
  guard_foreign_release "$state"
  guard_restart_loop "$state"
  if [ "$DRY_RUN" -eq 1 ]; then
    print_plan
    exit 0
  fi
  take_backup_lock
  if [ "$FORCE" -eq 1 ]; then
    rm -f "$FAILED_MARK" "$ATTEMPTS_MARK" "$NO_BACKUP_MARK"
  fi

  begin_attempt
  build_candidate
  check_proxy_config
  ensure_database
  migrate_database
  switch_release
}

main "$@"
