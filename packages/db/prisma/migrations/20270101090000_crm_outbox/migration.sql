-- طابور أحداث الربط مع نظام علاقات العملاء (القرار 168): صف لكل حدث يُرسل، بمعرّف الكيان وحده.
-- لا اسم ولا جوال هنا: الحمولة تُقرأ من جداولها لحظة الإرسال، فلا يبقى أثر لطلب زائر حُذف بعد سنة.
-- إضافة فقط: جدول جديد فارغ. لا يُمس جدول قائم، والصورة القديمة لا تعرفه وتعمل كما هي.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270101090000_crm_outbox ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

CREATE TABLE "crm_outbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "club_id" UUID NOT NULL,
  "event" TEXT NOT NULL,
  -- lead_requests.id أو orders.id: بلا مفتاح أجنبي عمدًا، فحذف طلب الزائر لا يتوقف على الطابور
  "entity_id" UUID NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
  "sent_at" TIMESTAMPTZ(3),
  "last_status" INTEGER,
  "last_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "crm_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "crm_outbox_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "crm_outbox_event_known" CHECK ("event" IN ('lead.created', 'order.paid', 'order.reversed')),
  CONSTRAINT "crm_outbox_state_known" CHECK ("state" IN ('pending', 'sent', 'review', 'skipped')),
  CONSTRAINT "crm_outbox_attempts_positive" CHECK ("attempts" >= 0),
  CONSTRAINT "crm_outbox_sent_state" CHECK (("state" = 'sent') = ("sent_at" IS NOT NULL)),
  CONSTRAINT "crm_outbox_review_reason" CHECK ("state" <> 'review' OR "last_reason" IS NOT NULL)
);
-- الحدث الواحد للكيان الواحد يُدرج مرة، مهما تكررت الدورة
CREATE UNIQUE INDEX "crm_outbox_event_entity_id_key" ON "crm_outbox" ("event", "entity_id");
CREATE INDEX "crm_outbox_state_next_attempt_at_idx" ON "crm_outbox" ("state", "next_attempt_at");

COMMIT;
