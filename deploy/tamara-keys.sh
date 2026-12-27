#!/usr/bin/env bash
# مفاتيح تمارا على الخادم: إدخال مخفي، ونسخة من ملف البيئة، ثم إعادة تشغيل الموقع وحده.
#   sudo bash /opt/masar/deploy/tamara-keys.sh        إدخال المفتاحين وتشغيل تمارا
#   sudo bash /opt/masar/deploy/tamara-keys.sh off    إخفاء تمارا (يُفرغ المفتاحين)
# لا تُطبع قيمة أبدًا: أسماء وأطوال فقط.
set -euo pipefail
umask 077

DIR="${MASAR_DEPLOY_DIR:-/opt/masar/deploy}"
ENV_FILE="$DIR/.env"
MIN_LENGTH=20

[ -f "$ENV_FILE" ] || { echo "لا يوجد $ENV_FILE" >&2; exit 1; }

# ما يُلصق قد يحمل مسافات أو محارف اتجاه غير مرئية
read_key() {
  local label="$1" value
  read -rsp "$label (لن يظهر ما تلصقه): " value
  echo >&2
  value="$(printf %s "$value" | LC_ALL=C tr -cd 'A-Za-z0-9._-')"
  if [ "${#value}" -lt "$MIN_LENGTH" ]; then
    echo "القيمة قصيرة أو فارغة. لم يتغير شيء." >&2
    return 1
  fi
  printf %s "$value"
}

API="" NOTIFY=""
if [ "${1:-}" != "off" ]; then
  API="$(read_key 'API Token')"
  NOTIFY="$(read_key 'Notification key')"
  if [ "$API" = "$NOTIFY" ]; then
    echo "المفتاحان متطابقان: أحدهما لُصق مرتين. لم يتغير شيء." >&2
    exit 1
  fi
fi

BACKUP="$ENV_FILE.before-tamara"
NEW="$(mktemp "$DIR/.env.XXXXXX")"
trap 'rm -f "$NEW"' EXIT
grep -vE '^(TAMARA_API_TOKEN|TAMARA_NOTIFICATION_TOKEN|TAMARA_SANDBOX)=' "$ENV_FILE" > "$NEW" || [ $? -eq 1 ]
[ -z "$(tail -c1 "$NEW")" ] || echo >> "$NEW"
if [ -n "$API" ]; then
  printf 'TAMARA_API_TOKEN=%s\nTAMARA_NOTIFICATION_TOKEN=%s\n' "$API" "$NOTIFY" >> "$NEW"
fi
cp -p "$ENV_FILE" "$BACKUP"
chown --reference="$ENV_FILE" "$NEW"
chmod --reference="$ENV_FILE" "$NEW"
mv "$NEW" "$ENV_FILE"
trap - EXIT

if [ -n "$API" ]; then
  echo "حُفظ: TAMARA_API_TOKEN (${#API} محرفًا)، TAMARA_NOTIFICATION_TOKEN (${#NOTIFY} محرفًا)"
else
  echo "أُفرغ مفتاحا تمارا: ستختفي من صفحة الدفع"
  echo "تنبيه: من بدأ الدفع بتمارا ولم يُفعَّل بعد لن يُفعَّل آليًّا وتمارا مطفأة. راجع طلباته المعلقة في اللوحة."
fi
docker compose --project-name masar -f "$DIR/compose.yml" --env-file "$ENV_FILE" up -d --no-build app
echo "تم. النسخة السابقة: $BACKUP"
