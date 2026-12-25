-- طلبات الزوار (القرار 162): تذكرة التجربة المجانية واستفسار «تواصل معنا» يُحفظان قبل فتح واتساب.
-- إضافة فقط: نوع جديد وجدول جديد وفهارسه. لا يُمس جدول قائم ولا صف قائم، ولا قفل على `clubs` غير
-- قفل المفتاح الأجنبي القصير (SHARE ROW EXCLUSIVE) لحظة الإنشاء.
-- الصورة القديمة لا تعرف الجدول وتعمل كما هي؛ والتراجع عن الكود يُبقي الجدول وصفوفه بلا أثر.
-- عُدّل هذا الملف قبل أي تطبيق خارج قواعد الاختبار (قرار المالك 2026-12-25: تجربة واحدة لكل جوال، صلاحية
-- سبعة أيام، احتفاظ سنة): عمود `trial_expires_at` وقيده، وفريد جزئي للتجربة، وفهرس الحذف الدوري.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261231090000_lead_requests ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

CREATE TYPE "lead_kind" AS ENUM ('trial', 'contact');

CREATE TABLE "lead_requests" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "kind" "lead_kind" NOT NULL,
  "name" TEXT NOT NULL,
  "mobile" TEXT,
  "locale" CHAR(2) NOT NULL,
  "trial_goal" TEXT,
  "trial_slot" TEXT,
  "trial_code" TEXT,
  "trial_expires_at" TIMESTAMPTZ(3),
  "interest" TEXT,
  "message" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "lead_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lead_requests_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "lead_requests_locale_known" CHECK ("locale" IN ('ar', 'en')),
  CONSTRAINT "lead_requests_name_length" CHECK (char_length("name") BETWEEN 1 AND 80),
  CONSTRAINT "lead_requests_mobile_shape" CHECK ("mobile" IS NULL OR "mobile" ~ '^\+?[0-9]{5,19}$'),
  CONSTRAINT "lead_requests_message_length" CHECK ("message" IS NULL OR char_length("message") BETWEEN 1 AND 600),
  -- IS NOT NULL صريحة: مطابقة NULL نتيجتها NULL، وCHECK يقبل NULL.
  -- كل نوع يحمل حقوله وحدها: التجربة بجوال سعودي وهدف ووقت ورمز، والاستفسار باهتمام ورسالة اختيارية
  CONSTRAINT "lead_requests_kind_shape" CHECK (
    ("kind" = 'trial'
      AND "mobile" IS NOT NULL AND "mobile" ~ '^\+9665[0-9]{8}$'
      AND "trial_goal" IS NOT NULL AND "trial_slot" IS NOT NULL
      AND "trial_code" IS NOT NULL AND "trial_code" ~ '^MSR-DAY-[0-9]{4}$'
      AND "trial_expires_at" IS NOT NULL AND "trial_expires_at" > "created_at"
      AND "interest" IS NULL AND "message" IS NULL)
    OR
    ("kind" = 'contact'
      AND "interest" IS NOT NULL
      AND "trial_goal" IS NULL AND "trial_slot" IS NULL AND "trial_code" IS NULL
      AND "trial_expires_at" IS NULL)
  )
);
-- قائمة اللوحة: الأحدث أولًا داخل النادي
CREATE INDEX "lead_requests_club_created_idx" ON "lead_requests" ("club_id", "created_at" DESC);
-- بحث الاستقبال برمز التذكرة
CREATE INDEX "lead_requests_club_trial_code_idx" ON "lead_requests" ("club_id", "trial_code");
-- عدّ الطلبات المتكررة للجوال نفسه
CREATE INDEX "lead_requests_club_mobile_idx" ON "lead_requests" ("club_id", "mobile");
-- تجربة واحدة لكل جوال في النادي ما دام صفها محفوظًا (سنة): الحاجز الأخير أمام طلبين متزامنين.
-- فهرس جزئي لا يظهر في schema.prisma (Prisma لا يقرؤه)، كفريد `tracking_outbox` الجزئي.
CREATE UNIQUE INDEX "lead_requests_club_trial_mobile_key" ON "lead_requests" ("club_id", "mobile")
  WHERE "kind" = 'trial';
-- الحذف الدوري بعد سنة، عابرًا للأندية
CREATE INDEX "lead_requests_created_idx" ON "lead_requests" ("created_at");

COMMIT;
