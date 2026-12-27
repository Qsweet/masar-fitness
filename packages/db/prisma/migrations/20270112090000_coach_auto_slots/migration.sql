-- القرار 189: مواعيد المدرب تلقائيًا من ساعات عمله. إضافي وحده: ثلاثة أعمدة بقيم افتراضية ثابتة (بلا إعادة كتابة
-- للجدول)، وجدول جديد. الجدول الحي الوحيد هنا service_coaches؛ أعمدة service_slots في الترحيل التالي كي لا
-- يمسك ترحيل واحد جدولين حيين. مطفأ لكل مدرب قائم، فلا يتغير شيء حتى يفتحه المالك.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_coaches"
  ADD COLUMN "auto_slots" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "auto_slot_minutes" SMALLINT NOT NULL DEFAULT 60,
  ADD COLUMN "auto_slot_capacity" SMALLINT NOT NULL DEFAULT 1,
  ADD CONSTRAINT "service_coaches_auto_slot_minutes_range" CHECK ("auto_slot_minutes" BETWEEN 5 AND 480),
  ADD CONSTRAINT "service_coaches_auto_slot_capacity_range" CHECK ("auto_slot_capacity" BETWEEN 1 AND 35);

-- أوقات لا يُعاد فيها موعد تلقائي لهذا المدرب وإن كان في ساعاته: نُقل موعدها إلى مدرب آخر، أو أُلغي بيد موظف ثم
-- حُذف صفه لأن خدمة المدرب تغيّرت. الموعد الملغى الباقي في service_slots يمنع الإعادة بنفسه.
CREATE TABLE "service_slot_skips" (
  "coach_id" UUID NOT NULL,
  "starts_at" TIMESTAMPTZ(3) NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_slot_skips_pkey" PRIMARY KEY ("coach_id", "starts_at"),
  CONSTRAINT "service_slot_skips_window" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "service_slot_skips_coach_id_fkey" FOREIGN KEY ("coach_id")
    REFERENCES "service_coaches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
