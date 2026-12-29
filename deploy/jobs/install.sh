#!/usr/bin/env bash
# يثبّت مؤقتات المهام المجدولة على الخادم (docs/OPERATIONS_JOBS.md). يشغّله المالك وحده. تكراره آمن.
# لا يعيد تشغيل الموقع ولا Caddy، ولا يمس وحدة خارج قائمته. لا يشغّل أمر مهمة بنفسه، لكن تفعيل
# المؤقتات (`enable --now`) قد يطلق مهامًا فورًا، وهي تكتب في القاعدة: مرسِل القياس فورًا (مضت OnBootSec)،
# ومؤقتات Persistent فورًا إن فاتها موعد منذ آخر تشغيل (إعادة تثبيت بعد إزالة)، ومنها تفريغ القياس.
#   install.sh --dry-run                  يطبع ما سيفعله ولا يغيّر شيئًا
#   install.sh                            ينسخ الوحدات ويفعّل مؤقتات `auto` في units.sh
#   install.sh --with-<خيار>              ومعها مؤقت المهمة optin-<خيار> (اقرأ الوثيقة أولًا)
#   install.sh --force                    يستبدل وحدة محجوبة (masked) أيضًا
#   install.sh --uninstall [--dry-run]    يوقف المؤقتات ويحذف وحداتها
# وحدة موجودة تختلف تُحفظ نسختها بجانبها (.bak-الوقت) قبل الكتابة فوقها.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=units.sh
. "$HERE/units.sh"

MASAR_DIR="${MASAR_DIR:-/opt/masar}"
SYSTEMD_DIR="${MASAR_SYSTEMD_DIR:-/etc/systemd/system}"
# المسار المكتوب في ExecStart بالوحدات
DOCKER_BIN="${MASAR_DOCKER_BIN:-/usr/bin/docker}"
DRY_RUN=0
UNINSTALL=0
FORCE=0
OPTINS=""
REFUSED=0

die() {
  echo "ERROR: $*" >&2
  exit 1
}

usage() {
  local job _name _group mode _script options=""
  for job in "${JOBS[@]}"; do
    IFS='|' read -r _name _group mode _script <<<"$job"
    if [[ "$mode" == optin-* ]]; then
      options="$options [--with-${mode#optin-}]"
    fi
  done
  echo "usage: install.sh [--dry-run]$options [--force] | --uninstall [--dry-run]"
}

# خيار لا مهمة له يُرفض كأي خيار مجهول
is_optin() {
  local job _name _group mode _script
  for job in "${JOBS[@]}"; do
    IFS='|' read -r _name _group mode _script <<<"$job"
    [ "$mode" = "optin-$1" ] && return 0
  done
  return 1
}

# كل أمر يغيّر الخادم يمر من هنا، فلا يفوت التجربة الجافة تغيير
run() {
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "would run: $*"
  else
    "$@"
  fi
}

parse_args() {
  local arg
  for arg in "$@"; do
    case "$arg" in
      --dry-run) DRY_RUN=1 ;;
      --uninstall) UNINSTALL=1 ;;
      --force) FORCE=1 ;;
      --with-*)
        is_optin "${arg#--with-}" || die "unknown argument: $arg ($(usage))"
        OPTINS="$OPTINS ${arg#--with-} "
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      *) die "unknown argument: $arg ($(usage))" ;;
    esac
  done
  if [ "$UNINSTALL" -eq 1 ] && { [ -n "$OPTINS" ] || [ "$FORCE" -eq 1 ]; }; then
    die "--uninstall takes only --dry-run"
  fi
}

# الحاوية تعمل أيضًا أثناء الترحيل في إقلاعها: المطلوب healthy إن كان لها فحص صحة
require_healthy_app() {
  local running="" health=""
  read -r running health < <(docker inspect --format \
    '{{.State.Running}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' \
    "$APP_CONTAINER" 2>/dev/null) || true
  [ "$running" = true ] ||
    die "app container $APP_CONTAINER (compose project masar) is absent or not running"
  case "$health" in
    healthy) ;;
    none) echo "note: $APP_CONTAINER defines no healthcheck; checked only that it is running" ;;
    *) die "app container $APP_CONTAINER is not healthy yet (health: $health): wait for the deploy to finish" ;;
  esac
}

# التثبيت فقط: الإزالة تعمل ولو كان الموقع متوقفًا (هذا وقت التراجع)
require_app() {
  local file job name _group _mode script
  for file in "$MASAR_DIR/deploy/compose.yml" "$MASAR_DIR/deploy/.env"; do
    [ -f "$file" ] || die "missing $file: this is not a Masar server"
  done
  [ -x "$DOCKER_BIN" ] || die "$DOCKER_BIN is missing: the units call docker by that path"
  require_healthy_app
  # صورة أقدم من هذه الوحدات: مؤقت يفشل كل دقيقتين، أو لا يطابق ما يظنه المالك
  for job in "${JOBS[@]}"; do
    IFS='|' read -r name _group _mode script <<<"$job"
    [ "$script" != - ] || continue
    docker exec "$APP_CONTAINER" test -f "/app/$script" ||
      die "the running app image has no /app/$script (needed by $name): deploy the new image first"
  done
}

