-- مطابقة القاعدة مع schema.prisma: جداول المحفظة والشركاء وOTP أُنشئت بـSQL يدوي يحمل قيمًا افتراضية
-- (gen_random_uuid و NOW) لا يعرّفها المخطط، فكان فحص «الترحيلات تطابق schema.prisma» يفشل.
-- التطبيق يولّد المعرّف (UUIDv7) و updated_at من Prisma في كل إدراج، ولا يوجد إدراج SQL خام في هذه
-- الجداول خارج الترحيلات، فإزالة القيمة الافتراضية لا تغيّر سلوكًا.
-- DROP DEFAULT تغيير تعريف فقط: لا يعيد كتابة الجدول ولا يمس صفًا واحدًا، وقفله لحظي.
-- lock_timeout دقيقة: الترحيل يجري عند إقلاع الحاوية والموقع متوقف، فالانتظار لا يحجب أحدًا، والفشل
-- يترك سجلًا معلّقًا (P3009) يمنع إقلاع أي نسخة. إن انتهت المهلة
-- فالاستعادة: prisma migrate resolve --rolled-back 20261224110000_align_wallet_partner_defaults ثم الإعادة.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE customer_otp_challenges ALTER COLUMN id DROP DEFAULT;
ALTER TABLE customer_sessions ALTER COLUMN id DROP DEFAULT;
ALTER TABLE partner_code_pool ALTER COLUMN id DROP DEFAULT;
ALTER TABLE partner_offers ALTER COLUMN id DROP DEFAULT, ALTER COLUMN updated_at DROP DEFAULT;
ALTER TABLE partner_redemptions ALTER COLUMN id DROP DEFAULT;
ALTER TABLE partners ALTER COLUMN id DROP DEFAULT, ALTER COLUMN updated_at DROP DEFAULT;
ALTER TABLE wallet_accounts ALTER COLUMN id DROP DEFAULT, ALTER COLUMN updated_at DROP DEFAULT;
ALTER TABLE wallet_ledger_entries ALTER COLUMN id DROP DEFAULT;
ALTER TABLE wallet_topups ALTER COLUMN id DROP DEFAULT, ALTER COLUMN updated_at DROP DEFAULT;

COMMIT;
