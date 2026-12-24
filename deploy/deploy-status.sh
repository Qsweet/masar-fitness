#!/usr/bin/env bash
# حالة النشر: آخر نتيجة لـupdate.sh، والإصدار العامل، وصورة التراجع، وآخر النتائج. قراءة فقط.
# رمز الخروج 1 إن فشل آخر نشر أو رُفض أو انقطع، أو كانت حاوية الموقع غير سليمة.
# shellcheck source-path=SCRIPTDIR
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=update-lib.sh
. "$HERE/update-lib.sh"

HISTORY_SHOWN=5
problems=0

if [ -f "$STATUS_FILE" ]; then
  echo "last deploy:"
  sed 's/^/  /' "$STATUS_FILE"
  if [ "$(status_value state)" != success ]; then
    problems=1
  fi
else
  echo "last deploy: no record (this update.sh has not deployed yet)"
fi

branch="$(service_branch)"
echo "branch followed by $PROJECT-update.service: ${branch:-NOT SET (update.sh refuses without BRANCH=)}"

state="$(app_state)"
echo "site container $APP_CONTAINER: $state, release $(running_commit)"
if [ "$state" != healthy ]; then
  problems=1
fi

if docker image inspect "$IMAGE:previous" >/dev/null 2>&1; then
  echo "rollback image $IMAGE:previous: release $(mark "$PREVIOUS_MARK")"
else
  echo "rollback image $IMAGE:previous: NONE"
fi

if backup_configured; then
  echo "backup repository: configured"
else
  echo "backup repository: NOT configured (update.sh will refuse database migrations)"
fi

if [ -f "$PROGRESS_MARK" ]; then
  echo "a deploy is running, or was interrupted (the next update.sh cycle recovers it)"
fi
if [ -f "$HISTORY_FILE" ]; then
  echo "recent results:"
  tail -n "$HISTORY_SHOWN" "$HISTORY_FILE" | sed 's/^/  /'
fi
echo "log: journalctl -u masar-update.service -n 50 --no-pager"
exit "$problems"
