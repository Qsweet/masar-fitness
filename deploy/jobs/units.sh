# shellcheck shell=bash
# قائمة المهام المجدولة التي يديرها deploy/jobs (يقرؤها install.sh وstatus.sh).
# كل سطر: اسم الوحدة | مجلد وحداتها تحت deploy/ | auto أو optin-<خيار> | سكربت المهمة داخل صورة الموقع،
# أو `-` لمهمة تعمل على الخادم نفسه لا داخل الصورة.
# optin-<خيار>: تُنسخ وحدتها ولا يُفعَّل مؤقتها إلا بـ--with-<خيار> (docs/OPERATIONS_JOBS.md).
# السكربت المذكور دليل الصورة: providers.ts للمطابقة لأنه يغطي تابي وتمارا، وصورة 79f2c9e لا تحويه.
# النسخ الاحتياطي (backup/install.sh) وتحديث الموقع (bootstrap.sh) لهما مثبّتاهما ولا يُمسّان هنا.
# shellcheck disable=SC2034
APP_CONTAINER=masar-app-1
# سجل مزوّدي المطابقة: صورة بلا هذا الملف تطابق Moyasar وحده وتخرج بصفر
# shellcheck disable=SC2034
PROVIDER_REGISTRY=packages/payments/scripts/providers.ts
# shellcheck disable=SC2034
JOBS=(
  "masar-payments-reconcile|payments/systemd|auto|$PROVIDER_REGISTRY"
  "masar-orders-expire|payments/systemd|auto|packages/db/prisma/expire-orders.ts"
  "masar-tracking-dispatch|tracking/systemd|auto|packages/tracking/scripts/dispatch.ts"
  "masar-tracking-purge|tracking/systemd|auto|packages/tracking/scripts/purge.ts"
  "masar-order-receipts|jobs/systemd|auto|apps/web/scripts/dispatch-order-receipts.ts"
  "masar-installments|jobs/systemd|auto|apps/web/scripts/run-installments.ts"
  "masar-digital-delivery|jobs/systemd|auto|apps/web/scripts/dispatch-digital-delivery.ts"
  "masar-crm-dispatch|jobs/systemd|auto|apps/web/scripts/dispatch-crm.ts"
  "masar-leads-purge|jobs/systemd|auto|packages/db/prisma/purge-leads.ts"
  "masar-memberships-activate|jobs/systemd|optin-membership-activation|packages/db/prisma/activate-scheduled-memberships.ts"
  "masar-jobs-heartbeat|jobs/systemd|auto|-"
)
