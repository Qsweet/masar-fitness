-- طابور رسائل العميل (ENG-040، EA-106، EA-047، القرار 148): إيصال لكل طلب مدفوع، وحالة إعادة لطابور يلا ستارت.
--
-- إضافة فقط: جدول جديد فارغ، وأعمدة بقيم افتراضية على digital_delivery (لا يُعاد كتابة الجدول)، وتوسيع قيد
-- حالته بقيمة واحدة. لا تُنشأ إيصالات للطلبات المدفوعة سابقًا.
-- تغيير بيانات واحد: رسالة تفعيل معلّقة لاشتراك أقدم من 24 ساعة تصير skipped (آخر الملف). الصورة القديمة (79f2c9e)
-- لا تعرف الجدول ولا الأعمدة وتعمل كما هي: إدراجها يأخذ القيم الافتراضية.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261226110000_customer_message_queue ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

-- صف واحد لكل طلب: المفتاح الأساسي يمنع إيصالًا ثانيًا مهما تكررت التسوية.
CREATE TABLE "order_receipts" (
    "order_id" UUID NOT NULL,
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

    CONSTRAINT "order_receipts_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "order_receipts_state_known"
      CHECK ("state" IN ('pending', 'sending', 'sent', 'review', 'skipped')),
    CONSTRAINT "order_receipts_attempts_positive" CHECK ("attempts" >= 0),
    -- «يُرسل الآن» يعني حجزًا ووقت محاولة مكتوبين قبل الاتصال بالمزوّد
    CONSTRAINT "order_receipts_claim_state" CHECK (
      ("state" = 'sending') = ("claim_token" IS NOT NULL)
      AND ("state" <> 'sending' OR "attempted_at" IS NOT NULL)
    ),
    CONSTRAINT "order_receipts_sent_state" CHECK (("state" = 'sent') = ("sent_at" IS NOT NULL)),
    CONSTRAINT "order_receipts_review_reason" CHECK ("state" <> 'review' OR "last_reason" IS NOT NULL)
);

ALTER TABLE "order_receipts" ADD CONSTRAINT "order_receipts_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "order_receipts" ADD CONSTRAINT "order_receipts_club_id_fkey"
  FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "order_receipts_state_next_attempt_at_idx" ON "order_receipts"("state", "next_attempt_at");
CREATE INDEX "order_receipts_club_id_state_updated_at_idx" ON "order_receipts"("club_id", "state", "updated_at");

ALTER TABLE "digital_delivery"
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "claim_token" UUID,
  ADD COLUMN "attempted_at" TIMESTAMPTZ(3),
  ADD COLUMN "last_status" INTEGER,
  ADD COLUMN "last_reason" TEXT;

ALTER TABLE "digital_delivery" DROP CONSTRAINT "digital_delivery_state";
ALTER TABLE "digital_delivery" ADD CONSTRAINT "digital_delivery_state"
  CHECK ("state" IN ('pending', 'sending', 'received', 'review', 'skipped'));

-- هذه الرسائل لم تُرسل: لا وحدة مجدولة كانت تشغّل المرسِل قبل هذا الإصدار. هل دخل أصحابها بطريق آخر؟ لا يُعرف
-- من هنا؛ ومن لم يدخل يطلب رابطًا من صفحة الدخول. تركها معلّقة يملأ تنبيه اللوحة بمتراكم قديم ويخفي الفشل
-- الحقيقي، فتُعرض في صفحة الطلب «لم تُرسل: سبقت الطابور». updated_at يبقى كما هو: لا محاولة جرت.
UPDATE "digital_delivery" d SET "state" = 'skipped', "last_reason" = 'predates_queue'
FROM "digital_enrollments" e
WHERE d."target" = 'activation' AND d."state" = 'pending' AND e."order_id" = d."order_id"
  AND e."granted_at" < CURRENT_TIMESTAMP - INTERVAL '24 hours';

COMMIT;
