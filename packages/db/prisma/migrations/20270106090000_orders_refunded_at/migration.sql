-- وقت الاسترداد الكلي على الطلب (القرار 180، الدفعة 2). جدول حي واحد في هذه المعاملة: orders.
--
-- إضافة فقط: عمود يقبل الفراغ بلا قيمة افتراضية، فلا يُعاد كتابة صف. الصورة القديمة لا تعرفه وتعمل كما هي.
-- القفل ACCESS EXCLUSIVE لحظة. إن انتهت مهلته:
--   prisma migrate resolve --rolled-back 20270106090000_orders_refunded_at ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "orders" ADD COLUMN "refunded_at" TIMESTAMPTZ(3);

-- الدالة نفسها (20261125090100) بكل ضماناتها، مع عمود واحد يُكتب مرة واحدة مع الانتقال إلى `refunded`.
CREATE OR REPLACE FUNCTION "orders_guard_update"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mutable CONSTANT text[] := ARRAY['status', 'paid_at', 'paid_provider', 'paid_provider_payment_id',
    'paid_amount_minor', 'paid_currency', 'fulfilled_at', 'expired_at', 'cancelled_at', 'refunded_at'];
BEGIN
  IF (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'order_snapshot_immutable';
  END IF;
  IF OLD.paid_at IS NOT NULL AND
     (NEW.paid_at, NEW.paid_provider, NEW.paid_provider_payment_id, NEW.paid_amount_minor, NEW.paid_currency)
     IS DISTINCT FROM
     (OLD.paid_at, OLD.paid_provider, OLD.paid_provider_payment_id, OLD.paid_amount_minor, OLD.paid_currency) THEN
    RAISE EXCEPTION 'order_payment_immutable';
  END IF;
  IF OLD.status IN ('expired', 'cancelled', 'refunded') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'order_status_final';
  END IF;
  IF NEW.status = 'pending_payment' AND OLD.status <> 'pending_payment' THEN
    RAISE EXCEPTION 'order_status_no_return';
  END IF;
  -- بلا وقت لا يُعرف ما استُهلك، ولا يُسجَّل بعده: الحالة نهائية. لا كود سابق يكتب `refunded`، فلا يتأثر.
  IF NEW.status = 'refunded' AND OLD.status <> 'refunded' AND NEW.refunded_at IS NULL THEN
    RAISE EXCEPTION 'order_refund_time_required';
  END IF;
  IF NEW.refunded_at IS DISTINCT FROM OLD.refunded_at AND
     (OLD.refunded_at IS NOT NULL OR OLD.status = 'refunded' OR NEW.status <> 'refunded') THEN
    RAISE EXCEPTION 'order_refund_time_immutable';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
