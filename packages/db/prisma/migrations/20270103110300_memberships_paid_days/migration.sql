-- الخطوة 4 من 6 (القرار 174): أيام الاشتراك المدفوعة. المدة = الأشهر ثم الأيام المدفوعة ثم الأيام المرحَّلة، فحين
-- تكون الأيام صفرًا يطابق القيد الجديد القيد السابق حرفيًّا. ACCESS EXCLUSIVE قصير على memberships وحده (عمود
-- بافتراضي ثابت بلا إعادة كتابة، وقيود NOT VALID)، وفحص الصفوف القائمة في 20270103110500.
-- إن انتهت مهلة القفل: لا يتغير شيء، والموقع القديم يخدم. الاستعادة: prisma migrate resolve --rolled-back
-- 20270103110300_memberships_paid_days ثم إعادة النشر (docs/DEPLOYMENT.md).
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "memberships" ADD COLUMN "paid_days" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_paid_months_positive";
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_period_length";
ALTER TABLE "memberships"
  ADD CONSTRAINT "memberships_term_unit" CHECK (
    ("paid_months" > 0 AND "paid_days" = 0)
    OR ("paid_months" = 0 AND "bonus_months" = 0 AND "paid_days" > 0)) NOT VALID,
  ADD CONSTRAINT "memberships_period_length" CHECK ("starts_on" IS NULL
    OR "ends_on" = ("starts_on" + make_interval(months => "paid_months" + "bonus_months"))::date
                   + "paid_days" + "carried_days") NOT VALID;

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
