-- Idempotent hot multi-tenant, status, purge, and customer-history indexes (v5.1.0 Architecture & DB Hardening)
CREATE INDEX IF NOT EXISTS "memberships_club_id_status_created_at_idx" ON "memberships"("club_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "refunds_club_id_status_requested_at_idx" ON "refunds"("club_id", "status", "requested_at");
CREATE INDEX IF NOT EXISTS "assessment_requests_club_id_created_at_idx" ON "assessment_requests"("club_id", "created_at");
CREATE INDEX IF NOT EXISTS "assessment_requests_customer_phone_e164_idx" ON "assessment_requests"("customer_phone_e164");
CREATE INDEX IF NOT EXISTS "payment_attempts_club_id_idx" ON "payment_attempts"("club_id");
CREATE INDEX IF NOT EXISTS "payment_incidents_club_id_resolved_at_opened_at_idx" ON "payment_incidents"("club_id", "resolved_at", "opened_at");
CREATE INDEX IF NOT EXISTS "order_tracking_purged_at_created_at_idx" ON "order_tracking"("purged_at", "created_at");
CREATE INDEX IF NOT EXISTS "order_tracking_club_id_created_at_idx" ON "order_tracking"("club_id", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_topups_club_id_status_created_at_idx" ON "wallet_topups"("club_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "wallet_topups_customer_id_created_at_idx" ON "wallet_topups"("customer_id", "created_at");
CREATE INDEX IF NOT EXISTS "partner_redemptions_customer_id_claimed_at_idx" ON "partner_redemptions"("customer_id", "claimed_at" DESC);
