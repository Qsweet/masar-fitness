-- القرار 195: طلب التجربة يحمل رسالة اختيارية (سطر «اختبر لياقتك») كالاستفسار. توسيع قيد فقط: كل صف قائم
-- يستوفي القيد الجديد، ولا عمود يُضاف ولا بيانات تُمس.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "lead_requests" DROP CONSTRAINT "lead_requests_kind_shape";
ALTER TABLE "lead_requests" ADD CONSTRAINT "lead_requests_kind_shape" CHECK (
  ("kind" = 'trial'
    AND "mobile" IS NOT NULL AND "mobile" ~ '^\+9665[0-9]{8}$'
    AND "trial_goal" IS NOT NULL AND "trial_slot" IS NOT NULL
    AND "trial_code" IS NOT NULL AND "trial_code" ~ '^MSR-DAY-[0-9]{4}$'
    AND "trial_expires_at" IS NOT NULL AND "trial_expires_at" > "created_at"
    AND "interest" IS NULL)
  OR
  ("kind" = 'contact'
    AND "interest" IS NOT NULL
    AND "trial_goal" IS NULL AND "trial_slot" IS NULL AND "trial_code" IS NULL
    AND "trial_expires_at" IS NULL)
);

COMMIT;
