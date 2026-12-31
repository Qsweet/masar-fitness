-- القرار 220: إعدادات التقسيط المباشر للنادي. جدول جديد وحده: لا صف يُمس. بلا صف تسري قيم المالك في المجال.
-- الصورة القديمة تعمل كما هي.
CREATE TABLE "installment_settings" (
  "club_id" UUID NOT NULL,
  "first_payment_minor" INTEGER NOT NULL,
  "weekly_count_6" SMALLINT NOT NULL,
  "monthly_count_6" SMALLINT NOT NULL,
  "weekly_count_12" SMALLINT NOT NULL,
  "monthly_count_12" SMALLINT NOT NULL,
  "grace_days" SMALLINT NOT NULL,
  "freeze_days" SMALLINT NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "installment_settings_pkey" PRIMARY KEY ("club_id"),
  CONSTRAINT "installment_settings_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "installment_settings_first_payment" CHECK ("first_payment_minor" > 0),
  CONSTRAINT "installment_settings_counts" CHECK (
    "weekly_count_6" BETWEEN 0 AND 25 AND "monthly_count_6" BETWEEN 0 AND 5
    AND "weekly_count_12" BETWEEN 0 AND 51 AND "monthly_count_12" BETWEEN 0 AND 11),
  CONSTRAINT "installment_settings_days" CHECK (
    "grace_days" BETWEEN 0 AND 30 AND "freeze_days" BETWEEN 0 AND 90)
);
