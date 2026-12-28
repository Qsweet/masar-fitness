# shellcheck shell=bash
# shellcheck disable=SC2034 # ثوابت يستعملها update.sh وdeploy-status.sh بعد الاستيراد
# مكتبة النشر: المسارات، وسجل الحالة، وقراءة حاوية الموقع. لا تُشغَّل وحدها ولا تفعل شيئًا عند الاستيراد.
# كل أمر Docker هنا محصور في مشروع Compose واحد باسمه الصريح وحاويته ووسوم صورته: لا prune ولا مشاريع أخرى.

DIR="${MASAR_DIR:-/opt/masar}"
# يُبدَّل للتمرين على مضيف منفصل فقط (docs/DEPLOYMENT.md «تمرين على Docker حقيقي»)
PROJECT="${MASAR_PROJECT:-masar}"
if [[ ! "$PROJECT" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then
  echo "invalid MASAR_PROJECT: $PROJECT" >&2
  exit 2
fi
# backup/lib.sh يقرأه أيضًا: النسخة تُؤخذ من المشروع نفسه
export MASAR_PROJECT="$PROJECT"
ENV_FILE="$DIR/deploy/.env"
COMPOSE=(docker compose --project-name "$PROJECT" -f "$DIR/deploy/compose.yml" --env-file "$ENV_FILE")
APP_CONTAINER="$PROJECT-app-1"
# وسوم الصورة: latest ما تشغّله الحاوية، وcandidate المبنية ولم تُشغَّل، وrollback صورة ما قبل النشر الجاري،
# وprevious آخر صورة سليمة قبل العاملة: لا تتحرك إلا بعد التحقق من نشر جديد
IMAGE="$PROJECT-app"

MARKS="$DIR/.git"
# إيداع فشل ترحيله أو تشغيله: لا يُعاد نشره آليًّا
FAILED_MARK="$MARKS/masar-failed-deploy"
# وسم إصدار masar-app:previous، ووسم إصدار masar-app:rollback أثناء نشر جارٍ
PREVIOUS_MARK="$MARKS/masar-previous-commit"
ROLLBACK_MARK="$MARKS/masar-rollback-commit"
# «إيداع عدد»: محاولات رأس الفرع الحالي (فشل بناء أو نسخة، أو انقطاع). بعد الحد يتوقف حتى إيداع جديد أو --force
ATTEMPTS_MARK="$MARKS/masar-deploy-attempts"
MAX_ATTEMPTS=3
# إيداع يحمل ترحيلًا ولا مستودع نسخ مهيَّأ: ينتظر الإعداد بلا بناء كل دقيقتين
NO_BACKUP_MARK="$MARKS/masar-waiting-for-backup-config"
# «سابق هدف مرحلة جاهزية_التراجع»: نشر بدأ ولم يصل نهايته (انقطاع كهرباء أو قتل)
PROGRESS_MARK="$MARKS/masar-deploy-in-progress"
# معرّفات صور حملت وسومنا في عمليات نشر سابقة: وحدها تُحذف بعد نشر ناجح، متى بقيت بلا وسم
RETIRED_MARK="$MARKS/masar-retired-images"
# آخر نتيجة بصيغة key=value، وسجل النتائج السابقة (يقرؤهما deploy-status.sh)
STATUS_FILE="$MARKS/masar-deploy-status"
# آخر نتيجة نشر، محفوظة ما دام الفرع لا يُعرف أو لا يُجلب، وتعود متى زال السبب
SAVED_STATUS_FILE="$MARKS/masar-deploy-status-before-fetch-failure"
HISTORY_FILE="$MARKS/masar-deploy-history"
HISTORY_LINES=200

mark() { cat "$1" 2>/dev/null || true; }
short() { git -C "$DIR" rev-parse --short "$1"; }
info() { echo "$(date -Is) $*"; }
error() { echo "$(date -Is) ERROR: $*" >&2; }

status_value() { sed -n "s/^$1=//p" "$STATUS_FILE" 2>/dev/null || true; }

# الفرع الذي تتبعه خدمة التحديث على هذا الخادم (bootstrap.sh يكتبه في ملف إضافي للوحدة)، أو لا شيء. منه يأخذ
# التشغيل اليدوي فرعه: افتراضي ثابت كان سينشر فرعًا آخر فوق الموقع الحي.
service_branch() {
  systemctl show "$PROJECT-update.service" -p Environment 2>/dev/null |
    sed 's/^Environment=//' | tr ' ' '\n' | sed -n 's/^BRANCH=//p' | tail -n 1 || true
}

# record_status <state> <step> <target> <message>
# state: in_progress، success، rolled_back، failed (الموقع قد يكون متوقفًا إن كانت الخطوة switch)، refused.
# الكتابة ذرّية. السجل التاريخي لا يكرر النتيجة نفسها كل دورة.
record_status() {
  local before now
  before="$(status_value state) $(status_value step) $(status_value target)"
  now="$(date -Is)"
  printf 'state=%s\nstep=%s\ntarget=%s\nbranch=%s\nat=%s\nmessage=%s\n' \
    "$1" "$2" "$3" "${BRANCH:-unknown}" "$now" "$4" >"$STATUS_FILE.tmp"
  mv -f "$STATUS_FILE.tmp" "$STATUS_FILE"
  if [ "$1" = in_progress ] || [ "$before" = "$1 $2 $3" ]; then
    return 0
  fi
  printf '%s %s step=%s target=%s branch=%s %s\n' "$now" "$1" "$2" "$3" "${BRANCH:-unknown}" "$4" >>"$HISTORY_FILE"
  tail -n "$HISTORY_LINES" "$HISTORY_FILE" >"$HISTORY_FILE.tmp"
  mv -f "$HISTORY_FILE.tmp" "$HISTORY_FILE"
}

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

app_image() { docker inspect --format '{{.Image}}' "$APP_CONTAINER" 2>/dev/null || true; }

# يُسجَّل قبل البناء ما تحمله وسومنا الأربعة: البناء والتبديل ينقلانها، فتبقى الصورة القديمة بلا اسم على القرص.
remember_images() {
  local tag
  {
    mark "$RETIRED_MARK"
    for tag in candidate latest rollback previous; do
      docker image inspect --format '{{.Id}}' "$IMAGE:$tag" 2>/dev/null || true
    done
  } | sort -u >"$RETIRED_MARK.tmp"
  mv -f "$RETIRED_MARK.tmp" "$RETIRED_MARK"
}

# تنظيف القرص بعد نشر ناجح (القرار 209). بالمعرّف من قائمتنا وحدها، وبلا --force: Docker يرفض حذف صورة تستعملها
# أي حاوية. صورة عليها وسم تبقى، فالعاملة وprevious محميتان. الفشل لا يمس نتيجة النشر، والباقي يُعاد في النشر التالي.
remove_retired_images() {
  local id tags running removed=0
  running="$(app_image)"
  [ -n "$running" ] && [ -f "$RETIRED_MARK" ] || return 0
  : >"$RETIRED_MARK.tmp"
  while read -r id; do
    [ -n "$id" ] || continue
    tags="$(docker image inspect --format '{{len .RepoTags}}' "$id" 2>/dev/null)" || continue
    if [ "$tags" = 0 ] && [ "$id" != "$running" ] && docker image rm "$id" >/dev/null 2>&1 </dev/null; then
      removed=$((removed + 1))
    else
      printf '%s\n' "$id" >>"$RETIRED_MARK.tmp"
    fi
  done <"$RETIRED_MARK"
  mv -f "$RETIRED_MARK.tmp" "$RETIRED_MARK"
  info "removed $removed old site image(s); the running and previous releases are kept"
}

# وسم الإصدار الذي بُنيت منه حاوية الموقع (APP_VERSION في صورتها)، ويُقرأ من إعداد الحاوية فيصح وهي
# متوقفة أيضًا. HEAD لا يكفي دليلًا على ما يعمل: الترقية بالصورة مباشرة تبدّل الحاوية ولا تحرّك HEAD.
version_of() {
  docker "$@" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^APP_VERSION=//p' || true
}
running_commit() { version_of inspect "$APP_CONTAINER"; }

# هل لحاوية الموقع وجود (عاملة أو متوقفة)؟ بلا حاوية لا إصدار يُحمى: نشر أول.
container_exists() { docker inspect --format '{{.Id}}' "$APP_CONTAINER" >/dev/null 2>&1; }

# يحوّل وسم إصدار إلى إيداع كامل إن كان إيداعًا موجودًا في هذا المستودع، وإلا لا يطبع شيئًا (مجهول).
# الوسم يُقبل بصيغة SHA فقط: «dev» أو اسم فرع قد يطابق مرجعًا محليًّا لا علاقة له بالصورة. ولا جلب
# من الشبكة هنا: إيداع غير موجود محليًّا يبقى مجهولًا، والمجهول يُرفض.
resolve_commit() {
  [[ "$1" =~ ^[0-9a-f]{7,40}$ ]] || return 0
  git -C "$DIR" rev-parse --verify --quiet "$1^{commit}" 2>/dev/null || true
}

# هل يحمل الإيداع سكربتات هذا المسار؟ إيداع أقدم منها (79f2c9e) يعيد عند وضعه على القرص update.sh القديم، فتشغّله
# الدورة التالية بقواعده: بلا نسخة ولا تراجع، وقد ينشر ما رُفض للتو. لا يُوضع على القرص أبدًا.
has_hardened_scripts() { git -C "$DIR" cat-file -e "$1:deploy/update-lib.sh" 2>/dev/null; }

# هل كُتب إعداد restic؟ تصنيف سريع فقط: الحكم الأخير لـbackup.sh نفسه، وهو يفشل إن نقصت قيمة.
backup_configured() {
  local key
  for key in RESTIC_REPOSITORY RESTIC_PASSWORD; do
    grep -Eq "^[[:space:]]*(export[[:space:]]+)?${key}[[:space:]]*=[[:space:]]*[\"']?[^[:space:]\"'#]" \
      "$ENV_FILE" 2>/dev/null || return 1
  done
}

# السجل الفاشل يمنع أي ترحيل بعده، ولا حل آلي له: هذه أوامر حله بيد المالك.
print_migration_recovery() {
  local c="docker compose --project-name $PROJECT -f $DIR/deploy/compose.yml --env-file $ENV_FILE"
  cat >&2 <<RECOVERY
  The running container was NOT replaced. Do not restart it or the host before this is resolved: an image older
  than this deploy flow (79f2c9e) runs migrations at boot and would stop on the failed record.
  Manual recovery (docs/DEPLOYMENT.md «استعادة يدوية بعد ترحيل فاشل»):
    $c exec -T db psql -U masar -d masar -c "SELECT migration_name, logs FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL"
    MASAR_APP_TAG=candidate $c run --rm --no-deps app pnpm --filter @masar/db exec prisma migrate resolve --rolled-back <migration_name>
    BRANCH=${BRANCH:-<deployed branch>} $DIR/deploy/update.sh --force
RECOVERY
}
