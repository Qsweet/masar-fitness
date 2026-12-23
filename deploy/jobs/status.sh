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

# التراجع الآلي (update.sh) يبدّل الصورة ويبقي المؤقتات: صورة أقدم تطابق Moyasar وحده وتخرج بصفر
check_image() {
  if [ "$(docker inspect --format '{{.State.Running}}' "$APP_CONTAINER" 2>/dev/null || true)" != true ]; then
    echo "WARNING: cannot check the app image ($APP_CONTAINER is not running, or docker is not accessible)"
    problems=1
  elif ! docker exec "$APP_CONTAINER" test -f "/app/$PROVIDER_REGISTRY"; then
    echo "!!! WARNING: the running app image has NO payment provider registry (/app/$PROVIDER_REGISTRY)."
    echo "!!! Tabby and Tamara attempts are NOT being reconciled, even if the reconcile job reports success."
    echo "!!! See docs/audit/ROLLBACK_PLAN.md section 4."
    problems=1
  fi
}

check_image
for job in "${JOBS[@]}"; do
  IFS='|' read -r name _group mode _script <<<"$job"
  timer="$name.timer"
  service="$name.service"
  state="$(prop "$timer" ActiveState)"
  if [ "$(prop "$timer" LoadState)" != loaded ] || [ "$state" != active ]; then
    if [ "$mode" = optin ]; then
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
  if [ "$result" != success ] && [ "$result" != - ]; then
    echo "  FAILED: journalctl -u $service -n 30 --no-pager"
    problems=1
  fi
done

systemctl list-timers 'masar-*' --no-pager || true
exit "$problems"
