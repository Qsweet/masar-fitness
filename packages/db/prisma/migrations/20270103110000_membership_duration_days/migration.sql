-- عضويات أقصر من شهر: تذكرة يوم أو أسبوع (القرار 174).
--
-- duration_days بجانب duration_months في النسخة وسطر الطلب، وواحد منهما فقط لسطر الاشتراك. و paid_days في
-- الاشتراك بافتراضي صفر. المدة = الأشهر ثم الأيام المدفوعة ثم الأيام المرحَّلة، فحين تكون الأيام صفرًا يطابق
-- القيد الجديد القيد السابق حرفيًا.
--
-- إضافة فقط: لا يُعدَّل صف قائم ولا يُحذف عمود. الصورة القديمة (لا تعرف الأعمدة الجديدة) تكتب أشهرًا وتترك
-- الأيام فارغة أو صفرًا، وكل القيود الجديدة تقبل ذلك، فتعمل على هذا المخطط أثناء النشر وبعد الرجوع إليها.
-- والمنتج الذي مدته أيام لا تبيعه الصورة القديمة (`isSellable` فيها يطلب الأشهر)، فلا يُنشأ به طلب مشوَّه.
--
-- الأقفال: ACCESS EXCLUSIVE قصير على product_versions و order_items و memberships (إضافة عمود فارغ أو بافتراضي
-- ثابت بلا إعادة كتابة، ثم فحص القيود بمسح واحد لجداول صغيرة)، وSHARE ROW EXCLUSIVE للمفتاح الأجنبي الجديد.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270103110000_membership_duration_days ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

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

ALTER TABLE "order_items" ADD COLUMN "duration_days" INTEGER;
-- القيد السابق (اشتراك ⇔ أشهر) يُستبدل بأوسع منه: اشتراك ⇔ وحدة واحدة بالضبط، وغيره بلا مدة
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_duration_for_membership";
ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_duration_unit_for_membership"
    CHECK (num_nonnulls("duration_months", "duration_days") = CASE WHEN "kind" = 'membership' THEN 1 ELSE 0 END),
  ADD CONSTRAINT "order_items_duration_days_valid"
    CHECK ("duration_days" IS NULL OR ("duration_days" > 0 AND "bonus_months" = 0)),
  -- FK2b: أيام سطر الاشتراك لا تخالف النسخة (MATCH SIMPLE: لا يُفحص إن كانت الأيام فارغة)
  ADD CONSTRAINT "order_items_product_version_id_duration_days_fkey"
    FOREIGN KEY ("product_version_id", "duration_days")
    REFERENCES "product_versions"("id", "duration_days") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "memberships" ADD COLUMN "paid_days" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_paid_months_positive";
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_period_length";
ALTER TABLE "memberships"
  ADD CONSTRAINT "memberships_term_unit" CHECK (
    ("paid_months" > 0 AND "paid_days" = 0)
    OR ("paid_months" = 0 AND "bonus_months" = 0 AND "paid_days" > 0)),
  ADD CONSTRAINT "memberships_period_length" CHECK ("starts_on" IS NULL
    OR "ends_on" = ("starts_on" + make_interval(months => "paid_months" + "bonus_months"))::date
                   + "paid_days" + "carried_days");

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

-- الدالة نفسها (20261226090000) وزيدت الأيام المدفوعة على لقطة السطر وعلى الشروط التي لا تتغير
CREATE OR REPLACE FUNCTION "memberships_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  snap record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT i.duration_months, i.duration_days, i.bonus_months, i.membership_start_rule, o.customer_id, o.club_id
      INTO snap
      FROM "order_items" i JOIN "orders" o ON o.id = i.order_id
     WHERE i.id = NEW.order_item_id AND i.order_id = NEW.order_id;
    IF NOT FOUND OR (NEW.paid_months, NEW.paid_days, NEW.bonus_months, NEW.start_rule, NEW.customer_id, NEW.club_id)
       IS DISTINCT FROM (COALESCE(snap.duration_months, 0), COALESCE(snap.duration_days, 0), snap.bonus_months,
                         snap.membership_start_rule, snap.customer_id, snap.club_id) THEN
      RAISE EXCEPTION 'membership_snapshot_mismatch';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.customer_id, NEW.order_id, NEW.order_item_id, NEW.order_paid_at, NEW.item_kind,
      NEW.paid_months, NEW.paid_days, NEW.bonus_months, NEW.start_rule, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.customer_id, OLD.order_id, OLD.order_item_id, OLD.order_paid_at, OLD.item_kind,
      OLD.paid_months, OLD.paid_days, OLD.bonus_months, OLD.start_rule, OLD.created_at)
     OR (OLD.starts_on IS NOT NULL AND (NEW.starts_on, NEW.ends_on, NEW.carried_days)
         IS DISTINCT FROM (OLD.starts_on, OLD.ends_on, OLD.carried_days))
     OR (OLD.closed_on IS NOT NULL
         AND (NEW.closed_on, NEW.replaced_by_id) IS DISTINCT FROM (OLD.closed_on, OLD.replaced_by_id)
         AND (NEW.closed_on >= OLD.closed_on AND NEW.replaced_by_id <> OLD.replaced_by_id) IS NOT TRUE) THEN
    RAISE EXCEPTION 'membership_terms_immutable';
  END IF;
  IF OLD.status IN ('expired', 'cancelled') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'membership_status_final';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
