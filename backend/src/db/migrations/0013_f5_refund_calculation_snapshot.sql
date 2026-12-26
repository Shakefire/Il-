-- F5: Structured immutable refund calculation snapshot (staging migration).
-- Non-destructive. Do NOT run against production without explicit authorization.

ALTER TABLE refunds ADD COLUMN IF NOT EXISTS calculation_snapshot JSONB;
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS calculation_snapshot_token VARCHAR(64);
ALTER TABLE refunds ADD COLUMN IF NOT EXISTS calculation_snapshot_at TIMESTAMPTZ;
