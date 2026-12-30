#!/usr/bin/env bash
# فتح شراء تعليم السباحة (القرار 218): يسأل عن مدة الحصة وعدد المتدربين والمدرب، ثم يعرض الخطة ولا يكتب إلا
# بعد «نعم». الباقة 690 وللمشتركين 390، ومواعيد المدرب تُفتح وحدها. إعادته بلا أثر على ما أُدخل.
#   sudo bash /opt/masar/deploy/swimming-open.sh
set -euo pipefail

DIR="${MASAR_DEPLOY_DIR:-/opt/masar/deploy}"
ENV_FILE="$DIR/.env"
[ -f "$ENV_FILE" ] || { echo "لا يوجد $ENV_FILE" >&2; exit 1; }

# ما يُلصق قد يحمل محارف اتجاه غير مرئية
ascii() { printf %s "$1" | LC_ALL=C tr -cd 'A-Za-z0-9@._+,:-'; }

read -rp "بريدك في لوحة الإدارة: " EMAIL
read -rp "مدة الحصة بالدقائق (مثل 60): " MINUTES
read -rp "عدد المتدربين في الحصة: " SEATS
read -rp "اسم المدرب بالعربية: " NAME_AR
read -rp "اسم المدرب بالإنجليزية: " NAME_EN
read -rp "ساعات عمله (مثل 13:00-22:00): " HOURS
read -rp "يوم إجازته (fri أو sat أو sun أو mon أو tue أو wed أو thu، أو none): " OFF
EMAIL="$(ascii "$EMAIL")" MINUTES="$(ascii "$MINUTES")" SEATS="$(ascii "$SEATS")"
HOURS="$(ascii "$HOURS")" OFF="$(ascii "$OFF")"

masar() {
  docker compose --project-name masar -f "$DIR/compose.yml" --env-file "$ENV_FILE" \
    exec -T app pnpm --silent --filter @masar/db "$@" </dev/null
}
package() { masar swimming:import --minutes "$MINUTES" --staff-email "$EMAIL" "$@"; }
coach() {
  masar coaches:import --category swimming --minutes "$MINUTES" --seats "$SEATS" \
    --days-off "$OFF" --coach "$NAME_AR|$NAME_EN|$HOURS" --staff-email "$EMAIL" "$@"
}

echo
if ! package || ! coach; then
  echo "لم يُكتب شيء. صحّح ما ذُكر أعلاه وأعد الأمر." >&2
  exit 1
fi
echo
read -rp "اكتب نعم لفتح الشراء الآن: " ANSWER
[[ "$ANSWER" == *نعم* ]] || { echo "لم يُكتب شيء."; exit 0; }
# المدرب أولًا: باقة تُعرض وهو غير مكتمل لا تُباع، والعكس لا يضر
coach --apply
package --apply
echo "تم. راجع: https://mastersway.co/programs/adult-swimming"
