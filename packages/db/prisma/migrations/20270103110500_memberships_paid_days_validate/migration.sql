-- الخطوة 6 من 6 (القرار 174): فحص صفوف memberships القائمة. SHARE UPDATE EXCLUSIVE لا يمنع قراءة ولا كتابة.
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110500_memberships_paid_days_validate ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "memberships" VALIDATE CONSTRAINT "memberships_term_unit";
ALTER TABLE "memberships" VALIDATE CONSTRAINT "memberships_period_length";

COMMIT;
