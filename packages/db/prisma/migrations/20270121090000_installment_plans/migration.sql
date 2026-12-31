-- القرار 220، الدفعة 2: خطة تقسيط الطلب، والدفعة الأولى.
--
-- إضافي: عمودان بلا إعادة كتابة صف، وجدولان جديدان. كل طلب قائم `first_payment_minor` فيه فارغ، فيبقى حكمه كما كان
-- حرفيًا: المدفوع = الإجمالي. الصورة القديمة لا تعرف العمود، فلا تنشئ طلب تقسيط، وتعمل كما هي.
-- لا تُرجَع الصورة إلى ما قبل هذا الإصدار وعندنا طلب تقسيط معلّق: القديمة تطلب إجماليه فترفضه القاعدة، ولا يُحصَّل زائد.
-- القفل ACCESS EXCLUSIVE على orders لحظة (فحص القيد يقرأ الجدول). إن انتهت مهلته:
--   prisma migrate resolve --rolled-back 20270121090000_installment_plans ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- مغلق للعملاء حتى يفتحه المالك
ALTER TABLE "installment_settings" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT false;

-- ما يُدفع الآن من طلب مقسَّط. فارغ: الطلب يُدفع كاملًا. ثابت بعد الإنشاء (`orders_guard_update` تمنع تغيير كل عمود لا تعدّه).
ALTER TABLE "orders" ADD COLUMN "first_payment_minor" INTEGER;
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_first_payment_part" CHECK ("first_payment_minor" > 0 AND "first_payment_minor" < "total_minor"),
  DROP CONSTRAINT "orders_payment_matches",
  ADD CONSTRAINT "orders_payment_matches" CHECK (
    "paid_amount_minor" = COALESCE("first_payment_minor", "total_minor") AND "paid_currency" = "currency");

CREATE TYPE "installment_plan_status" AS ENUM ('pending', 'active', 'suspended', 'completed', 'defaulted', 'cancelled');

