-- تجديد النادي يبدأ من يوم الدفع ومعه الأيام المتبقية من السابق (قرار المالك 2026-12-23، القرار 143).
--
-- carried_days: أيام مرحَّلة من الاشتراك السابق، تُضاف إلى نهاية المدة بعد الأشهر.
-- replaced_by_id: التجديد الذي حل محله. باسترداده يعود السابق ساريًا حتى نهايته الأصلية، اشتقاقًا عند القراءة
-- بلا كتابة؛ ثم الشراء التالي يغلقه من جديد، فيُقبل أن يتقدم يوم الإغلاق مع بديل آخر ولا يُقبل أن يُمحى أو يرجع.
-- closed_on: اليوم الذي أُغلق فيه السابق لأن تجديدًا حل محله (حدّ غير مشمول). ends_on الأصلي يبقى كما خُتم.
--
-- لا يُعدَّل صف قائم: عمود بافتراضي صفر وعمودان فارغان. قيد المدة يُستبدل بأوسع منه يطابقه حين يكون المرحَّل صفرًا،
-- فالصورة القديمة (لا تعرف الأعمدة) تكتب وتقرأ كما هي. دالة المحفّز هي نفسها وزيد عليها حماية الأعمدة الثلاثة.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261226090000_membership_carried_days ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "memberships"
  ADD COLUMN "carried_days" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "closed_on" DATE,
  ADD COLUMN "replaced_by_id" UUID;

ALTER TABLE "memberships" DROP CONSTRAINT "memberships_period_length";
ALTER TABLE "memberships"
  ADD CONSTRAINT "memberships_period_length" CHECK ("starts_on" IS NULL
    OR "ends_on" = ("starts_on" + make_interval(months => "paid_months" + "bonus_months"))::date + "carried_days"),
  ADD CONSTRAINT "memberships_carried_days_valid"
    CHECK ("carried_days" >= 0 AND ("carried_days" = 0 OR "starts_on" IS NOT NULL)),
  ADD CONSTRAINT "memberships_closed_state" CHECK ("closed_on" IS NULL
    OR ("status" = 'expired' AND "closed_on" >= "starts_on" AND "closed_on" <= "ends_on")),
  ADD CONSTRAINT "memberships_replacement_complete"
    CHECK (num_nonnulls("closed_on", "replaced_by_id") IN (0, 2) AND "replaced_by_id" IS DISTINCT FROM "id"),
  ADD CONSTRAINT "memberships_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id")
    REFERENCES "memberships"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE OR REPLACE FUNCTION "memberships_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  snap record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT i.duration_months, i.bonus_months, i.membership_start_rule, o.customer_id, o.club_id INTO snap
      FROM "order_items" i JOIN "orders" o ON o.id = i.order_id
     WHERE i.id = NEW.order_item_id AND i.order_id = NEW.order_id;
    IF NOT FOUND OR (NEW.paid_months, NEW.bonus_months, NEW.start_rule, NEW.customer_id, NEW.club_id)
       IS DISTINCT FROM (snap.duration_months, snap.bonus_months, snap.membership_start_rule,
                         snap.customer_id, snap.club_id) THEN
      RAISE EXCEPTION 'membership_snapshot_mismatch';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.customer_id, NEW.order_id, NEW.order_item_id, NEW.order_paid_at, NEW.item_kind,
      NEW.paid_months, NEW.bonus_months, NEW.start_rule, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.customer_id, OLD.order_id, OLD.order_item_id, OLD.order_paid_at, OLD.item_kind,
      OLD.paid_months, OLD.bonus_months, OLD.start_rule, OLD.created_at)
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
