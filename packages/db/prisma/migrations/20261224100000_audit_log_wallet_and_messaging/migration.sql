-- توسيع قيدَي سجل التدقيق ليقبلا ما يكتبه الكود فعلًا (جُرد بالبحث في الكود، لا بالتخمين):
--   الكيانات: wallet_account (شحن المحفظة الإداري)، partner وpartner_offer (إدارة الشركاء وتصديرهم)،
--             digital_support_case وdigital_offer وdigital_enrollment (إدارة البرامج الرقمية).
--   الفاعلون: system:messaging (إيصال الطلب)، cron:abandoned-recovery (تذكير الطلبات المتروكة).
-- قبل هذا الترحيل كان الإدراج يُرفض بعد نجاح الأثر (رصيد اعتُمد، رسالة أُرسلت)، فتتكرر المحاولة.
--
-- الجدول مأهول في الإنتاج وللإلحاق فقط، فالتوسيع على ثلاث معاملات قصيرة القفل:
--   1) إضافة القيدين الجديدين NOT VALID: قفل ACCESS EXCLUSIVE لحظي بلا مسح للجدول.
--   2) VALIDATE: مسح بقفل SHARE UPDATE EXCLUSIVE لا يمنع القراءة ولا الإدراج.
--   3) إسقاط القيدين القديمين وإعادة التسمية إلى الاسمين المعروفين (يطابقهما الكود والاختبارات).
-- لا تُعاد كتابة أي صف ولا يُحذف شيء. القيد الجديد أوسع من القديم، فكل صف قائم يحققه.
-- lock_timeout دقيقة: الترحيل يجري عند إقلاع الحاوية والموقع متوقف أصلًا، فالانتظار لا يحجب أحدًا،
-- أما الفشل فيترك سجل ترحيل معلّقًا (P3009) يمنع إقلاع أي نسخة حتى يُحل يدويًا:
--   prisma migrate resolve --rolled-back 20261224100000_audit_log_wallet_and_messaging ثم migrate deploy.
-- كل خطوة تتحمل الإعادة (IF EXISTS / فحص الوجود) إن انقطع الترحيل بين معاملتين.

BEGIN;
SET LOCAL lock_timeout = '60s';
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_entity_type_known_next";
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_actor_known_next";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_entity_type_known_next"
  CHECK ("entity_type" IN ('order', 'membership', 'refund', 'assessment_request', 'payment_attempt',
    'staff_user', 'product', 'promotion', 'customer', 'club', 'manual_payment',
    'content_release', 'content_draft', 'media_asset', 'content_slide', 'tracking_integration',
    'showcase_offer', 'blog_article', 'person', 'content_generation',
    'wallet_account', 'partner', 'partner_offer',
    'digital_support_case', 'digital_offer', 'digital_enrollment')) NOT VALID;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_known_next"
  CHECK ("actor" IN ('system', 'customer', 'staff', 'provider',
      'system:messaging', 'cron:abandoned-recovery')
    OR "actor" ~ '^staff:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') NOT VALID;
COMMIT;

BEGIN;
SET LOCAL lock_timeout = '60s';
ALTER TABLE "audit_logs" VALIDATE CONSTRAINT "audit_logs_entity_type_known_next";
ALTER TABLE "audit_logs" VALIDATE CONSTRAINT "audit_logs_actor_known_next";
COMMIT;

BEGIN;
SET LOCAL lock_timeout = '60s';
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_entity_type_known";
ALTER TABLE "audit_logs" DROP CONSTRAINT IF EXISTS "audit_logs_actor_known";
ALTER TABLE "audit_logs" RENAME CONSTRAINT "audit_logs_entity_type_known_next" TO "audit_logs_entity_type_known";
ALTER TABLE "audit_logs" RENAME CONSTRAINT "audit_logs_actor_known_next" TO "audit_logs_actor_known";
COMMIT;
