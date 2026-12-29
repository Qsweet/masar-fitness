-- حادثة لكل دفعة تقسيط لا لكل طلب (القرار 213): بعد أن صارت الحوادث تُغلق، دفعة أخرى على الطلب نفسه كانت
-- تُطوى بصمت خلف المغلقة. الدفعة نفسها لا تفتح ثانية ولو أُغلقت حادثتها. الفهرس الجديد أوسع قبولًا من القديم،
-- فلا صف قائم يخالفه، والصورة الأقدم تعمل فوقه كما هي.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270117090100_bnpl_incident_per_payment ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

CREATE UNIQUE INDEX "payment_incidents_no_attempt_payment_key"
  ON "payment_incidents" ("order_id", "kind", (COALESCE("data" ->> 'providerPaymentId', '')))
  WHERE "attempt_id" IS NULL;
DROP INDEX "payment_incidents_null_attempt_unique_idx";

COMMIT;
