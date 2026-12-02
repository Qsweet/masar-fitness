-- Wave 2 (v2.5.0): Hot-path DB indexes & nullable payment_incidents uniqueness guard

-- 1. Eliminates sequential scan on order_items inside product_benefits_guard (T5b)
CREATE INDEX IF NOT EXISTS order_items_product_version_idx
  ON order_items (product_version_id);

-- 2. Keeps listSettledForRecheck reconciliation queries O(log N) as lifetime orders grow
CREATE INDEX IF NOT EXISTS payment_attempts_reconcile_settled_idx
  ON payment_attempts (provider, status, settled_at);

-- 3. Closes PostgreSQL NULLS DISTINCT trap on payment_incidents(attempt_id, kind) when attempt_id IS NULL
CREATE UNIQUE INDEX IF NOT EXISTS payment_incidents_null_attempt_unique_idx
  ON payment_incidents (order_id, kind)
  WHERE attempt_id IS NULL;
