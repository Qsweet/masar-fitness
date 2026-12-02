-- Migration #39 (v3.0.0): Masar Partner Perks Store & Partner Sales Portal

CREATE TABLE IF NOT EXISTS partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  slug TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('meals', 'nutrition', 'recovery', 'apparel', 'labs', 'coffee')),
  city_ar TEXT NOT NULL DEFAULT 'الرياض',
  city_en TEXT NOT NULL DEFAULT 'Riyadh',
  website_url TEXT,
  portal_pin_digest CHAR(64),
  commission_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_bps >= 0 AND commission_bps <= 5000),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  UNIQUE (club_id, slug)
);

CREATE INDEX IF NOT EXISTS partners_club_active_category_idx
  ON partners (club_id, active, category);

CREATE TABLE IF NOT EXISTS partner_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  title_ar TEXT NOT NULL,
  title_en TEXT NOT NULL,
  subtitle_ar TEXT NOT NULL,
  subtitle_en TEXT NOT NULL,
  benefit_kind TEXT NOT NULL CHECK (benefit_kind IN ('percentage_discount', 'fixed_discount', 'free_item', 'bundle')),
  benefit_label_ar TEXT NOT NULL,
  benefit_label_en TEXT NOT NULL,
  redemption_mode TEXT NOT NULL CHECK (redemption_mode IN ('unique_code', 'shared_code', 'qr_voucher')),
  shared_code TEXT,
  eligibility_tier TEXT NOT NULL DEFAULT 'any_active_member'
    CHECK (eligibility_tier IN ('any_active_member', 'active_club_member', 'active_azm_member', 'vip_annual')),
  quota_period TEXT NOT NULL DEFAULT 'monthly' CHECK (quota_period IN ('once', 'weekly', 'monthly')),
  max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  estimated_savings_minor INTEGER NOT NULL DEFAULT 0 CHECK (estimated_savings_minor >= 0),
  starts_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ(3),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS partner_offers_partner_active_idx
  ON partner_offers (partner_id, active);

CREATE TABLE IF NOT EXISTS partner_code_pool (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES partner_offers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL,
  claimed_by_customer_id UUID,
  claimed_at TIMESTAMPTZ(3),
  UNIQUE (offer_id, code)
);

CREATE INDEX IF NOT EXISTS partner_code_pool_available_idx
  ON partner_code_pool (offer_id, claimed_at);

CREATE TABLE IF NOT EXISTS partner_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES partner_offers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  period_key TEXT NOT NULL,
  code_issued TEXT,
  qr_token_digest CHAR(64) UNIQUE,
  reported_order_minor INTEGER CHECK (reported_order_minor IS NULL OR reported_order_minor >= 0),
  status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'redeemed', 'expired')),
  claimed_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  redeemed_at TIMESTAMPTZ(3),
  UNIQUE (offer_id, customer_id, period_key)
);

CREATE INDEX IF NOT EXISTS partner_redemptions_offer_status_idx
  ON partner_redemptions (offer_id, status, claimed_at DESC);
