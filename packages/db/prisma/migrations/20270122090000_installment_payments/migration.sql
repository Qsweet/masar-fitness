-- سداد الأقساط ورسائلها ودورة التجميد (القرار 220، الدفعة 3).
--
-- إضافة: عمود فارغ على payment_attempts، وخمسة أعمدة فارغة على جدولي التقسيط، وجدول رسائل جديد. المحاولة بلا
-- installment_sequence (كل محاولة سابقة، وكل محاولة تنشئها الصورة القديمة) بحكمها السابق حرفيًا.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270122090000_installment_payments ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "installments"
  ADD COLUMN "paid_at" TIMESTAMPTZ(3),
  ADD COLUMN "paid_provider" TEXT,
  ADD COLUMN "paid_provider_payment_id" TEXT,
  ADD CONSTRAINT "installments_paid_complete" CHECK (
    num_nonnulls("paid_at", "paid_provider", "paid_provider_payment_id") IN (0, 3)
    AND ("paid_at" IS NULL OR "due_on" IS NOT NULL));
-- الدفعة الواحدة تسدد قسطًا واحدًا
CREATE UNIQUE INDEX "installments_paid_provider_paid_provider_payment_id_key"
  ON "installments"("paid_provider", "paid_provider_payment_id");

ALTER TABLE "installment_plans"
  ADD COLUMN "suspended_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "installment_plans_suspended_at" CHECK ("status" <> 'suspended' OR "suspended_at" IS NOT NULL);
CREATE INDEX "installment_plans_status_idx" ON "installment_plans"("status");

ALTER TABLE "payment_attempts" ADD COLUMN "installment_sequence" SMALLINT;
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_installment_sequence_fkey"
  FOREIGN KEY ("order_id", "installment_sequence") REFERENCES "installments"("order_id", "sequence")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

-- تنبيه واحد لكل قسط ونوع، بحالات إيصال الطلب وقيوده (order_receipts)
CREATE TABLE "installment_messages" (
  "order_id" UUID NOT NULL,
  "sequence" SMALLINT NOT NULL,
  "kind" TEXT NOT NULL,
  "club_id" UUID NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
  "claim_token" UUID,
  "attempted_at" TIMESTAMPTZ(3),
  "sent_at" TIMESTAMPTZ(3),
  "last_status" INTEGER,
  "last_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "installment_messages_pkey" PRIMARY KEY ("order_id", "sequence", "kind"),
  CONSTRAINT "installment_messages_order_id_sequence_fkey" FOREIGN KEY ("order_id", "sequence")
    REFERENCES "installments"("order_id", "sequence") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_messages_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_messages_kind_known"
    CHECK ("kind" IN ('due', 'grace_ending', 'suspended', 'defaulted', 'paid')),
  CONSTRAINT "installment_messages_state_known"
    CHECK ("state" IN ('pending', 'sending', 'sent', 'review', 'skipped')),
  CONSTRAINT "installment_messages_attempts_positive" CHECK ("attempts" >= 0),
  CONSTRAINT "installment_messages_claim_state" CHECK (("state" = 'sending') = ("claim_token" IS NOT NULL)
    AND ("state" <> 'sending' OR "attempted_at" IS NOT NULL)),
  CONSTRAINT "installment_messages_sent_state" CHECK (("state" = 'sent') = ("sent_at" IS NOT NULL)),
  CONSTRAINT "installment_messages_review_reason" CHECK ("state" <> 'review' OR "last_reason" IS NOT NULL)
);
CREATE INDEX "installment_messages_state_next_attempt_at_idx" ON "installment_messages"("state", "next_attempt_at");
CREATE INDEX "installment_messages_club_id_idx" ON "installment_messages"("club_id");

-- نص الدالتين السابق، ويُضاف وقت التجميد إلى ما يتغير، والسداد يُكتب مرة ولا يُمحى.
CREATE OR REPLACE FUNCTION "installment_plans_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mutable CONSTANT text[] := ARRAY['status', 'activated_at', 'ended_at', 'suspended_at'];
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
CREATE OR REPLACE FUNCTION "installments_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mutable CONSTANT text[] := ARRAY['due_on', 'paid_at', 'paid_provider', 'paid_provider_payment_id'];
BEGIN
  IF (to_jsonb(NEW) - mutable) IS DISTINCT FROM (to_jsonb(OLD) - mutable) THEN
    RAISE EXCEPTION 'installment_terms_immutable';
  END IF;
  IF OLD.paid_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'installment_payment_immutable';
  END IF;
  RETURN NEW;
END;
$$;

-- الدالتان التاليتان بنصهما السابق: محاولة القسط فرع جديد، وسقف الاسترداد يشمل الأقساط المسددة.

-- T8
CREATE OR REPLACE FUNCTION "payment_attempts_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  head record;
  part record;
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
    IF NEW.installment_sequence IS NULL THEN
      IF head.status <> 'pending_payment' THEN
        RAISE EXCEPTION 'payment_attempt_order_not_pending';
      END IF;
      IF (NEW.club_id, NEW.amount_minor, NEW.currency) IS DISTINCT FROM (head.club_id, head.due_minor, head.currency) THEN
        RAISE EXCEPTION 'payment_attempt_snapshot_mismatch';
      END IF;
      IF NEW.deadline_at >= head.expires_at THEN
        RAISE EXCEPTION 'payment_attempt_deadline_after_expiry';
      END IF;
    ELSE
      SELECT p.status, i.amount_minor, i.paid_at INTO part
        FROM "installment_plans" p JOIN "installments" i ON i.order_id = p.order_id
       WHERE p.order_id = NEW.order_id AND i.sequence = NEW.installment_sequence;
      IF FOUND AND (part.status NOT IN ('active', 'suspended') OR part.paid_at IS NOT NULL) THEN
        RAISE EXCEPTION 'payment_attempt_installment_not_payable';
      END IF;
      IF FOUND AND (NEW.club_id, NEW.amount_minor, NEW.currency)
         IS DISTINCT FROM (head.club_id, part.amount_minor, head.currency) THEN
        RAISE EXCEPTION 'payment_attempt_snapshot_mismatch';
      END IF;
    END IF;
    IF EXISTS (SELECT 1 FROM "payment_attempts" a
                WHERE a.order_id = NEW.order_id AND "payment_attempt_is_live"(a.status, a.settled_at)) THEN
      RAISE EXCEPTION 'payment_attempt_live_exists';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.order_id, NEW.provider, NEW.provider_mode, NEW.amount_minor, NEW.currency,
      NEW.deadline_at, NEW.created_at, NEW.installment_sequence)
     IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.order_id, OLD.provider, OLD.provider_mode, OLD.amount_minor, OLD.currency,
      OLD.deadline_at, OLD.created_at, OLD.installment_sequence) THEN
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

-- T7
CREATE OR REPLACE FUNCTION "refunds_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  head record;
  committed bigint;
  collected bigint;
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
  SELECT head.paid_amount_minor + coalesce(sum(amount_minor), 0) INTO collected FROM "installments"
   WHERE order_id = NEW.order_id AND paid_at IS NOT NULL;
  SELECT coalesce(sum(amount_minor), 0) INTO committed FROM "refunds"
   WHERE order_id = NEW.order_id AND status NOT IN ('rejected', 'failed') AND id IS DISTINCT FROM NEW.id;
  IF NEW.status NOT IN ('rejected', 'failed') AND committed + NEW.amount_minor > collected THEN
    RAISE EXCEPTION 'refund_exceeds_order_total';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
