-- سعر العرض النهائي لمنتج واحد (القرار 174): المالك يكتب السعر الذي يدفعه العميل، والخصم يُحسب عند كل
-- تسعير من سعر الكتالوج الحالي. العمود إضافي ويقبل الفراغ: الصورة القديمة لا تقرؤه وتطبّق `amount_minor`
-- (الخصم المشتق لحظة الحفظ) كخصم ثابت، فالسعر نفسه ما لم يتغير سعر الكتالوج. الرجوع آمن.
-- القفل: ACCESS EXCLUSIVE قصير على `promotions` (جدول صغير؛ إضافة عمود بلا افتراضي لا تعيد كتابته،
-- والقيد يفحص صفوفه مرة)، وهو الجدول الوحيد في المعاملة فلا تعطل متبادل مع طلب. المهلة 5 ثوانٍ.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "promotions" ADD COLUMN "final_price_minor" INTEGER;

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_final_price_shape" CHECK (
  "final_price_minor" IS NULL
  OR ("final_price_minor" > 0 AND "discount_kind" = 'fixed_amount' AND "scope" = 'listed_products')
);

COMMIT;
