#!/usr/bin/env bash
# حالة المؤقتات: آخر تشغيل والتالي ونتيجة آخر دورة. قراءة فقط.
# رمز الخروج 1 إن كان مؤقت مطلوب غير مفعّل أو متوقف، أو فشلت آخر دورة لأي مهمة مثبّتة، أو كانت صورة
# الموقع العاملة لا تطابق تابي وتمارا.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=units.sh
. "$HERE/units.sh"

prop() {
  local value
  value="$(systemctl show "$1" --property="$2" --value 2>/dev/null || true)"
  echo "${value:--}"
}

problems=0
image_ready=0

# التراجع الآلي (update.sh) يبدّل الصورة ويبقي المؤقتات: صورة أقدم تطابق Moyasar وحده وتخرج بصفر
check_image() {
  if [ "$(docker inspect --format '{{.State.Running}}' "$APP_CONTAINER" 2>/dev/null || true)" != true ]; then
    echo "WARNING: cannot check the app image ($APP_CONTAINER is not running, or docker is not accessible)"
    problems=1
    return
  fi
  image_ready=1
  if ! docker exec "$APP_CONTAINER" test -f "/app/$PROVIDER_REGISTRY"; then
    echo "!!! WARNING: the running app image has NO payment provider registry (/app/$PROVIDER_REGISTRY)."
    echo "!!! Tabby and Tamara attempts are NOT being reconciled, even if the reconcile job reports success."
    echo "!!! See docs/audit/ROLLBACK_PLAN.md section 4."
    problems=1
  fi
}

# pnpm يخرج بصفر حين لا يوجد السكربت في الصورة، فتظهر الدورة ناجحة وهي لم تفعل شيئًا
check_script() {
  if [ "$image_ready" -eq 1 ] && ! docker exec "$APP_CONTAINER" test -f "/app/$1"; then
    echo "  NOT DOING ANYTHING: the running app image has no /app/$1 (older image?)"
    problems=1
  fi
}

check_image
for job in "${JOBS[@]}"; do
  IFS='|' read -r name _group mode script <<<"$job"
  timer="$name.timer"
  service="$name.service"
  state="$(prop "$timer" ActiveState)"
  if [ "$(prop "$timer" LoadState)" != loaded ] || [ "$state" != active ]; then
    if [[ "$mode" == optin-* ]]; then
      echo "$name: not enabled (optional)"
    else
      echo "$name: NOT RUNNING (timer $state)"
      problems=1
    fi
    continue
  fi
  result="$(prop "$service" Result)"
  exit_status="$(prop "$service" ExecMainStatus)"
  finished="$(prop "$service" ExecMainExitTimestamp)"
  if [ "$finished" = - ]; then
    outcome="no finished run since boot"
  else
    outcome="result=$result exit=$exit_status at $finished"
  fi
  echo "$name: last=$(prop "$timer" LastTriggerUSec) next=$(prop "$timer" NextElapseUSecRealtime) $outcome"
  check_script "$script"
  if [ "$result" != success ] && [ "$result" != - ]; then
    echo "  FAILED: journalctl -u $service -n 30 --no-pager"
    problems=1
  fi
done

systemctl list-timers 'masar-*' --no-pager || true
exit "$problems"
