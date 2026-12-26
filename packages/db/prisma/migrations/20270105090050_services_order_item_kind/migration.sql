-- القرار 173: الخدمة نوع يُباع في سطر الطلب. ترحيل وحده: يمسك order_items (ACCESS EXCLUSIVE لحظي بلا مسح)
-- ولا يمسك معه جدولًا حيًا آخر، فلا يتعانق مع طلب جارٍ. التحقق من القيد في 20270105090200.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_kind_sellable_with_service"
  CHECK ("kind"::text IN ('membership', 'digital_program', 'addon', 'service')) NOT VALID;
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_kind_sellable";
