#!/usr/bin/env bash
# نبضة المهام المجدولة (القرار 213): حكم status.sh يصل إلى خدمة مراقبة خارجية عبر JOBS_PING_URL في
# deploy/.env. سليم ⇒ الرابط، وفيه خلل ⇒ /fail، وخادم متوقف ⇒ لا نبضة فتنبّه الخدمة بالغياب.
# بلا JOBS_PING_URL لا يفعل شيئًا. قراءة فقط: لا يعيد تشغيل مهمة ولا يصلح شيئًا.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# تقرؤهما env_value
# shellcheck disable=SC2034
ENV_FILE="${MASAR_ENV_FILE:-${MASAR_DIR:-/opt/masar}/deploy/.env}"
# shellcheck disable=SC2034
BACKUP_RUNTIME=compose
# نشر يجري يوقف الحاوية دقيقة أو اثنتين: الخلل يُعاد فحصه قبل أن يُبلَّغ به
RECHECK_SECONDS="${JOBS_RECHECK_SECONDS:-150}"

log() { printf '%s\n' "$*" >&2; }
die() {
  log "خطأ: $*"
  exit 1
}
# shellcheck source=../backup/envfile.sh
. "$HERE/../backup/envfile.sh"
# shellcheck source=../backup/ping.sh
. "$HERE/../backup/ping.sh"

url="$(env_value JOBS_PING_URL)"
if [ -z "$url" ]; then
  log "JOBS_PING_URL غير مضبوط: لا تنبيه عند توقف مهمة (docs/OPERATIONS_JOBS.md)"
  exit 0
fi

outcome=ok
if ! "$BASH" "$HERE/status.sh" >/dev/null 2>&1; then
  sleep "$RECHECK_SECONDS"
  "$BASH" "$HERE/status.sh" >&2 || outcome=fail
fi
ping_url JOBS_PING_URL "$url" "$outcome"
