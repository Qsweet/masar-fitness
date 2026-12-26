-- الخطوة 5 من 6 (القرار 174): فحص صفوف order_items القائمة. SHARE UPDATE EXCLUSIVE لا يمنع قراءة ولا كتابة
-- (وROW SHARE على product_versions لفحص المفتاح)، فالبيع مستمر أثناء المسح.
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110400_order_items_duration_days_validate ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_duration_unit_for_membership";
ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_duration_days_valid";
ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_product_version_id_duration_days_fkey";

COMMIT;
