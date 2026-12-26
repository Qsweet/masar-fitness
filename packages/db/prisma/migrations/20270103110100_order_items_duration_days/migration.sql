-- الخطوة 2 من 6 (القرار 174): أيام سطر الطلب. ACCESS EXCLUSIVE قصير على order_items وحده: القيود NOT VALID تسري
-- على كل كتابة من الآن بلا مسح للجدول، وفحص الصفوف القائمة في 20270103110400 بقفل لا يمنع البيع.
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110100_order_items_duration_days ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "order_items" ADD COLUMN "duration_days" INTEGER;
-- القيد السابق (اشتراك ⇔ أشهر) يُستبدل بأوسع منه: اشتراك ⇔ وحدة واحدة بالضبط، وغيره بلا مدة
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_duration_for_membership";
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_duration_unit_for_membership"
    CHECK (num_nonnulls("duration_months", "duration_days") = CASE WHEN "kind" = 'membership' THEN 1 ELSE 0 END)
    NOT VALID,
  ADD CONSTRAINT "order_items_duration_days_valid"
    CHECK ("duration_days" IS NULL OR ("duration_days" > 0 AND "bonus_months" = 0)) NOT VALID;

COMMIT;
