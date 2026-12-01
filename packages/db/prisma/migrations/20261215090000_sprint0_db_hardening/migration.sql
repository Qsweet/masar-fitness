-- Sprint 0 Database Hardening (DB-01, DB-03, DB-04)
-- 1. Preserve strict immutability on commercial terms (version_id, access_days, terms_version, approved_at)
--    while permitting audited editorial updates to program curriculum JSON (`content`) by active club staff.
CREATE OR REPLACE FUNCTION protect_digital_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Digital offer is immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.version_id IS DISTINCT FROM OLD.version_id OR
    NEW.access_days IS DISTINCT FROM OLD.access_days OR
    NEW.terms_version IS DISTINCT FROM OLD.terms_version OR
    NEW.approved_at IS DISTINCT FROM OLD.approved_at
  ) THEN
    RAISE EXCEPTION 'Digital offer commercial terms are immutable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM product_versions v
    JOIN products p ON p.id = v.product_id
    JOIN staff_users u ON u.club_id = p.club_id
    WHERE v.id = NEW.version_id AND p.kind = 'digital_program'
      AND u.id = NEW.approved_by_id AND u.status = 'active'
  ) THEN RAISE EXCEPTION 'Invalid digital offer approval'; END IF;
  RETURN NEW;
END $$;

-- 2. Partial & composite performance indexes for AZM Outbox, Admin Queues, Orders, AuditLog & Sessions
CREATE INDEX IF NOT EXISTS digital_delivery_pending_idx
  ON digital_delivery (updated_at)
  WHERE state = 'pending' AND external_ref IS NULL;

CREATE INDEX IF NOT EXISTS digital_support_cases_status_created_idx
  ON digital_support_cases (status, created_at DESC);

CREATE INDEX IF NOT EXISTS digital_enrollments_version_idx
  ON digital_enrollments (version_id);

CREATE INDEX IF NOT EXISTS digital_enrollments_terms_accepted_idx
  ON digital_enrollments (terms_accepted_at DESC);

CREATE INDEX IF NOT EXISTS digital_enrollments_expires_idx
  ON digital_enrollments (expires_at);

CREATE INDEX IF NOT EXISTS orders_club_status_created_idx
  ON orders (club_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_club_action_created_idx
  ON audit_logs (club_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS staff_sessions_expires_idx
  ON staff_sessions (expires_at);

CREATE INDEX IF NOT EXISTS payment_incidents_open_idx
  ON payment_incidents (club_id, opened_at DESC)
  WHERE resolved_at IS NULL;
