-- القرار 173: الباقة لنسخة تسعير. product_versions وحده يُقفل (SHARE ROW EXCLUSIVE لحظي)، بلا مسح.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_offers"
  ADD CONSTRAINT "service_offers_version_id_fkey" FOREIGN KEY ("version_id")
    REFERENCES "product_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
