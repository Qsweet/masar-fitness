-- عضويات أقصر من شهر: تذكرة يوم أو أسبوع (القرار 174). الخطوة 1 من 6: نسخة المنتج.
--
-- ست خطوات متتابعة، كل واحدة معاملة مستقلة تقفل جدولًا حيًّا واحدًا قفلًا قويًّا، فلا تمسك جدولًا وهي تنتظر آخر
-- يمسكه طلب أو تسوية (تعطل متبادل يُسقط طلب العميل). المهلة 5 ثوانٍ: لا يقف متسوّق خلف الترحيل أكثر منها.
--
-- إضافة فقط: لا يُعدَّل صف قائم ولا يُحذف عمود. الصورة القديمة لا تعرف الأعمدة الجديدة فتتركها فارغة أو صفرًا،
-- وكل القيود الجديدة تقبل ذلك، فتعمل بعد كل خطوة منها وبعد الرجوع إليها. والمنتج الذي مدته أيام لا تبيعه
-- (`isSellable` فيها يطلب الأشهر)، فلا يُنشأ به طلب مشوَّه.
--
-- القفل: ACCESS EXCLUSIVE قصير على product_versions (عشرات الصفوف، فالقيود والفهرس تُفحص هنا مباشرة).
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110000_product_versions_duration_days ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "product_versions" ADD COLUMN "duration_days" INTEGER;
ALTER TABLE "product_versions"
  ADD CONSTRAINT "product_versions_duration_days_positive"
    CHECK ("duration_days" IS NULL OR "duration_days" > 0),
  ADD CONSTRAINT "product_versions_duration_single_unit"
    CHECK (num_nonnulls("duration_months", "duration_days") <= 1),
  -- الأشهر المجانية لباقات الأشهر وحدها
  ADD CONSTRAINT "product_versions_duration_days_no_bonus"
    CHECK ("duration_days" IS NULL OR "bonus_months" = 0);
CREATE UNIQUE INDEX "product_versions_id_duration_days_key" ON "product_versions"("id", "duration_days");

-- T5a كما كان، وزيدت الأيام على الشروط التي لا تتغير
CREATE OR REPLACE FUNCTION "product_versions_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id, NEW.product_id, NEW.price_minor, NEW.currency, NEW.duration_months, NEW.duration_days,
      NEW.bonus_months, NEW.valid_from, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.product_id, OLD.price_minor, OLD.currency, OLD.duration_months, OLD.duration_days,
      OLD.bonus_months, OLD.valid_from, OLD.created_at) THEN
    RAISE EXCEPTION 'product_version_terms_immutable';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
