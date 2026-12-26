-- القرار 173: مفتاحا حق الخدمة إلى orders. الجدول المرجعي وحده يُقفل (SHARE ROW EXCLUSIVE لحظي)، والجدول
-- المُحيل جديد فارغ فلا مسح.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_entitlements"
  -- عميل الحق هو عميل الطلب
  ADD CONSTRAINT "service_entitlements_order_customer_fkey" FOREIGN KEY ("order_id", "customer_id")
    REFERENCES "orders"("id", "customer_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- لا تفعيل إلا لطلب مدفوع، وبوقت دفعه (MATCH SIMPLE: لا يُفحص والوقت فارغ)
  ADD CONSTRAINT "service_entitlements_paid_order_fkey" FOREIGN KEY ("order_id", "order_paid_at")
    REFERENCES "orders"("id", "paid_at") ON DELETE RESTRICT ON UPDATE RESTRICT;
