-- القرار 173: سطر خدمة من الطلب نفسه (و memberships_item_kind_membership يمنع العكس: لا اشتراك لسطر خدمة).
-- order_items وحده يُقفل (SHARE ROW EXCLUSIVE لحظي)، بلا مسح.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_entitlements"
  ADD CONSTRAINT "service_entitlements_order_item_fkey" FOREIGN KEY ("order_item_id", "order_id", "item_kind")
    REFERENCES "order_items"("id", "order_id", "kind") ON DELETE RESTRICT ON UPDATE RESTRICT;
