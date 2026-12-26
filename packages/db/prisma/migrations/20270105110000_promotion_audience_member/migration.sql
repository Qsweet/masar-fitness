-- القرار 181: جمهور «عضو باشتراك ساري» لعرض سعر الأعضاء على خدمة. إضافة قيمة إلى نوع: لا تمس صفًا ولا جدولًا.
-- صورة أقدم لا تعرف القيمة، فلا يُنشأ عرض بها قبل ثبات الصورة الجديدة (القرار 181).
SET LOCAL lock_timeout = '5s';
ALTER TYPE "promotion_audience" ADD VALUE IF NOT EXISTS 'active_member';