CREATE TABLE "installment_plans" (
  "order_id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "frequency" TEXT NOT NULL,
  "grace_days" SMALLINT NOT NULL,
  "freeze_days" SMALLINT NOT NULL,
  "terms_version" TEXT NOT NULL,
  "signer_name" TEXT NOT NULL,
  "agreed_at" TIMESTAMPTZ(3) NOT NULL,
  "status" "installment_plan_status" NOT NULL DEFAULT 'pending',
  "activated_at" TIMESTAMPTZ(3),
  "ended_at" TIMESTAMPTZ(3),
  CONSTRAINT "installment_plans_pkey" PRIMARY KEY ("order_id"),
  CONSTRAINT "installment_plans_order_customer_fkey" FOREIGN KEY ("order_id", "customer_id")
    REFERENCES "orders"("id", "customer_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_plans_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_plans_terms_version_fkey" FOREIGN KEY ("terms_version")
    REFERENCES "contract_texts"("version") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_plans_frequency_known" CHECK ("frequency" IN ('weekly', 'monthly')),
  CONSTRAINT "installment_plans_days" CHECK ("grace_days" BETWEEN 0 AND 30 AND "freeze_days" BETWEEN 0 AND 90),
  CONSTRAINT "installment_plans_signer_name_shape" CHECK (
    char_length("signer_name") BETWEEN 2 AND 120 AND "signer_name" = btrim("signer_name")),
  CONSTRAINT "installment_plans_activation" CHECK (
    CASE "status" WHEN 'pending' THEN "activated_at" IS NULL WHEN 'cancelled' THEN true
      ELSE "activated_at" IS NOT NULL END),
  CONSTRAINT "installment_plans_end" CHECK (
    ("status" IN ('completed', 'defaulted', 'cancelled')) = ("ended_at" IS NOT NULL))
);
-- يلزم مخطط Prisma للعلاقة المركّبة بالطلب
CREATE UNIQUE INDEX "installment_plans_order_id_customer_id_key" ON "installment_plans"("order_id", "customer_id");
CREATE INDEX "installment_plans_club_id_status_idx" ON "installment_plans"("club_id", "status");
CREATE INDEX "installment_plans_customer_id_idx" ON "installment_plans"("customer_id");
CREATE INDEX "installment_plans_terms_version_idx" ON "installment_plans"("terms_version");

-- الأقساط بعد الدفعة الأولى. `due_on` يوم النادي، ويُكتب عند تأكيد الدفعة الأولى: منه تُعد الأيام.
CREATE TABLE "installments" (
  "order_id" UUID NOT NULL,
  "sequence" SMALLINT NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "due_after_days" SMALLINT NOT NULL,
  "due_on" DATE,
  CONSTRAINT "installments_pkey" PRIMARY KEY ("order_id", "sequence"),
  CONSTRAINT "installments_order_id_fkey" FOREIGN KEY ("order_id")
    REFERENCES "installment_plans"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installments_sequence_positive" CHECK ("sequence" > 0),
  CONSTRAINT "installments_amount_positive" CHECK ("amount_minor" > 0),
  CONSTRAINT "installments_due_after_positive" CHECK ("due_after_days" > 0)
);
CREATE INDEX "installments_due_on_idx" ON "installments"("due_on");

-- ما وافق عليه العميل ثابت: يتغير حال الخطة وموعد القسط وحدهما، والمنتهية لا تعود.
CREATE FUNCTION "installment_plans_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mutable CONSTANT text[] := ARRAY['status', 'activated_at', 'ended_at'];
BEGIN
  IF (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'installment_plan_terms_immutable';
  END IF;
  IF OLD.status IN ('completed', 'defaulted', 'cancelled') AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'installment_plan_final';
  END IF;
  IF (NEW.status = 'pending' AND OLD.status <> 'pending')
     OR (OLD.activated_at IS NOT NULL AND NEW.activated_at IS DISTINCT FROM OLD.activated_at) THEN
    RAISE EXCEPTION 'installment_plan_no_return';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "installment_plans_guard" BEFORE UPDATE ON "installment_plans"
  FOR EACH ROW EXECUTE FUNCTION "installment_plans_guard"();
CREATE TRIGGER "installment_plans_forbid_delete" BEFORE DELETE ON "installment_plans"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('installment_plan_delete_forbidden');

CREATE FUNCTION "installments_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'due_on') IS DISTINCT FROM (to_jsonb(OLD) - 'due_on') THEN
    RAISE EXCEPTION 'installment_terms_immutable';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "installments_guard" BEFORE UPDATE ON "installments"
  FOR EACH ROW EXECUTE FUNCTION "installments_guard"();
CREATE TRIGGER "installments_forbid_delete" BEFORE DELETE ON "installments"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('installment_delete_forbidden');

-- الطلب انتهى أو أُلغي قبل دفعته الأولى: تُغلق خطته معه من أي طريق كُتبت حالته.
CREATE FUNCTION "installment_plan_follow_order"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "installment_plans" SET "status" = 'cancelled', "ended_at" = COALESCE(NEW.cancelled_at, NEW.expired_at, now())
   WHERE "order_id" = NEW.id AND "status" = 'pending';
  RETURN NULL;
END;
$$;
CREATE TRIGGER "orders_close_installment_plan" AFTER UPDATE OF "status" ON "orders"
  FOR EACH ROW WHEN (NEW.first_payment_minor IS NOT NULL AND NEW.status IN ('expired', 'cancelled'))
  EXECUTE FUNCTION "installment_plan_follow_order"();

-- مقدار الدفعة الأولى قرار إعدادات المالك (`agreedOffer`)، ولا تفحصه القاعدة.
-- عند COMMIT: طلب مقسَّط ⇔ خطة، ومجموع أقساطها = إجماليه − دفعته الأولى، وناديها ناديه.
CREATE FUNCTION "installment_plan_balanced"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  balanced boolean;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN target := NEW.id; ELSE target := NEW.order_id; END IF;
  SELECT p.club_id = o.club_id AND o.first_payment_minor IS NOT NULL AND
         o.total_minor - o.first_payment_minor =
           (SELECT coalesce(sum(i.amount_minor), 0) FROM "installments" i WHERE i.order_id = o.id)
    INTO balanced
    FROM "orders" o JOIN "installment_plans" p ON p.order_id = o.id WHERE o.id = target;
  IF balanced IS NOT TRUE THEN
    RAISE EXCEPTION 'installment_plan_unbalanced';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER "orders_installment_plan" AFTER INSERT ON "orders"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.first_payment_minor IS NOT NULL)
  EXECUTE FUNCTION "installment_plan_balanced"();
CREATE CONSTRAINT TRIGGER "installment_plans_balanced" AFTER INSERT ON "installment_plans"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "installment_plan_balanced"();
CREATE CONSTRAINT TRIGGER "installments_balanced" AFTER INSERT ON "installments"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "installment_plan_balanced"();

-- الدوال الثلاث التالية بنصها السابق، والفرق الوحيد: المبلغ المطلوب الآن بدل الإجمالي، وسقف الاسترداد ما حُصّل فعلًا.
-- الطلب غير المقسَّط: القيمتان متساويتان.

-- T8
CREATE OR REPLACE FUNCTION "payment_attempts_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  head record;
  progress CONSTANT "payment_attempt_status"[] := ARRAY['created', 'pending', 'authorized', 'captured'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT club_id, status, COALESCE(first_payment_minor, total_minor) AS due_minor, currency, expires_at INTO head
      FROM "orders" WHERE id = NEW.order_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN NEW; -- المفتاح الأجنبي يرفضه
    END IF;
    IF NEW.status <> 'created' OR NEW.settled_at IS NOT NULL OR NEW.provider_session_id IS NOT NULL
       OR NEW.provider_payment_id IS NOT NULL THEN
      RAISE EXCEPTION 'payment_attempt_initial_state';
    END IF;
    IF head.status <> 'pending_payment' THEN
      RAISE EXCEPTION 'payment_attempt_order_not_pending';
    END IF;
    IF (NEW.club_id, NEW.amount_minor, NEW.currency) IS DISTINCT FROM (head.club_id, head.due_minor, head.currency) THEN
      RAISE EXCEPTION 'payment_attempt_snapshot_mismatch';
    END IF;
    IF NEW.deadline_at >= head.expires_at THEN
      RAISE EXCEPTION 'payment_attempt_deadline_after_expiry';
    END IF;
    IF EXISTS (SELECT 1 FROM "payment_attempts" a
                WHERE a.order_id = NEW.order_id AND "payment_attempt_is_live"(a.status, a.settled_at)) THEN
      RAISE EXCEPTION 'payment_attempt_live_exists';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.order_id, NEW.provider, NEW.provider_mode, NEW.amount_minor, NEW.currency,
      NEW.deadline_at, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.order_id, OLD.provider, OLD.provider_mode, OLD.amount_minor, OLD.currency,
      OLD.deadline_at, OLD.created_at) THEN
    RAISE EXCEPTION 'payment_attempt_terms_immutable';
  END IF;
  IF (OLD.provider_session_id IS NOT NULL AND NEW.provider_session_id IS DISTINCT FROM OLD.provider_session_id)
     OR (OLD.provider_payment_id IS NOT NULL AND NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id) THEN
    RAISE EXCEPTION 'payment_attempt_reference_immutable';
  END IF;
  IF OLD.settled_at IS NOT NULL
     AND (NEW.settled_at, NEW.settlement_result) IS DISTINCT FROM (OLD.settled_at, OLD.settlement_result) THEN
    RAISE EXCEPTION 'payment_attempt_settlement_immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('failed', 'voided', 'expired', 'refunded') THEN
      RAISE EXCEPTION 'payment_attempt_status_final';
    END IF;
    -- التقدم بترتيب الجدول، والمال المحجوز أو المحصَّل لا يصير failed ولا expired
    IF (NEW.status = ANY(progress) AND array_position(progress, NEW.status) <= array_position(progress, OLD.status))
       OR (NEW.status IN ('failed', 'expired') AND OLD.status NOT IN ('created', 'pending'))
       OR (NEW.status = 'expired' AND OLD.status <> 'pending')
       OR (NEW.status = 'voided' AND OLD.status NOT IN ('authorized', 'captured'))
       OR (NEW.status = 'refunded' AND OLD.status <> 'captured') THEN
      RAISE EXCEPTION 'payment_attempt_status_backward';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- T12
CREATE OR REPLACE FUNCTION "manual_payments_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  head record;
BEGIN
  SELECT club_id, status, COALESCE(first_payment_minor, total_minor) AS due_minor, currency INTO head
    FROM "orders" WHERE id = NEW.order_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW; -- المفتاح الأجنبي يرفضه
  END IF;
  IF head.status <> 'pending_payment' THEN
    RAISE EXCEPTION 'manual_payment_order_not_pending';
  END IF;
  IF (NEW.club_id, NEW.amount_minor, NEW.currency) IS DISTINCT FROM (head.club_id, head.due_minor, head.currency) THEN
    RAISE EXCEPTION 'manual_payment_snapshot_mismatch';
  END IF;
  IF EXISTS (SELECT 1 FROM "payment_attempts" a
              WHERE a.order_id = NEW.order_id AND "payment_attempt_is_live"(a.status, a.settled_at)) THEN
    RAISE EXCEPTION 'manual_payment_blocked_by_live_attempt';
  END IF;
  RETURN NEW;
END;
$$;

-- T7
CREATE OR REPLACE FUNCTION "refunds_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  head record;
  committed bigint;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.order_id, NEW.amount_minor) IS DISTINCT FROM (OLD.order_id, OLD.amount_minor) THEN
      RAISE EXCEPTION 'refund_terms_immutable';
    END IF;
    IF OLD.status IN ('rejected', 'completed', 'failed') AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'refund_status_final';
    END IF;
  END IF;
  SELECT paid_at, paid_amount_minor INTO head FROM "orders" WHERE id = NEW.order_id FOR UPDATE;
  IF head.paid_at IS NULL THEN
    RAISE EXCEPTION 'refund_requires_paid_order';
  END IF;
  SELECT coalesce(sum(amount_minor), 0) INTO committed FROM "refunds"
   WHERE order_id = NEW.order_id AND status NOT IN ('rejected', 'failed') AND id IS DISTINCT FROM NEW.id;
  IF NEW.status NOT IN ('rejected', 'failed') AND committed + NEW.amount_minor > head.paid_amount_minor THEN
    RAISE EXCEPTION 'refund_exceeds_order_total';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
