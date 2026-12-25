-- موافقة شراء النادي مع الطلب (القرار 161): وقت الموافقة بساعة الخادم ونسختا الشروط وسياسة الاسترجاع.
-- إضافة فقط: ثلاثة أعمدة تقبل NULL بلا قيمة افتراضية ولا تعبئة ولا فهرس، وقيدا CHECK عليها وحدها.
-- ADD COLUMN بهذه الصورة تعديل بيانات وصفية لا يعيد كتابة الجدول. القيدان يُتحقق منهما بمسح واحد
-- للجدول تحت القفل نفسه، وكل صف قائم NULL في الثلاثة فيمرّ؛ orders جدول صغير (صف لكل طلب) والمسح
-- أجزاء من الثانية، فلا حاجة إلى NOT VALID ثم VALIDATE في ترحيل ثانٍ.
-- القفل ACCESS EXCLUSIVE على orders للحظة. مهلة انتظاره 5 ثوانٍ لا أكثر: ما دام الترحيل ينتظر قارئًا
-- مفتوحًا تقف خلفه كل قراءة وكتابة على orders (الشراء وإشعارات الدفع)، فالفشل السريع أسلم من الانتظار.
-- لا يُعدَّل صف قائم: الطلبات السابقة تبقى NULL (لا موافقة مسجلة لها، ولا تُختلق).
-- يُطبَّق والصورة القديمة تعمل: عميلها يسمّي أعمدته في كل قراءة وكتابة، فلا يرى الجديدة ويكتبها NULL
-- (والقيدان يقبلان NULL). التراجع عن الكود لا يحتاج تراجعًا عن الترحيل. الصورة الجديدة تحتاج
-- الأعمدة، فالترحيل يسبق نشرها.
-- إن انتهت مهلة القفل: المعاملة تُلغى كلها ولا يتغير شيء في orders، لكن Prisma يسجّل الترحيل فاشلًا
-- وdeploy/update.sh يتوقف والموقع القديم يخدم؛ لا إعادة آلية. الحل بيد المالك (docs/DEPLOYMENT.md
-- «استعادة يدوية بعد ترحيل فاشل»):
--   prisma migrate resolve --rolled-back 20261231100000_order_purchase_agreement
-- ثم إعادة النشر (update.sh --force) في وقت أهدأ.
BEGIN;
SET LOCAL lock_timeout = '5s';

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

COMMIT;
