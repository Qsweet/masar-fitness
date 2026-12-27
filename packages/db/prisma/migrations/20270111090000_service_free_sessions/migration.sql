-- القرار 187: جلسات مجانية ضمن باقة الجلسات. "sessions" و"sessions_total" يبقيان الإجمالي، والعمودان الجديدان
-- جزء منه للعرض وللقطة ما اشتُري. قيد الحجز "service_entitlements_sessions_within_total" على الإجمالي كما هو.
--
-- إضافة فقط: القيمة صفر لكل صف قائم (قيمة ثابتة، بلا إعادة كتابة الجدول)، ولا صف يتغير. الجداول: service_offers
-- ثم service_entitlements بترتيب إنشاء الطلب نفسه (ACCESS EXCLUSIVE لحظيًا، والفحص على جدولين صغيرين).
-- الصورة القديمة تعمل كما كانت على باقة بلا مجاني. باقة فيها مجاني لا يُنشأ لها طلب من صورة قديمة
-- (service_entitlement_snapshot_mismatch): تُخفى قبل أي رجوع.
-- إن انتهت مهلة القفل لا يتغير شيء: prisma migrate resolve --rolled-back 20270111090000_service_free_sessions ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- جلسة مدفوعة واحدة على الأقل، ولا مجاني في باقة الأيام (sessions فارغ)
ALTER TABLE "service_offers"
  ADD COLUMN "free_sessions" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "service_offers_free_sessions_range" CHECK (
    "free_sessions" >= 0
    AND ("free_sessions" = 0 OR ("sessions" IS NOT NULL AND "free_sessions" < "sessions")));

ALTER TABLE "service_entitlements"
  ADD COLUMN "sessions_free" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "service_entitlements_sessions_free_range" CHECK (
    "sessions_free" >= 0
    AND ("sessions_free" = 0 OR ("sessions_total" IS NOT NULL AND "sessions_free" < "sessions_total")));

-- كما في 20270105090300، ومعه المجانية في مطابقة اللقطة وفي ثباتها.
CREATE OR REPLACE FUNCTION protect_service_entitlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_entitlement_history_immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.sessions_booked <> 0 THEN
      RAISE EXCEPTION 'service_entitlement_must_start_pending';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM service_offers f
      JOIN order_items i ON i.id = NEW.order_item_id AND i.position = 0
        AND i.product_version_id = f.version_id
      JOIN orders o ON o.id = i.order_id AND o.club_id = NEW.club_id
      WHERE f.version_id = NEW.version_id AND f.category = NEW.category
        AND f.sessions IS NOT DISTINCT FROM NEW.sessions_total
        AND f.free_sessions = NEW.sessions_free
        AND f.days_per_week IS NOT DISTINCT FROM NEW.days_per_week
        AND f.validity_days = NEW.validity_days AND f.session_minutes = NEW.session_minutes
        AND f.private = NEW.private
    ) THEN RAISE EXCEPTION 'service_entitlement_snapshot_mismatch'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.customer_id, NEW.order_id, NEW.order_item_id, NEW.item_kind,
      NEW.version_id, NEW.category, NEW.sessions_total, NEW.sessions_free, NEW.days_per_week, NEW.validity_days,
      NEW.session_minutes, NEW.private, NEW.created_at) IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.customer_id, OLD.order_id, OLD.order_item_id, OLD.item_kind,
      OLD.version_id, OLD.category, OLD.sessions_total, OLD.sessions_free, OLD.days_per_week, OLD.validity_days,
      OLD.session_minutes, OLD.private, OLD.created_at) THEN
    RAISE EXCEPTION 'service_entitlement_snapshot_immutable';
  END IF;
  IF OLD.status = 'closed' THEN
    IF (NEW.status, NEW.order_paid_at, NEW.valid_until, NEW.closed_at, NEW.closed_reason)
       IS DISTINCT FROM
       (OLD.status, OLD.order_paid_at, OLD.valid_until, OLD.closed_at, OLD.closed_reason)
       OR NEW.sessions_booked > OLD.sessions_booked THEN
      RAISE EXCEPTION 'service_entitlement_closed_final';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'active' THEN
    IF NEW.status = 'pending' OR NEW.order_paid_at IS DISTINCT FROM OLD.order_paid_at
       OR NEW.valid_until IS NULL OR NEW.valid_until < OLD.valid_until
       OR (NEW.status = 'closed' AND NEW.valid_until <> OLD.valid_until) THEN
      RAISE EXCEPTION 'service_entitlement_activation_immutable';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.sessions_booked <> 0 THEN RAISE EXCEPTION 'service_entitlement_not_active'; END IF;
  IF NEW.status = 'active'
     AND NEW.valid_until IS DISTINCT FROM NEW.order_paid_at + NEW.validity_days * interval '24 hours' THEN
    RAISE EXCEPTION 'service_entitlement_validity_mismatch';
  END IF;
  IF NEW.status <> 'active' AND NEW.order_paid_at IS NOT NULL THEN
    RAISE EXCEPTION 'service_entitlement_activation_immutable';
  END IF;
  RETURN NEW;
END $$;

COMMIT;
