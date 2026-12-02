-- Migration #38 (v2.7.0): Unified Customer OTP Auth + Closed-Loop Wallet & Append-Only Ledger

-- 1. Customer OTP Challenges (SHA-256 digest only)
CREATE TABLE IF NOT EXISTS customer_otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  phone_e164 TEXT NOT NULL,
  code_digest CHAR(64) NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 10),
  expires_at TIMESTAMPTZ(3) NOT NULL,
  consumed_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customer_otp_club_phone_created_idx
  ON customer_otp_challenges (club_id, phone_e164, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_otp_expires_idx
  ON customer_otp_challenges (expires_at);

-- 2. Customer Sessions (SHA-256 token digest only)
CREATE TABLE IF NOT EXISTS customer_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  token_digest CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  revoked_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customer_sessions_customer_revoked_idx
  ON customer_sessions (customer_id, revoked_at);
CREATE INDEX IF NOT EXISTS customer_sessions_expires_idx
  ON customer_sessions (expires_at);

-- 3. Closed-Loop Wallet Accounts (SAR only, non-negative balances)
CREATE TABLE IF NOT EXISTS wallet_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  customer_id UUID NOT NULL UNIQUE REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  currency CHAR(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  balance_minor INTEGER NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
  bonus_balance_minor INTEGER NOT NULL DEFAULT 0 CHECK (bonus_balance_minor >= 0),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  UNIQUE (club_id, customer_id)
);

-- 4. Append-Only Wallet Ledger Entries (forbids UPDATE & DELETE via trigger)
CREATE TABLE IF NOT EXISTS wallet_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES wallet_accounts(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN (
    'topup_settled',
    'order_debit',
    'order_refund_credit',
    'bonus_credit',
    'admin_adjustment'
  )),
  amount_minor INTEGER NOT NULL,
  bonus_amount_minor INTEGER NOT NULL DEFAULT 0,
  balance_after_minor INTEGER NOT NULL CHECK (balance_after_minor >= 0),
  bonus_balance_after_minor INTEGER NOT NULL DEFAULT 0 CHECK (bonus_balance_after_minor >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  reference_type TEXT,
  reference_id TEXT,
  note TEXT,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS wallet_ledger_wallet_created_idx
  ON wallet_ledger_entries (wallet_id, created_at DESC);

-- 5. Wallet Topups (Moyasar hosted invoice topups, VAT-exempt advance voucher per ZATCA)
CREATE TABLE IF NOT EXISTS wallet_topups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  wallet_id UUID NOT NULL REFERENCES wallet_accounts(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 5000 AND amount_minor <= 500000),
  bonus_minor INTEGER NOT NULL DEFAULT 0 CHECK (bonus_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settled', 'failed', 'expired')),
  provider TEXT NOT NULL,
  provider_session_id TEXT,
  provider_payment_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  settled_at TIMESTAMPTZ(3),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_session_id),
  UNIQUE (provider, provider_payment_id)
);

CREATE INDEX IF NOT EXISTS wallet_topups_wallet_created_idx
  ON wallet_topups (wallet_id, created_at DESC);

-- 6. Immutability Triggers: Wallet Accounts never deleted; Ledger Entries strictly append-only
CREATE OR REPLACE FUNCTION wallet_forbid_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'wallet_immutable_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wallet_accounts_forbid_delete ON wallet_accounts;
CREATE TRIGGER wallet_accounts_forbid_delete
  BEFORE DELETE ON wallet_accounts
  FOR EACH ROW EXECUTE FUNCTION wallet_forbid_mutation();

DROP TRIGGER IF EXISTS wallet_ledger_forbid_mutation ON wallet_ledger_entries;
CREATE TRIGGER wallet_ledger_forbid_mutation
  BEFORE UPDATE OR DELETE ON wallet_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION wallet_forbid_mutation();
