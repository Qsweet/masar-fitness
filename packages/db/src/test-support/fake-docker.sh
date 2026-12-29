#!/usr/bin/env bash
# docker مزيف لاختبار deploy/update.sh: حالة الصور والحاوية والقاعدة ملفات في $FAKE_STATE. لا يتصل بشيء.
# أعطال تُطلب من البيئة: FAIL_BUILD، BAD_PROXY (اسم ملف موقع تالف)، STALE_CANDIDATE (بناء يترك صورة قديمة تحت الوسم)، FAIL_MIGRATE، BAD_HEALTH وBAD_SMOKE (قوائم إصدارات)، KILL_AT.
set -euo pipefail
S="$FAKE_STATE"
echo "docker tag=${MASAR_APP_TAG:-} $*" >>"$FAKE_LOG"

listed() { [[ " $1 " == *" $2 "* ]]; }
# قتل السكربت الأب في نقطة محددة: انقطاع مفاجئ بلا مصائد
maybe_kill() { if [ "${KILL_AT:-}" = "$1" ]; then kill -9 "$PPID" && exit 137; fi; }
start_container() {
  local id version
  read -r id version <"$S/tags/latest"
  printf '%s %s\n' "$id" "$version" >"$S/container"
  # start.sh يرفض الإقلاع ومخطط القاعدة أقدم من الصورة: حلقة إعادة تشغيل
  if [ "$(cat "$S/db")" = pending ] && [ "$version" = "$(cat "$S/needs-schema" 2>/dev/null)" ]; then
    echo looping >"$S/health"
  elif listed "${BAD_HEALTH:-}" "$version"; then echo unhealthy >"$S/health"; else echo healthy >"$S/health"; fi
}
print_env() { printf 'NODE_ENV=production\nAPP_VERSION=%s\n' "$1"; }

fake_compose() {
  while [[ "$1" == -* ]]; do shift 2; done
  case "$*" in
    build*)
      [ -z "${FAIL_BUILD:-}" ] || exit 1
      [ -z "${STALE_CANDIDATE:-}" ] || APP_VERSION="$STALE_CANDIDATE"
      echo "img-$APP_VERSION $APP_VERSION" >"$S/tags/${MASAR_APP_TAG:-latest}"
      touch "$S/images/img-$APP_VERSION"
      maybe_kill build
      ;;
    "run --rm --no-deps -T caddy caddy validate "*) [ -z "${BAD_PROXY:-}" ] || exit 1 ;;
    "run --rm --no-deps -T caddy sh -c "*) echo "${BAD_PROXY:-}" ;;
    "ps --quiet"*) [ ! -f "$S/no-db" ] || exit 0 && echo db-id ;;
    *" db") rm -f "$S/no-db" ;;
    up*)
      start_container
      maybe_kill up
      ;;
    *"db-check.mjs plan")
      case "$(cat "$S/db")" in
        current) exit 0 ;;
        pending) exit 10 ;;
        failed) exit 11 ;;
        empty) exit 13 ;;
        *) exit 1 ;;
      esac
      ;;
    *migrate:deploy)
      if [ -n "${FAIL_MIGRATE:-}" ]; then
        echo failed >"$S/db"
        exit 1
      fi
      echo current >"$S/db"
      ;;
    *) exit 97 ;;
  esac
}

case "$1" in
  compose)
    shift
    fake_compose "$@"
    ;;
  tag)
    if [ -f "$S/tags/${2#*:}" ] && [[ "$2" == *:* ]]; then
      cp "$S/tags/${2#*:}" "$S/tags/${3#*:}"
    else
      # وسم بمعرّف الصورة نفسه، كما يعيده `docker inspect .Image`
      echo "$2 ${2#img-}" >"$S/tags/${3#*:}"
    fi
    ;;
  image)
    # صورة بمعرّفها: ما زالت على القرص ما دام ملفها في images، ووسومها ما يشير إليها من tags
    if [[ "${*: -1}" == img-* ]]; then
      id="${*: -1}"
      [ -f "$S/images/$id" ] || exit 1
      if [ "$2" = rm ]; then
        [ -z "${FAIL_REMOVE:-}" ] || exit 1
        # كما يفعل Docker: لا حذف لصورة تستعملها حاوية
        [ "$(cut -d' ' -f1 "$S/container")" != "$id" ] || exit 1
        rm "$S/images/$id"
      else
        cat "$S"/tags/* | grep -c "^$id " || true
      fi
      exit 0
    fi
    [ -f "$S/tags/${3#*:}" ] || { [ "$3" = --format ] && [ -f "$S/tags/${5#*:}" ]; } || exit 1
    case "$*" in
      *Config.Env*) print_env "$(cut -d' ' -f2 "$S/tags/${3#*:}")" ;;
      *"{{.Id}}"*) cut -d' ' -f1 "$S/tags/${5#*:}" ;;
    esac
    ;;
  inspect)
    [ -f "$S/container" ] || exit 1
    case "$*" in
      *RestartCount*)
        case "$(cat "$S/health")" in
          looping) echo "restarting 4 starting" ;;
          *) echo "running 0 $(cat "$S/health")" ;;
        esac
        ;;
      *Config.Env*) print_env "$(cut -d' ' -f2 "$S/container")" ;;
      *"{{.Image}}"*) cut -d' ' -f1 "$S/container" ;;
      *) echo container-id ;;
    esac
    ;;
  exec)
    version="$(cut -d' ' -f2 "$S/container")"
    if [ "$2" = -i ]; then
      cat >/dev/null
      if listed "${BAD_SMOKE:-}" "$version"; then exit 1; fi
      [ "$4" = EXPECT_VERSION= ] || [ "$4" = "EXPECT_VERSION=$version" ] || exit 1
    else
      [ "$(cat "$S/db")" = current ] || exit 10
    fi
    ;;
  *) exit 97 ;;
esac
