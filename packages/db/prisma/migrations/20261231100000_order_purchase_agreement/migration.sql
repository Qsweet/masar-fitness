-- موافقة شراء النادي مع الطلب (القرار 161): وقت الموافقة بساعة الخادم ونسختا الشروط وسياسة الاسترجاع.
-- إضافة فقط: ثلاثة أعمدة تقبل NULL بلا قيمة افتراضية ولا تعبئة ولا فهرس، وقيدا CHECK عليها وحدها.
-- ADD COLUMN بهذه الصورة تعديل بيانات وصفية لا يعيد كتابة الجدول. القيدان يُتحقق منهما بمسح واحد
-- للجدول تحت القفل نفسه، وكل صف قائم NULL في الثلاثة فيمرّ؛ orders جدول صغير (صف لكل طلب) والمسح
-- أجزاء من الثانية، فلا حاجة إلى NOT VALID ثم VALIDATE في ترحيل ثانٍ.
-- لا يُعدَّل صف قائم: الطلبات السابقة تبقى NULL (لا موافقة مسجلة لها، ولا تُختلق).
-- يُطبَّق والصورة القديمة تعمل: عميلها يسمّي أعمدته في كل قراءة وكتابة، فلا يرى الجديدة ويكتبها NULL
-- (والقيدان يقبلان NULL). التراجع عن الكود لا يحتاج تراجعًا عن الترحيل. الصورة الجديدة تحتاج
-- الأعمدة، فالترحيل يسبق نشرها.
--
-- القفل ACCESS EXCLUSIVE على orders للحظة، والترحيل يعيد المحاولة وحده: ما دام ALTER ينتظر قارئًا
-- مفتوحًا تقف خلفه كل قراءة وكتابة على orders (الشراء وإشعارات الدفع)، فكل محاولة تنتظر ثانيتين لا أكثر
-- ثم تترك الطابور، وتستريح (ثانية ثم اثنتين… حتى خمس) بلا أي قفل على orders، ثم تعيد. عشرون محاولة،
-- نحو دقيقتين في أسوأ حال. المحاولة الفاشلة معاملة فرعية تُلغى كلها: لا عمود ناقص.
-- الملف جملة واحدة (DO) بلا BEGIN/COMMIT: ذرّية بذاتها، وفشلها يصل برسالتها هي لا برسالة معاملة ملغاة.
--
-- إن فشلت المحاولات العشرون كلها (معاملة مفتوحة على orders لأكثر من دقيقتين): لا يتغير شيء في orders،
-- لكن Prisma يسجّل الترحيل فاشلًا وdeploy/update.sh يتوقف والموقع القديم يخدم. الحل بيد المالك
-- (docs/DEPLOYMENT.md «استعادة يدوية بعد ترحيل فاشل»):
--   prisma migrate resolve --rolled-back 20261231100000_order_purchase_agreement
-- ثم إعادة النشر (update.sh --force).
DO $$
DECLARE
  max_attempts CONSTANT integer := 20;
  max_pause_seconds CONSTANT integer := 5;
BEGIN
  FOR attempt IN 1..max_attempts LOOP
    BEGIN
      SET LOCAL lock_timeout = '2s';
      ALTER TABLE "orders"
        ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
        ADD COLUMN "terms_version" TEXT,
        ADD COLUMN "returns_version" TEXT,
        -- الثلاثة معًا أو فارغة معًا: لا موافقة ناقصة
        ADD CONSTRAINT "orders_purchase_agreement_complete"
          CHECK (num_nonnulls("terms_accepted_at", "terms_version", "returns_version") IN (0, 3)),
        -- كل نسخة بصمة SHA-256 ست عشرية (NULL يمرّ)
        ADD CONSTRAINT "orders_purchase_agreement_version_shape"
          CHECK ("terms_version" ~ '^[0-9a-f]{64}$' AND "returns_version" ~ '^[0-9a-f]{64}$');
      RETURN;
    EXCEPTION WHEN lock_not_available THEN
      IF attempt = max_attempts THEN
        RAISE EXCEPTION 'orders stayed locked through % attempts; nothing was changed. Retry the deploy when no long transaction is open on orders.', max_attempts;
      END IF;
      RAISE NOTICE 'orders is busy (attempt % of %); retrying', attempt, max_attempts;
    END;
    PERFORM pg_sleep(least(attempt, max_pause_seconds));
  END LOOP;
END
$$;
