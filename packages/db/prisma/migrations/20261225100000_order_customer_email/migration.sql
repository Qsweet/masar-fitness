-- بريد العميل على طلب النادي (القرار 141): يُطلب في نموذج الشراء ويصل إلى تابي وتمارا.
--
-- إضافة فقط: عمود يقبل الفراغ بلا قيمة افتراضية، فالطلبات القائمة تبقى بلا بريد ولا يُعاد كتابة صف. مكانه بجانب
-- لقطة الاسم والجوال، فيحميه محفّز `orders_guard_update` من التعديل من غير تغييره. بريد يلا ستارت يبقى في
-- digital_enrollments. الصورة القديمة لا تعرف العمود وتعمل كما هي.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261225100000_order_customer_email ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "orders" ADD COLUMN "customer_email" TEXT;
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_customer_email_shape" CHECK (
    "customer_email" IS NULL OR (
      char_length("customer_email") <= 254
      AND "customer_email" ~ '^[^[:space:]@A-Z]+@[^[:space:]@A-Z]+[.][^[:space:]@A-Z]+$'
    )
  );

COMMIT;
