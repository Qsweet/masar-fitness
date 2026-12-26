-- القرار 182: رسالة بريد لكل حجز ألغاه النادي، تُدرج في معاملة الإلغاء وتُرسل بقواعد طابور الإيصالات نفسها.
-- جدول جديد فارغ. الجدول الحي الوحيد `clubs` (SHARE ROW EXCLUSIVE لحظةً للمفتاح الأجنبي)؛ `service_bookings`
-- لا صف فيه ما دام البيع مغلقًا. لا تُنشأ رسائل لإلغاءات سابقة. صورة أقدم لا تعرف الجدول وتلغي كما كانت بلا رسالة.
SET LOCAL lock_timeout = '10s';

-- المفتاح الأساسي هو الحجز، والملغى نهائي: لا رسالة ثانية مهما تكرر الإلغاء.
CREATE TABLE "service_cancellation_emails" (
    "booking_id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    -- نهاية الصلاحية الجديدة حين مدّها هذا الإلغاء؛ فارغ = لم تتغير
    "extended_until" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "claim_token" UUID,
    "attempted_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "last_status" INTEGER,
    "last_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_cancellation_emails_pkey" PRIMARY KEY ("booking_id"),
    CONSTRAINT "service_cancellation_emails_state_known"
      CHECK ("state" IN ('pending', 'sending', 'sent', 'review', 'skipped')),
    CONSTRAINT "service_cancellation_emails_attempts_positive" CHECK ("attempts" >= 0),
    CONSTRAINT "service_cancellation_emails_claim_state" CHECK (
      ("state" = 'sending') = ("claim_token" IS NOT NULL)
      AND ("state" <> 'sending' OR "attempted_at" IS NOT NULL)
    ),
    CONSTRAINT "service_cancellation_emails_sent_state"
      CHECK (("state" = 'sent') = ("sent_at" IS NOT NULL)),
    CONSTRAINT "service_cancellation_emails_reason"
      CHECK ("state" NOT IN ('review', 'skipped') OR "last_reason" IS NOT NULL)
);

ALTER TABLE "service_cancellation_emails" ADD CONSTRAINT "service_cancellation_emails_booking_id_fkey"
  FOREIGN KEY ("booking_id") REFERENCES "service_bookings"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "service_cancellation_emails" ADD CONSTRAINT "service_cancellation_emails_club_id_fkey"
  FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "service_cancellation_emails_state_next_attempt_at_idx"
  ON "service_cancellation_emails"("state", "next_attempt_at");
