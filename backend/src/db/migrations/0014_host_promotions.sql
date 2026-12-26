-- Host-managed date-based promotions + immutable booking discount snapshots.
-- Additive only. Do NOT run against production without explicit authorization.

CREATE TABLE IF NOT EXISTS property_promotions (
  id VARCHAR(100) PRIMARY KEY,
  property_id VARCHAR(100) NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  host_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  discount_type VARCHAR(30) NOT NULL,
  discount_value INTEGER NOT NULL,
  max_discount_amount INTEGER,
  minimum_nights INTEGER,
  start_date VARCHAR(10) NOT NULL,
  end_date VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT property_promotions_type_check
    CHECK (discount_type IN ('PERCENTAGE', 'FIXED_PER_NIGHT')),
  CONSTRAINT property_promotions_status_check
    CHECK (status IN ('ACTIVE', 'PAUSED', 'DELETED')),
  CONSTRAINT property_promotions_value_positive
    CHECK (discount_value > 0),
  CONSTRAINT property_promotions_pct_range
    CHECK (discount_type != 'PERCENTAGE' OR (discount_value >= 1 AND discount_value <= 100)),
  CONSTRAINT property_promotions_dates_order
    CHECK (start_date <= end_date),
  CONSTRAINT property_promotions_max_positive
    CHECK (max_discount_amount IS NULL OR max_discount_amount > 0),
  CONSTRAINT property_promotions_min_nights
    CHECK (minimum_nights IS NULL OR minimum_nights >= 1)
);

CREATE INDEX IF NOT EXISTS property_promotions_property_status_idx
  ON property_promotions (property_id, status);
CREATE INDEX IF NOT EXISTS property_promotions_property_dates_idx
  ON property_promotions (property_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS property_promotions_host_idx
  ON property_promotions (host_id);
CREATE INDEX IF NOT EXISTS property_promotions_created_at_idx
  ON property_promotions (created_at DESC);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS original_accommodation_subtotal INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount_amount INTEGER DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_id VARCHAR(100);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_name VARCHAR(120);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_discount_type VARCHAR(30);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_discount_value INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_max_discount_amount INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS promotion_minimum_nights INTEGER;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount_calc_version VARCHAR(40);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount_applied_at TIMESTAMPTZ;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS discount_snapshot_json TEXT;
