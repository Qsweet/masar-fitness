-- تجميد اشتراك يلا ستارت (EA-006، القرار 138): جدول للتجميدات، ومحفّز الاشتراك يقبل النهاية الممدّدة.
--
-- الوحدة: المدة الفعلية بالمللي ثانية (دقة timestamptz(3))، لا أيام مقرّبة. القاعدة «ما انقضى فعلًا»
-- فالتقريب يزيد المشترك أو ينقصه، وعدد صحيح يجعل المقارنة في القاعدة تامة بلا تفاوت.
-- كل جمع زمني بوحدات الساعة فما دونها: يوم التقويم في PostgreSQL يتغير طوله مع المنطقة الزمنية للجلسة.
--
-- إضافة فقط: لا يُعاد كتابة صف قائم ولا يُحذف شيء. من لا تجميد له تبقى معادلته كما كانت حرفيًا.
-- المفتاح الأجنبي يقفل digital_enrollments لحظة (SHARE ROW EXCLUSIVE) على جدول جديد فارغ.
-- lock_timeout دقيقة: الترحيل يجري عند إقلاع الحاوية والموقع متوقف، فالانتظار لا يحجب أحدًا، والفشل
-- يترك سجلًا معلّقًا (P3009) يمنع إقلاع أي نسخة. إن انتهت المهلة فالاستعادة:
--   prisma migrate resolve --rolled-back 20261224120000_digital_enrollment_freezes ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

-- المفتاح الأساسي هو الاشتراك نفسه: صف واحد = تجميد واحد لكل اشتراك.
CREATE TABLE "digital_enrollment_freezes" (
    "order_id" UUID NOT NULL,
    "requested_days" SMALLINT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "credited_ms" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_enrollment_freezes_pkey" PRIMARY KEY ("order_id")
);

ALTER TABLE "digital_enrollment_freezes" ADD CONSTRAINT "digital_enrollment_freezes_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE digital_enrollment_freezes ADD CONSTRAINT digital_freeze_requested_days CHECK (requested_days IN (7, 14));
-- 86400000 مللي ثانية في 24 ساعة. الرصيد = المنقضي فعلًا، ولا يتجاوز المدة المطلوبة.
ALTER TABLE digital_enrollment_freezes ADD CONSTRAINT digital_freeze_credit CHECK (
  (ended_at IS NULL AND credited_ms IS NULL) OR
  (ended_at IS NOT NULL AND credited_ms IS NOT NULL AND credited_ms >= 0
    AND credited_ms <= requested_days * 86400000
    AND credited_ms = EXTRACT(EPOCH FROM (ended_at - started_at)) * 1000)
);

CREATE FUNCTION protect_digital_enrollment_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Enrollment freeze history is immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ended_at IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM digital_enrollments e WHERE e.order_id = NEW.order_id
        AND e.granted_at <= NEW.started_at AND e.expires_at > NEW.started_at
    ) THEN RAISE EXCEPTION 'Freeze must start open within granted access'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL OR
    (NEW.order_id, NEW.requested_days, NEW.started_at, NEW.created_at) IS DISTINCT FROM
    (OLD.order_id, OLD.requested_days, OLD.started_at, OLD.created_at) THEN
    RAISE EXCEPTION 'Enrollment freeze is immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER digital_enrollment_freeze_integrity
BEFORE INSERT OR UPDATE OR DELETE ON digital_enrollment_freezes
FOR EACH ROW EXECUTE FUNCTION protect_digital_enrollment_freeze();

-- إنهاء التجميد بلا تمديد الاشتراك في المعاملة نفسها يُضيع أيام المشترك: يُرفض عند الاعتماد.
CREATE FUNCTION require_digital_freeze_extension() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ended_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM digital_enrollments e JOIN digital_offers offer ON offer.version_id = e.version_id
    WHERE e.order_id = NEW.order_id AND e.expires_at = e.granted_at
      + offer.access_days * interval '24 hours' + NEW.credited_ms * interval '1 millisecond'
  ) THEN RAISE EXCEPTION 'Ended freeze must extend the enrollment'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER digital_enrollment_freeze_extension
AFTER UPDATE ON digital_enrollment_freezes DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION require_digital_freeze_extension();

-- الدالة نفسها (20261211090000) بكل ضماناتها، مع تغيير واحد: النهاية = المعادلة الأصلية + رصيد التجميد
-- المنتهي لهذا الاشتراك. granted_at لا يتغير، وexpires_at لا يتغير بلا تجميد منتهٍ.
CREATE OR REPLACE FUNCTION protect_digital_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  credited_ms INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Enrollment order history is immutable'; END IF;
  IF TG_OP = 'UPDATE' AND
    (NEW.order_id, NEW.version_id, NEW.email, NEW.terms_accepted_at) IS DISTINCT FROM
    (OLD.order_id, OLD.version_id, OLD.email, OLD.terms_accepted_at) THEN
    RAISE EXCEPTION 'Enrollment terms are immutable';
  END IF;
  SELECT f.credited_ms INTO credited_ms FROM digital_enrollment_freezes f
    WHERE f.order_id = NEW.order_id AND f.ended_at IS NOT NULL;
  IF TG_OP = 'UPDATE' AND OLD.granted_at IS NOT NULL AND
    (NEW.granted_at IS DISTINCT FROM OLD.granted_at OR
      (NEW.expires_at IS DISTINCT FROM OLD.expires_at AND credited_ms IS NULL)) THEN
    RAISE EXCEPTION 'Granted dates are immutable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM orders o JOIN digital_offers offer ON offer.version_id = NEW.version_id
    JOIN order_items i ON i.order_id = o.id AND i.position = 0 AND i.product_version_id = offer.version_id
    WHERE o.id = NEW.order_id AND i.kind = 'digital_program'
      AND offer.approved_at <= NEW.terms_accepted_at AND o.created_at = NEW.terms_accepted_at
      AND (NEW.granted_at IS NULL OR (o.paid_at = NEW.granted_at
        AND NEW.expires_at = o.paid_at + offer.access_days * interval '24 hours'
          + COALESCE(credited_ms, 0) * interval '1 millisecond'))
  ) THEN RAISE EXCEPTION 'Enrollment must match verified order and offer'; END IF;
  RETURN NEW;
END $$;

COMMIT;
