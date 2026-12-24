-- فهارس كانت في 20261213224500 قبل إنشاء جدوليها. IF NOT EXISTS: بلا أثر على قاعدة تملكها.
-- الجدولان صغيران (شحنات المحفظة واستفادات الشركاء)، فالإنشاء العادي قصير القفل.
CREATE INDEX IF NOT EXISTS "wallet_topups_club_id_status_created_at_idx" ON "wallet_topups"("club_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_topups_customer_id_created_at_idx" ON "wallet_topups"("customer_id", "created_at");
CREATE INDEX IF NOT EXISTS "partner_redemptions_customer_id_claimed_at_idx" ON "partner_redemptions"("customer_id", "claimed_at" DESC);
