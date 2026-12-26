-- حساب يلا ستارت الواحد بمدد مدفوعة متتابعة (القرار 180، الدفعة 2). جدول حي واحد هنا: digital_enrollments
-- (SHARE ROW EXCLUSIVE لحظة، للمفاتيح الأجنبية على جدولين جديدين فارغين). لا قفل على orders.
--
-- إضافة فقط: لا صف قائم يتغير ولا يُحذف. من لا تجديد له ولا استرداد مسجَّل تبقى معادلته كما كانت حرفيًا.
-- الصورة القديمة تعمل: كل ما تكتبه يحقق المعادلة، وتقرأ نهاية الحساب الممدّدة من العمود نفسه.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270106090100_digital_renewals ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

-- صف لكل شراء من هذا الإصدار. بلا `linked_at`: شراء ينتظر الربط، و`account_order_id` فيه حساب من اشتراه بجلسته
-- الموثّقة. اشتراك بلا صف هنا سبق هذا الإصدار، فلا يُربط آليًا (تعويض التداخلات القديمة قرار المالك).
-- `extended_ms`: ما زادته هذه المدة على نهاية الحساب، ومنه الفراغ قبلها إن بدأت بعد انتهائه.
CREATE TABLE "digital_renewals" (
    "order_id" UUID NOT NULL,
    "account_order_id" UUID,
    "linked_at" TIMESTAMPTZ(3),
    "extended_ms" BIGINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_renewals_pkey" PRIMARY KEY ("order_id")
);

-- استرداد كلي مسجَّل لطلب واحد: كم أسقط من نهاية الحساب الذي كان فيه لحظتها.
CREATE TABLE "digital_period_refunds" (
    "order_id" UUID NOT NULL,
    "account_order_id" UUID NOT NULL,
    "removed_ms" BIGINT NOT NULL,
    "refunded_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_period_refunds_pkey" PRIMARY KEY ("order_id")
);

CREATE INDEX "digital_renewals_account_order_id_idx" ON "digital_renewals"("account_order_id");
CREATE INDEX "digital_period_refunds_account_order_id_idx" ON "digital_period_refunds"("account_order_id");

ALTER TABLE "digital_renewals" ADD CONSTRAINT "digital_renewals_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "digital_renewals" ADD CONSTRAINT "digital_renewals_account_order_id_fkey"
  FOREIGN KEY ("account_order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "digital_period_refunds" ADD CONSTRAINT "digital_period_refunds_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "digital_period_refunds" ADD CONSTRAINT "digital_period_refunds_account_order_id_fkey"
  FOREIGN KEY ("account_order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE digital_renewals ADD CONSTRAINT digital_renewal_link CHECK (
  (linked_at IS NULL AND extended_ms IS NULL) OR
  (linked_at IS NOT NULL AND account_order_id IS NOT NULL AND extended_ms IS NOT NULL AND extended_ms >= 0)
);
ALTER TABLE digital_renewals ADD CONSTRAINT digital_renewal_not_self CHECK (account_order_id <> order_id);
ALTER TABLE digital_period_refunds ADD CONSTRAINT digital_period_refund_amount CHECK (removed_ms >= 0);

-- الحساب مستوى واحد: التجديد لا يكون حسابًا لغيره، والحساب لا يكون تجديدًا. وقد يكون المضاف أقدم من الحساب: شراء
-- لم يُثبت بريده يُضاف إلى الحساب المثبت لا العكس. ما رُبط لا يُفك ولا يتغير.
CREATE FUNCTION protect_digital_renewal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.linked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Linked renewal is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.order_id, NEW.created_at) IS DISTINCT FROM (OLD.order_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Renewal order is immutable';
  END IF;
  IF NEW.account_order_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM digital_renewals r WHERE r.linked_at IS NOT NULL
      AND (r.order_id = NEW.account_order_id OR r.account_order_id = NEW.order_id)
  ) THEN RAISE EXCEPTION 'Renewal must point to a first enrollment'; END IF;
  IF NEW.linked_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM digital_enrollments e JOIN digital_enrollments a ON a.order_id = NEW.account_order_id
    WHERE e.order_id = NEW.order_id AND a.granted_at IS NOT NULL AND e.granted_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Renewal and account must be paid'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER digital_renewal_integrity
BEFORE INSERT OR UPDATE OR DELETE ON digital_renewals
FOR EACH ROW EXECUTE FUNCTION protect_digital_renewal();

CREATE FUNCTION protect_digital_period_refund() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Period refund history is immutable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM orders o WHERE o.id = NEW.order_id AND o.status = 'refunded'
      AND o.refunded_at = NEW.refunded_at
  ) OR (NEW.account_order_id <> NEW.order_id AND NOT EXISTS (
    SELECT 1 FROM digital_renewals r WHERE r.order_id = NEW.order_id
      AND r.account_order_id = NEW.account_order_id AND r.linked_at IS NOT NULL
  )) THEN RAISE EXCEPTION 'Period refund must match its refunded order'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER digital_period_refund_integrity
BEFORE INSERT OR UPDATE OR DELETE ON digital_period_refunds
FOR EACH ROW EXECUTE FUNCTION protect_digital_period_refund();

