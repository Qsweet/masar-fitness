-- حدود محاولات مشتركة تصمد لإعادة التشغيل، وتقوية دخول بوابة الشريك (EA-008، EA-009).
-- إضافة فقط: جدولان جديدان وعمودان يقبلان NULL بلا قيمة افتراضية (تعديل بيانات وصفية بلا مسح للجدول).
-- لا يُعدَّل صف قائم: بصمات PIN القديمة تبقى كما هي حتى أول دخول ناجح لكل شريك.
-- الصورة القديمة لا تعرف الجديد وتعمل، عدا شريك رُقّيت بصمته أو غُيّر رمزه: لا يدخل بها (يفشل مغلقًا).
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261226100000_shared_rate_limits_partner_sessions
-- ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

-- عدّاد لكل (نطاق، بصمة HMAC). لا جوال ولا بريد ولا عنوان بنص صريح.
CREATE TABLE "rate_limit_counters" (
  "scope" TEXT NOT NULL,
  "subject_hash" CHAR(64) NOT NULL,
  "hits" INTEGER NOT NULL,
  "window_ends_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "rate_limit_counters_pkey" PRIMARY KEY ("scope", "subject_hash"),
  CONSTRAINT "rate_limit_counters_hits_nonnegative" CHECK ("hits" >= 0),
  CONSTRAINT "rate_limit_counters_subject_hash_hex" CHECK ("subject_hash" ~ '^[0-9a-f]{64}$')
);
-- للحذف المحدود للنوافذ المنتهية
CREATE INDEX "rate_limit_counters_window_ends_idx" ON "rate_limit_counters" ("window_ends_at");

CREATE TABLE "partner_sessions" (
  "id" UUID NOT NULL,
  "partner_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "partner_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "partner_sessions_expiry_after_creation" CHECK ("expires_at" > "created_at"),
  CONSTRAINT "partner_sessions_partner_id_fkey" FOREIGN KEY ("partner_id")
    REFERENCES "partners" ("id") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX "partner_sessions_partner_expires_idx" ON "partner_sessions" ("partner_id", "expires_at");

ALTER TABLE "partners" ADD COLUMN "portal_pin_hash" TEXT;
ALTER TABLE "partners" ADD COLUMN "portal_pin_short" BOOLEAN;
ALTER TABLE "partners" ADD CONSTRAINT "partners_portal_pin_hash_shape"
  CHECK ("portal_pin_hash" IS NULL OR "portal_pin_hash" LIKE 'scrypt$%');

COMMIT;
