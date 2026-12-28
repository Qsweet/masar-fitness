-- القرار 208: مجموع ما أعاده المزوّد من الدفعة كما قُرئ منه، وحملة طلب الزائر. عمودان اختياريان: لا صف قائم يتغير،
-- والنسخة السابقة من الموقع تعمل بهما.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "payment_attempts" ADD COLUMN "refunded_minor" INTEGER;
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_refunded_positive"
  CHECK ("refunded_minor" IS NULL OR "refunded_minor" > 0);
CREATE INDEX "payment_attempts_refunded_idx" ON "payment_attempts" ("order_id") WHERE "refunded_minor" IS NOT NULL;

ALTER TABLE "lead_requests" ADD COLUMN "attribution" JSONB;
-- حملة استفسار التأهيل قد تدل على حالة صحية: لا تُحفظ (القرار 173)
ALTER TABLE "lead_requests" ADD CONSTRAINT "lead_requests_attribution_shape" CHECK (
  "attribution" IS NULL
  OR (jsonb_typeof("attribution") = 'object' AND octet_length("attribution"::text) <= 16384
      AND "interest" IS DISTINCT FROM 'rehab')
);

COMMIT;
