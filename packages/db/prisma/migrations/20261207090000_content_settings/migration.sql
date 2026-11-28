-- الإعدادات المنظَّمة في مسودة المحتوى (ADMIN_A3_CONTENT §5، WP6–WP10، القرار 95). لا جدول جديد:
-- الإعداد صف واحد في content_draft_entries بمفتاح setting:<معرّف> ولغة '*' وقيمة كائن JSON، ويدخل
-- لقطة الإصدار تحت settings. هذا الترحيل يوسّع قيود CHECK الثلاثة وحدها؛ صفوف النصوص كما كانت.

-- فحص مسبق: قيد القيمة الجديد يرفض صراحةً تجاوزًا نصيًّا ينقصه `value` أو `baseHash` (كان القيد القديم
-- يقبله لأن شرطه يصير NULL). إن وُجد صف كهذا يتوقف الترحيل برسالة واضحة بدل فشل غامض عند التحقق.
DO $$
DECLARE bad integer;
BEGIN
  SELECT count(*) INTO bad FROM "content_draft_entries"
  WHERE "value" IS NOT NULL AND NOT COALESCE(
    jsonb_typeof("value") = 'object'
    AND jsonb_typeof("value"->'value') = 'string'
    AND char_length("value"->>'value') BETWEEN 1 AND 700
    AND ("value"->>'baseHash') ~ '^[0-9a-f]{64}$', false);
  IF bad > 0 THEN
    RAISE EXCEPTION 'content_settings: % draft row(s) have a malformed text override; fix or delete them first', bad;
  END IF;
END $$;

ALTER TABLE "content_draft_entries"
  DROP CONSTRAINT "content_draft_entries_key_shape",
  DROP CONSTRAINT "content_draft_entries_locale_known",
  DROP CONSTRAINT "content_draft_entries_value_shape";

ALTER TABLE "content_draft_entries"
  -- مسار ورقة نصية بعد text:، أو معرّف إعداد (حروف ونقاط) بعد setting:
  ADD CONSTRAINT "content_draft_entries_key_shape"
    CHECK ((
        "entry_key" ~ '^text:[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)*$'
        OR "entry_key" ~ '^setting:[a-z][A-Za-z]*(\.[A-Za-z]+)*$'
      ) AND char_length("entry_key") <= 125) NOT VALID,
  -- النص بلغته؛ الإعداد صف واحد بلغتيه معًا
  ADD CONSTRAINT "content_draft_entries_locale_known"
    CHECK (
      ("entry_key" LIKE 'text:%' AND "locale" IN ('ar', 'en'))
      OR ("entry_key" LIKE 'setting:%' AND "locale" = '*')) NOT VALID,
  -- تجاوز نصي كما كان؛ أو كائن إعداد حتى 256 كيلوبايت (أطول إعداد: صفحة قانونية بثلاثين قسمًا)؛ أو NULL
  ADD CONSTRAINT "content_draft_entries_value_shape"
    CHECK ("value" IS NULL
      -- COALESCE: مفتاح غائب يجعل الشرط NULL، وCHECK يقبل NULL؛ الغائب مرفوض صراحةً
      OR COALESCE("entry_key" LIKE 'text:%'
        AND jsonb_typeof("value") = 'object'
        AND jsonb_typeof("value"->'value') = 'string'
        AND char_length("value"->>'value') BETWEEN 1 AND 700
        AND ("value"->>'baseHash') ~ '^[0-9a-f]{64}$', false)
      OR ("entry_key" LIKE 'setting:%'
        AND jsonb_typeof("value") = 'object'
        AND octet_length("value"::text) <= 262144)) NOT VALID;

-- NOT VALID ثم VALIDATE: الإضافة لا تمسح الجدول تحت قفلها الحصري، والتحقق من الصفوف القائمة بقفل أخف
ALTER TABLE "content_draft_entries" VALIDATE CONSTRAINT "content_draft_entries_key_shape";
ALTER TABLE "content_draft_entries" VALIDATE CONSTRAINT "content_draft_entries_locale_known";
ALTER TABLE "content_draft_entries" VALIDATE CONSTRAINT "content_draft_entries_value_shape";