-- ما يُضاف إلى «الدفع + أيام العرض»: رصيد التجميد المغلق، وما زادته التجديدات، ناقص ما أسقطه الاسترداد.
CREATE FUNCTION digital_account_adjustment(account uuid) RETURNS interval LANGUAGE sql STABLE AS $$
  SELECT (
    COALESCE((SELECT f.credited_ms FROM digital_enrollment_freezes f
      WHERE f.order_id = account AND f.ended_at IS NOT NULL), 0)
    + COALESCE((SELECT sum(r.extended_ms) FROM digital_renewals r
      WHERE r.account_order_id = account AND r.linked_at IS NOT NULL), 0)
    - COALESCE((SELECT sum(p.removed_ms) FROM digital_period_refunds p
      WHERE p.account_order_id = account), 0)
  )::double precision * interval '1 millisecond'
$$;

-- الدالة نفسها (20261224120000) بضماناتها: granted_at لا يتغير، والنهاية = المعادلة. تتغير النهاية فقط بتجميد
-- مغلق أو تجديد مربوط أو استرداد مسجَّل.
CREATE OR REPLACE FUNCTION protect_digital_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Enrollment order history is immutable'; END IF;
  IF TG_OP = 'UPDATE' AND
    (NEW.order_id, NEW.version_id, NEW.email, NEW.terms_accepted_at) IS DISTINCT FROM
    (OLD.order_id, OLD.version_id, OLD.email, OLD.terms_accepted_at) THEN
    RAISE EXCEPTION 'Enrollment terms are immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.granted_at IS NOT NULL AND
    (NEW.granted_at IS DISTINCT FROM OLD.granted_at OR (NEW.expires_at IS DISTINCT FROM OLD.expires_at
      AND NOT EXISTS (SELECT 1 FROM digital_enrollment_freezes f
        WHERE f.order_id = NEW.order_id AND f.ended_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM digital_renewals r
        WHERE r.account_order_id = NEW.order_id AND r.linked_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM digital_period_refunds p
        WHERE p.account_order_id = NEW.order_id))) THEN
    RAISE EXCEPTION 'Granted dates are immutable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM orders o JOIN digital_offers offer ON offer.version_id = NEW.version_id
    JOIN order_items i ON i.order_id = o.id AND i.position = 0 AND i.product_version_id = offer.version_id
    WHERE o.id = NEW.order_id AND i.kind = 'digital_program'
      AND offer.approved_at <= NEW.terms_accepted_at AND o.created_at = NEW.terms_accepted_at
      AND (NEW.granted_at IS NULL OR (o.paid_at = NEW.granted_at
        AND NEW.expires_at = o.paid_at + offer.access_days * interval '24 hours'
          + digital_account_adjustment(NEW.order_id)))
  ) THEN RAISE EXCEPTION 'Enrollment must match verified order and offer'; END IF;
  RETURN NEW;
END $$;

-- الدالة نفسها: تجميد واحد للحساب كله، ولا تجميد مستقل لتجديد مربوط.
CREATE OR REPLACE FUNCTION protect_digital_enrollment_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Enrollment freeze history is immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.ended_at IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM digital_enrollments e WHERE e.order_id = NEW.order_id
        AND e.granted_at <= NEW.started_at AND e.expires_at > NEW.started_at
    ) THEN RAISE EXCEPTION 'Freeze must start open within granted access'; END IF;
    IF EXISTS (
      SELECT 1 FROM digital_renewals r LEFT JOIN digital_enrollment_freezes f ON f.order_id = r.order_id
      WHERE r.linked_at IS NOT NULL AND (r.order_id = NEW.order_id
        OR (r.account_order_id = NEW.order_id AND f.order_id IS NOT NULL))
    ) THEN RAISE EXCEPTION 'One freeze per account'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL OR
    (NEW.order_id, NEW.requested_days, NEW.started_at, NEW.created_at) IS DISTINCT FROM
    (OLD.order_id, OLD.requested_days, OLD.started_at, OLD.created_at) THEN
    RAISE EXCEPTION 'Enrollment freeze is immutable';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION digital_account_end_matches(account uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM digital_enrollments e JOIN digital_offers offer ON offer.version_id = e.version_id
    WHERE e.order_id = account AND e.expires_at = e.granted_at + offer.access_days * interval '24 hours'
      + digital_account_adjustment(account))
$$;

CREATE OR REPLACE FUNCTION require_digital_freeze_extension() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ended_at IS NOT NULL AND NOT digital_account_end_matches(NEW.order_id) THEN
    RAISE EXCEPTION 'Ended freeze must extend the enrollment';
  END IF;
  RETURN NULL;
END $$;

-- ربط أو استرداد لم يغيّر نهاية الحساب في المعاملة نفسها يُضيع أيامًا أو يزيدها: يُرفض عند الاعتماد.
CREATE FUNCTION require_digital_account_end() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.account_order_id IS NOT NULL AND NOT digital_account_end_matches(NEW.account_order_id) THEN
    IF EXISTS (SELECT 1 FROM digital_enrollments e
      WHERE e.order_id = NEW.account_order_id AND e.granted_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Account end must match its paid periods';
    END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER digital_renewal_account_end
AFTER INSERT OR UPDATE ON digital_renewals DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION require_digital_account_end();
CREATE CONSTRAINT TRIGGER digital_period_refund_account_end
AFTER INSERT ON digital_period_refunds DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION require_digital_account_end();

COMMIT;
