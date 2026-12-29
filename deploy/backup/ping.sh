# shellcheck shell=bash
# نبضة لخدمة مراقبة بنمط healthchecks.io. يستوردها lib.sh للنسخ، وdeploy/jobs/heartbeat.sh للمهام.
PING_TIMEOUT_SECONDS=10

# ping_url <اسم المتغير> <الرابط> <ok|fail>: الرابط عند النجاح، و/fail عند الفشل، ولا شيء إن كان فارغًا.
# الرابط سر (من يعرفه يزيّف النبضة)، فيُمرَّر لـcurl من stdin بملف إعداده (-K -) لا وسيطًا يظهر في قائمة العمليات.
ping_url() {
  local name="$1" url="$2" outcome="$3"
  [ -n "$url" ] || return 0
  if [[ ! "$url" =~ ^https://[^[:space:]\"]+$ ]]; then
    log "$name يجب أن يبدأ بـhttps:// بلا مسافات ولا علامات تنصيص؛ لم تُرسل النبضة"
    return 0
  fi
  [ "$outcome" = ok ] || url="${url%/}/fail"
  printf 'url = "%s"\n' "$url" |
    curl -gfsS -m "$PING_TIMEOUT_SECONDS" --retry 3 -o /dev/null -K - ||
    log "تعذّر إرسال النبضة إلى المراقبة"
}
