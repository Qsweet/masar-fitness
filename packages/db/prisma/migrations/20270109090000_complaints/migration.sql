-- القرار 185: الشكاوى والاقتراحات. جدولان جديدان فارغان. الجدول الحي الوحيد هنا clubs (SHARE ROW EXCLUSIVE
-- لحظة المفتاح الأجنبي، بلا مسح لأن الجدول المُحيل فارغ). مفتاحا الموظفين في الترحيل التالي وحدهما: جدول حي
-- واحد لكل ترحيل.
--
-- إضافة فقط: لا عمود ولا قيد على جدول قائم، ولا صف قائم يتغير. الصورة القديمة لا تعرف الجدولين وتعمل كما كانت.
-- إن انتهت مهلة القفل لا يتغير شيء: prisma migrate resolve --rolled-back 20270109090000_complaints ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

CREATE TABLE "complaints" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "related_number" TEXT,
    "locale" CHAR(2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "assignee_id" UUID,
    "first_responded_at" TIMESTAMPTZ(3),
    "status_changed_at" TIMESTAMPTZ(3) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "complaints_reference_shape"
      CHECK ("reference" ~ '^CMP(-[0-9A-HJKMNP-TV-Z]{4}){3}$'),
    CONSTRAINT "complaints_category_known"
      CHECK ("category" IN ('suggestion', 'technical', 'equipment', 'staff', 'coaches', 'cleanliness',
        'billing', 'membership', 'pool', 'other')),
    CONSTRAINT "complaints_status_known"
      CHECK ("status" IN ('new', 'in_review', 'in_progress', 'resolved', 'closed')),
    CONSTRAINT "complaints_priority_known" CHECK ("priority" IN ('low', 'normal', 'high', 'urgent')),
    CONSTRAINT "complaints_locale_known" CHECK ("locale" IN ('ar', 'en')),
    CONSTRAINT "complaints_description_length" CHECK (char_length("description") BETWEEN 1 AND 2000),
    CONSTRAINT "complaints_name_length" CHECK (char_length("name") BETWEEN 1 AND 80),
    CONSTRAINT "complaints_mobile_shape" CHECK ("mobile" ~ '^\+9665[0-9]{8}$'),
    CONSTRAINT "complaints_email_length"
      CHECK ("email" IS NULL OR char_length("email") BETWEEN 3 AND 254),
    CONSTRAINT "complaints_related_number_length"
      CHECK ("related_number" IS NULL OR char_length("related_number") BETWEEN 1 AND 40),
    CONSTRAINT "complaints_first_response_after_creation"
      CHECK ("first_responded_at" IS NULL OR "first_responded_at" >= "created_at")
);
CREATE UNIQUE INDEX "complaints_reference_key" ON "complaints" ("reference");
-- قائمة اللوحة: الأحدث أولًا داخل النادي
CREATE INDEX "complaints_club_created_idx" ON "complaints" ("club_id", "created_at" DESC);
CREATE INDEX "complaints_club_status_idx" ON "complaints" ("club_id", "status", "created_at");
-- إرسال متكرر للنموذج نفسه
CREATE INDEX "complaints_club_mobile_idx" ON "complaints" ("club_id", "mobile", "created_at");

CREATE TABLE "complaint_notes" (
    "id" UUID NOT NULL,
    "complaint_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "complaint_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "complaint_notes_body_length" CHECK (char_length("body") BETWEEN 1 AND 2000)
);
CREATE INDEX "complaint_notes_complaint_idx" ON "complaint_notes" ("complaint_id", "created_at");

ALTER TABLE "complaint_notes" ADD CONSTRAINT "complaint_notes_complaint_id_fkey"
  FOREIGN KEY ("complaint_id") REFERENCES "complaints"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_club_id_fkey"
  FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
