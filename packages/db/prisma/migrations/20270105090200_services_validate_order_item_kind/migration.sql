-- القرار 173: التحقق من قيد نوع سطر الطلب الذي أضافه الترحيل السابق NOT VALID.
-- VALIDATE يأخذ SHARE UPDATE EXCLUSIVE: يمسح order_items دون أن يحجب قراءة ولا كتابة.
-- كل الصفوف القائمة تحقق القيد القديم الأضيق، فلا يُتوقع رفض.
SET LOCAL lock_timeout = '10s';
ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_kind_sellable_with_service";
