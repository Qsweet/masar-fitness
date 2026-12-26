-- القرار 174: من أكّد ترخيص التأهيل الرياضي موظف قائم. staff_users وحده يُقفل (SHARE ROW EXCLUSIVE لحظي)، بلا مسح.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_settings"
  ADD CONSTRAINT "service_settings_rehab_licence_by_fkey" FOREIGN KEY ("rehab_licence_confirmed_by")
    REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
