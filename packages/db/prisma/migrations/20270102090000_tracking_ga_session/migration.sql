-- رقم جلسة GA4 مع الطلب (القرار 172): Measurement Protocol يشترط `session_id` الجلسة الفعلية ليرث الشراء
-- مصدرها وحملتها. يُحفظ من كوكي الوسم `_ga_<معرّف القياس>` بموافقة التحليلات كـ`ga_client_id`، ويُفرَّغ
-- معه بعد 90 يومًا (القرار 90-6).
--
-- إضافة فقط: عمود يقبل الفراغ بلا قيمة افتراضية ولا تعبئة للقديم، فلا يُعاد كتابة صف. الطلبات القائمة
-- تبقى بلا رقم جلسة ويُرسل شراؤها كما كان. الصورة القديمة لا تعرف العمود وتعمل كما هي: إدراجها يتركه
-- فارغًا، وتفريغها لا يذكره فيصفّره الـtrigger نفسه؛ فالرجوع إليها لا يوقف التفريغ بعد 90 يومًا.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270102090000_tracking_ga_session ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "order_tracking" ADD COLUMN "ga_session_id" TEXT;

-- وقت بدء الجلسة بالثواني كما كتبه الوسم: عشرة أرقام بالضبط، وما سواها لا يدخل القاعدة
ALTER TABLE "order_tracking" ADD CONSTRAINT "order_tracking_ga_session_id_shape"
  CHECK ("ga_session_id" IS NULL OR "ga_session_id" ~ '^[0-9]{10}$');

-- التفريغ يصفّر رقم الجلسة ولو لم تذكره الصورة القديمة؛ بقية الدالة كما في 20261206090000_tracking_oppref
CREATE OR REPLACE FUNCTION "order_tracking_guard_update"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  identifiers CONSTANT text[] := ARRAY['ga_client_id', 'ga_session_id', 'fbp', 'fbc', 'scid', 'ttp',
    'obref', 'oppref', 'client_ip', 'user_agent', 'page_url'];
  scrubbed CONSTANT text[] := identifiers || ARRAY['first_touch', 'last_touch', 'purged_at'];
BEGIN
  IF OLD."purged_at" IS NULL AND NEW."purged_at" IS NOT NULL THEN
    NEW."ga_session_id" := NULL;
  END IF;
  IF OLD."purged_at" IS NULL AND NEW."purged_at" IS NOT NULL
    AND (to_jsonb(NEW) - scrubbed) = (to_jsonb(OLD) - scrubbed)
    AND NOT EXISTS (SELECT 1 FROM unnest(identifiers) AS k WHERE to_jsonb(NEW) ->> k IS NOT NULL)
    AND NEW."first_touch" IS NOT DISTINCT FROM "tracking_scrub_touch"(OLD."first_touch")
    AND NEW."last_touch" IS NOT DISTINCT FROM "tracking_scrub_touch"(OLD."last_touch") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'order_tracking_immutable';
END;
$$;

COMMIT;
