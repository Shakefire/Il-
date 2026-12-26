-- F1/F2: Persist gateway fees, policy snapshot, refund method metadata, payout freeze.
-- Non-destructive: ADD COLUMN IF NOT EXISTS only.

ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_fees INTEGER DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(100);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS fees_split_json TEXT;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS verification_source VARCHAR(40);

ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_policy_snapshot VARCHAR(40);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancellation_policy_terms TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fee_grossup_disabled INTEGER DEFAULT 0;

ALTER TABLE refunds ADD COLUMN IF NOT EXISTS refund_method VARCHAR(10);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS refund_percent INTEGER;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS calculation_base INTEGER;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS policy_name VARCHAR(40);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS check_in_at VARCHAR(10);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS host_recovery_amount INTEGER DEFAULT 0;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS ile_absorbed_amount INTEGER DEFAULT 0;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS provider_refund_amount INTEGER DEFAULT 0;

ALTER TABLE payouts ADD COLUMN IF NOT EXISTS frozen_reason VARCHAR(80);
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS frozen_at TIMESTAMPTZ;
ALTER TABLE payouts ADD COLUMN IF NOT EXISTS frozen_by_refund_id VARCHAR(100);

UPDATE ledger_accounts
SET description = 'Ilé-funded components only (commission slice / absorbed gateway fees). Not the sole source for accommodation refunds.'
WHERE code = '1040';