# حجب المالك لوحدة: رابط إلى /dev/null، أو ملف فارغ، أو ما يقوله systemd
is_masked() {
  local dest="$SYSTEMD_DIR/$1"
  if [ -L "$dest" ] && [ "$(readlink "$dest")" = /dev/null ]; then
    return 0
  fi
  [ -f "$dest" ] && [ ! -s "$dest" ] && return 0
  [[ "$(systemctl is-enabled "$1" 2>/dev/null || true)" == masked* ]]
}

install_unit() {
  local unit="$1" source="$2" dest="$SYSTEMD_DIR/$1" backup
  if is_masked "$unit"; then
    echo "$unit: MASKED (replacing it because of --force)"
    # حجب وقتي (masked-runtime) يترك الملف الحقيقي في مكانه: نسخة قبل حذفه
    if [ -f "$dest" ] && [ ! -L "$dest" ] && [ -s "$dest" ]; then
      run cp -p "$dest" "$dest.bak-$(date -u +%Y%m%dT%H%M%SZ)"
    fi
    run systemctl unmask "$unit"
    run rm -f "$dest"
  elif [ ! -e "$dest" ]; then
    echo "$unit: new"
  elif cmp -s "$source" "$dest"; then
    echo "$unit: identical"
  else
    backup="$dest.bak-$(date -u +%Y%m%dT%H%M%SZ)"
    echo "$unit: DIFFERENT (- installed, + repository); backup: $backup"
    diff -u "$dest" "$source" | tail -n +3 | grep '^[-+]' | head -n 20 || true
    run cp -p "$dest" "$backup"
  fi
  run install -m 644 "$source" "$dest"
}

# مؤقت اختياري لم يُطلب هذه المرة وقد فُعّل سابقًا: يبقى، ويُقال ذلك صراحةً
report_optional_timer() {
  local timer="$1" option="$2"
  if systemctl is-enabled --quiet "$timer" 2>/dev/null || systemctl is-active --quiet "$timer" 2>/dev/null; then
    echo "WARNING: $timer is STILL RUNNING from an earlier install. To stop it: systemctl disable --now $timer"
  else
    echo "note: $timer is copied but NOT enabled (use --with-$option)"
  fi
}

install_units() {
  local job name group mode _script suffix source timers=()
  for job in "${JOBS[@]}"; do
    IFS='|' read -r name group mode _script <<<"$job"
    if [ "$FORCE" -eq 0 ] && { is_masked "$name.timer" || is_masked "$name.service"; }; then
      echo "$name: MASKED, refused: someone disabled it on purpose with 'systemctl mask'. Use --force to replace it"
      REFUSED=1
      continue
    fi
    for suffix in service timer; do
      source="$HERE/../$group/$name.$suffix"
      [ -f "$source" ] || die "missing unit file $source"
      install_unit "$name.$suffix" "$source"
    done
    if [ "$mode" = auto ] || [[ "$OPTINS" == *" ${mode#optin-} "* ]]; then
      timers+=("$name.timer")
    else
      report_optional_timer "$name.timer" "${mode#optin-}"
    fi
  done
  run systemctl daemon-reload
  if [ "${#timers[@]}" -gt 0 ]; then
    run systemctl enable --now "${timers[@]}"
  fi
}

uninstall_units() {
  local job name _rest unit found=0
  for job in "${JOBS[@]}"; do
    IFS='|' read -r name _rest <<<"$job"
    if [ -f "$SYSTEMD_DIR/$name.timer" ] && ! is_masked "$name.timer"; then
      run systemctl disable --now "$name.timer"
    fi
    for unit in "$name.timer" "$name.service"; do
      # الحجب يبقى: هو قرار من وضعه
      if [ ! -f "$SYSTEMD_DIR/$unit" ] || is_masked "$unit"; then
        continue
      fi
      found=1
      run rm -f "$SYSTEMD_DIR/$unit"
    done
  done
  if [ "$found" -eq 0 ]; then
    echo "nothing to uninstall"
    return
  fi
  run systemctl daemon-reload
  echo "note: a cycle already running inside the app container is not killed; it finishes on its own"
}

main() {
  parse_args "$@"
  [ "$(id -u)" -eq 0 ] || die "run as root"
  if [ "$UNINSTALL" -eq 1 ]; then
    uninstall_units
  else
    require_app
    install_units
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "dry run: nothing was changed"
  elif [ "$UNINSTALL" -eq 0 ]; then
    # رمز status.sh لا يُفشل التثبيت: نتيجة دورة سابقة فاشلة تُعرض ولا تعني أن التثبيت فشل
    bash "$HERE/status.sh" || true
  fi
  [ "$REFUSED" -eq 0 ] || die "one or more masked units were not installed (see above)"
}

main "$@"
