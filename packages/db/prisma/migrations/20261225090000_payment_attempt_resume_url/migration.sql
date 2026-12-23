-- إدخال تابي وتمارا في محرك الدفع (EA-003، EA-095): رابط صفحة الدفع على المحاولة.
--
-- تابي وتمارا لا يعيدان رابط الصفحة عند قراءة الدفعة، والمحاولة الحيّة تمنع فتح جلسة ثانية، فبدون الرابط
-- لا يستطيع عميل أغلق الصفحة أن يعود إليها. Moyasar يبقى يقرؤه من المزوّد والعمود عنده فارغ.
--
-- إضافة فقط: عمود يقبل الفراغ بلا قيمة افتراضية، فلا يُعاد كتابة صف ولا يتغير محفّز ولا قيد قائم. الصورة
-- القديمة لا تعرف العمود وتعمل كما هي. payment_attempts.provider نص مفتوح يقبل tabby و tamara من قبل.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261225090000_payment_attempt_resume_url ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "payment_attempts" ADD COLUMN "resume_url" TEXT;
ALTER TABLE "payment_attempts"
  ADD CONSTRAINT "payment_attempts_resume_url_shape" CHECK ("resume_url" IS NULL OR "resume_url" ~ '^https://');

COMMIT;
