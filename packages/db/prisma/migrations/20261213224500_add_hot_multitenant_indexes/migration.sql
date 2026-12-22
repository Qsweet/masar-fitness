-- Idempotent hot multi-tenant, status, purge, and customer-history indexes (v5.1.0 Architecture & DB Hardening)
-- الفهارس الثلاثة على wallet_topups وpartner_redemptions نُقلت إلى الترحيل
-- 20261224090000_late_table_hot_indexes: الجدولان يُنشآن في ترحيلين لاحقين (20261217 و20261218)،
-- فكان هذا الملف يفشل على قاعدة فارغة (42P01). القواعد التي طبّقته سابقًا تملك الفهارس فعلًا،
-- والترحيل الجديد IF NOT EXISTS فلا أثر له عليها. الاستثناء موثق في docs/DECISIONS.md.
CREATE INDEX IF NOT EXISTS "memberships_club_id_status_created_at_idx" ON "memberships"("club_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "refunds_club_id_status_requested_at_idx" ON "refunds"("club_id", "status", "requested_at");
CREATE INDEX IF NOT EXISTS "assessment_requests_club_id_created_at_idx" ON "assessment_requests"("club_id", "created_at");
CREATE INDEX IF NOT EXISTS "assessment_requests_customer_phone_e164_idx" ON "assessment_requests"("customer_phone_e164");
CREATE INDEX IF NOT EXISTS "payment_attempts_club_id_idx" ON "payment_attempts"("club_id");
CREATE INDEX IF NOT EXISTS "payment_incidents_club_id_resolved_at_opened_at_idx" ON "payment_incidents"("club_id", "resolved_at", "opened_at");
CREATE INDEX IF NOT EXISTS "order_tracking_purged_at_created_at_idx" ON "order_tracking"("purged_at", "created_at");
CREATE INDEX IF NOT EXISTS "order_tracking_club_id_created_at_idx" ON "order_tracking"("club_id", "created_at");
