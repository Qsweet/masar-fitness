-- الخطوة 3 من 6 (القرار 174)، FK2b: أيام سطر الاشتراك لا تخالف النسخة (MATCH SIMPLE: لا يُفحص إن كانت الأيام فارغة).
-- المفتاح الأجنبي يقفل الجدولين حتمًا بـSHARE ROW EXCLUSIVE: order_items أولًا ثم product_versions. هذا القفل لا
-- يتعارض مع القراءة ولا مع FOR SHARE، والطلب والتسوية لا يكتبان في product_versions، فلا يمسك أيٌّ منهما ما ينتظره
-- الترحيل وهو ممسك order_items: لا تعطل متبادل. وتعديل النسخة من اللوحة لا يكتب في order_items. NOT VALID: بلا مسح.
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110200_order_items_duration_days_fkey ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_product_version_id_duration_days_fkey"
    FOREIGN KEY ("product_version_id", "duration_days")
    REFERENCES "product_versions"("id", "duration_days") ON DELETE RESTRICT ON UPDATE RESTRICT
    NOT VALID;

COMMIT;
