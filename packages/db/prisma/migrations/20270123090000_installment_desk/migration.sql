-- قسط استلمه موظف (القرار 220، الدفعة 4): جدول جديد وحده، ولا يُعدَّل جدول قائم. الصورة القديمة لا تعرفه وتعمل كما هي.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270123090000_installment_desk ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "installment_manual_payments" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "sequence" SMALLINT NOT NULL,
  "method" TEXT NOT NULL,
  "external_reference" TEXT NOT NULL,
  "reference_key" TEXT NOT NULL,
  "received_on" DATE NOT NULL,
  "recorded_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "installment_manual_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "installment_manual_payments_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_manual_payments_order_id_sequence_fkey" FOREIGN KEY ("order_id", "sequence")
    REFERENCES "installments"("order_id", "sequence") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_manual_payments_recorded_by_fkey" FOREIGN KEY ("recorded_by")
    REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_manual_payments_method_known" CHECK ("method" IN ('bank_transfer', 'paid_at_club')),
  CONSTRAINT "installment_manual_payments_reference_shape" CHECK (
    char_length("external_reference") BETWEEN 3 AND 64 AND char_length("reference_key") >= 3)
);
CREATE UNIQUE INDEX "installment_manual_payments_order_id_sequence_key"
  ON "installment_manual_payments"("order_id", "sequence");
-- حوالة واحدة لا تسدد قسطين
CREATE UNIQUE INDEX "installment_manual_payments_club_id_reference_key_key"
  ON "installment_manual_payments"("club_id", "reference_key");
CREATE INDEX "installment_manual_payments_recorded_by_idx" ON "installment_manual_payments"("recorded_by");

CREATE TRIGGER "installment_manual_payments_forbid_update" BEFORE UPDATE ON "installment_manual_payments"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('installment_manual_payment_immutable');
CREATE TRIGGER "installment_manual_payments_forbid_delete" BEFORE DELETE ON "installment_manual_payments"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('installment_manual_payment_delete_forbidden');

COMMIT;
