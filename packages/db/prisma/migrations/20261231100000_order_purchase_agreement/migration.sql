-- موافقة شراء النادي مع الطلب (القرار 161): وقت الموافقة بساعة الخادم ونسختا الشروط وسياسة الاسترجاع.
-- إضافة فقط: ثلاثة أعمدة تقبل NULL بلا قيمة افتراضية ولا تعبئة ولا فهرس ولا قيد. ADD COLUMN بهذه
-- الصورة تعديل بيانات وصفية لا يعيد كتابة الجدول ولا يمسحه؛ قفله ACCESS EXCLUSIVE على orders للحظة.
-- لا يُعدَّل صف قائم: الطلبات السابقة تبقى NULL (لا موافقة مسجلة لها، ولا تُختلق).
-- يُطبَّق والصورة القديمة تعمل: عميلها يسمّي أعمدته في كل قراءة وكتابة، فلا يرى الجديدة ويكتبها NULL.
-- التراجع عن الكود لا يحتاج تراجعًا عن الترحيل: الأعمدة تبقى ويتجاهلها الكود القديم. الصورة الجديدة
-- تحتاج الأعمدة، فالترحيل يسبق نشرها.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261231100000_order_purchase_agreement
-- ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "orders"
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD COLUMN "terms_version" TEXT,
  ADD COLUMN "returns_version" TEXT;

COMMIT;
