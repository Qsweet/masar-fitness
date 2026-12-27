#!/usr/bin/env bash
# مفاتيح تابي على الخادم: إدخال مخفي، ونسخة من ملف البيئة، وتشغيل الموقع وحده، ثم تسجيل إشعار الموقع عند
# تابي (لا يُسجَّل من لوحته، بل بواجهته: docs.tabby.ai/api-reference/webhooks/register-a-webhook).
#   sudo bash /opt/masar/deploy/tabby-keys.sh        إدخال المفتاح ورمز المتجر وتشغيل تابي
#   sudo bash /opt/masar/deploy/tabby-keys.sh off    إخفاء تابي (يُفرغ المفتاح والرمز)
# لا تُطبع قيمة مفتاح أبدًا. المفتاح يُرسل إلى api.tabby.sa وحده، ولا يظهر في قائمة العمليات.
set -euo pipefail
umask 077

DIR="${MASAR_DEPLOY_DIR:-/opt/masar/deploy}"
API="${TABBY_REGISTER_BASE:-https://api.tabby.sa}"
ENV_FILE="$DIR/.env"
HOOK_URL="https://mastersway.co/api/payments/webhooks/tabby"
HOOK_HEADER="X-Masar-Tabby-Key"

[ -f "$ENV_FILE" ] || { echo "لا يوجد $ENV_FILE" >&2; exit 1; }

# ما يُلصق قد يحمل مسافات أو محارف اتجاه غير مرئية
clean() { printf %s "$1" | LC_ALL=C tr -cd 'A-Za-z0-9._-'; }

KEY="" CODE=""
if [ "${1:-}" != "off" ]; then
  read -rsp "Secret key (يبدأ بـ sk_ ولن يظهر ما تلصقه): " KEY; echo
  KEY="$(clean "$KEY")"
  case "$KEY" in
    sk_test_*) echo "هذا مفتاح تجريبي: يفعّل اشتراكات بلا مال. استعمل المفتاح الحي (Live). لم يتغير شيء." >&2; exit 1 ;;
    sk_?????????*) ;;
    pk_*) echo "هذا المفتاح العام (Public). المطلوب Secret. لم يتغير شيء." >&2; exit 1 ;;
    *) echo "المفتاح لا يبدأ بـ sk_ أو نُسخ ناقصًا. لم يتغير شيء." >&2; exit 1 ;;
  esac
  read -rp "Merchant code: " CODE
  CODE="$(clean "$CODE")"
  [ -n "$CODE" ] || { echo "رمز المتجر فارغ. لم يتغير شيء." >&2; exit 1; }
fi

# رأس curl من الإدخال القياسي كي لا يظهر المفتاح في قائمة العمليات
tabby() {
  printf 'header = "Authorization: Bearer %s"\nheader = "X-Merchant-Code: %s"\n' "$KEY" "$CODE" |
    curl -sS --max-time 30 -K - -H 'Content-Type: application/json' -w '\n%{http_code}' "$@"
}

LISTED=""
if [ -n "$KEY" ]; then
  LISTED="$(tabby "$API/api/v1/webhooks")" || { echo "تعذر الاتصال بتابي. لم يتغير شيء." >&2; exit 1; }
  STATUS="${LISTED##*$'\n'}"
  if [ "$STATUS" != 200 ]; then
    echo "تابي رفض المفتاح أو رمز المتجر (رمز $STATUS). لم يتغير شيء." >&2
    exit 1
  fi
  echo "تابي قبل المفتاح ورمز المتجر"
fi

# القيمة المحفوظة سُجّلت عند تابي قبل حفظها. وإن ضاعت (نسخة قديمة أو خادم جديد) اشتُقت من المفتاح نفسه،
# فتطابق ما سُجّل به من قبل.
HOOK_VALUE="$(sed -n 's/^TABBY_WEBHOOK_HEADER_VALUE=//p' "$ENV_FILE" | tail -n1)"
if [ -z "$HOOK_VALUE" ] && [ -n "$KEY" ]; then
  HOOK_VALUE="$(printf 'masar-tabby-webhook:%s' "$KEY" | sha256sum | cut -c1-64)"
fi

# الإشعار أولًا: لا يظهر تابي للعملاء إن لم يُسجَّل
if [ -n "$KEY" ]; then
  if [[ "$LISTED" == *"\"$HOOK_URL\""* ]]; then
    echo "إشعار الموقع مسجَّل عند تابي من قبل"
  else
    # الجسم من ملف مؤقت لأن الإدخال القياسي مشغول بالرأس
    TMP="$(mktemp)"
    trap 'rm -f "$TMP"' EXIT
    printf '{"url":"%s","header":{"title":"%s","value":"%s"}}' "$HOOK_URL" "$HOOK_HEADER" "$HOOK_VALUE" > "$TMP"
    RESULT="$(tabby -X POST --data-binary "@$TMP" "$API/api/v1/webhooks" || true)"
    STATUS="${RESULT##*$'\n'}"
    case "$STATUS" in
      2??) echo "سُجِّل إشعار الموقع عند تابي" ;;
      *) echo "تابي لم يقبل تسجيل الإشعار (رمز ${STATUS:-؟}). لم يتغير شيء في الموقع. أرسل صورة هذه الشاشة." >&2; exit 1 ;;
    esac
    rm -f "$TMP"
  fi
fi

BACKUP="$ENV_FILE.before-tabby"
NEW="$(mktemp "$DIR/.env.XXXXXX")"
trap 'rm -f "$NEW"' EXIT
# 1 = لا سطر باقٍ، وما فوقها عطل حقيقي (قرص ممتلئ) فلا يُستبدل الملف
grep -vE '^TABBY_(SECRET_KEY|MERCHANT_CODE|API_BASE|WEBHOOK_HEADER_NAME|WEBHOOK_HEADER_VALUE)=' "$ENV_FILE" > "$NEW" || [ $? -eq 1 ]
[ -z "$(tail -c1 "$NEW")" ] || echo >> "$NEW"
[ -z "$HOOK_VALUE" ] || printf 'TABBY_WEBHOOK_HEADER_NAME=%s\nTABBY_WEBHOOK_HEADER_VALUE=%s\n' "$HOOK_HEADER" "$HOOK_VALUE" >> "$NEW"
[ -z "$KEY" ] || printf 'TABBY_SECRET_KEY=%s\nTABBY_MERCHANT_CODE=%s\n' "$KEY" "$CODE" >> "$NEW"
cp -p "$ENV_FILE" "$BACKUP"
chown --reference="$ENV_FILE" "$NEW"
chmod --reference="$ENV_FILE" "$NEW"
mv "$NEW" "$ENV_FILE"
trap - EXIT

if [ -n "$KEY" ]; then
  echo "حُفظ: TABBY_SECRET_KEY (${#KEY} محرفًا)، TABBY_MERCHANT_CODE ($CODE)"
else
  echo "أُفرغ مفتاح تابي: سيختفي من صفحة الدفع"
  echo "تنبيه: من بدأ الدفع بتابي ولم يُفعَّل بعد لن يُفعَّل آليًّا وتابي مطفأ. راجع طلباته المعلقة في اللوحة."
fi
docker compose --project-name masar -f "$DIR/compose.yml" --env-file "$ENV_FILE" up -d --no-build app
echo "تم. النسخة السابقة: $BACKUP"
