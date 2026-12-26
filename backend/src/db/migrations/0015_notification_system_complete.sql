-- Complete notification system extensions (additive / safe).
-- Categories, quiet hours, campaigns, scheduled reminders.
-- Do NOT run against production without explicit authorization and review.

-- Inbox category for centre filters / grouping
ALTER TABLE notification_inbox
  ADD COLUMN IF NOT EXISTS category VARCHAR(60) NOT NULL DEFAULT 'product';

CREATE INDEX IF NOT EXISTS notification_inbox_user_category_idx
  ON notification_inbox (user_id, category, created_at DESC);

CREATE INDEX IF NOT EXISTS notification_inbox_user_unread_idx
  ON notification_inbox (user_id, read_at, created_at DESC);

-- Per-user global notification settings (quiet hours, device UX prefs)
CREATE TABLE IF NOT EXISTS notification_user_settings (
  id VARCHAR(100) PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  timezone VARCHAR(80) NOT NULL DEFAULT 'Africa/Lagos',
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start VARCHAR(5),
  quiet_hours_end VARCHAR(5),
  sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  vibration_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  message_preview_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_user_settings_user_uidx
  ON notification_user_settings (user_id);

-- Durable reminder jobs (not in-memory timers)
CREATE TABLE IF NOT EXISTS notification_reminders (
  id VARCHAR(100) PRIMARY KEY,
  unique_key VARCHAR(191) NOT NULL,
  user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(80) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'reminder',
  entity_type VARCHAR(50) NOT NULL DEFAULT 'booking',
  entity_id VARCHAR(100),
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  deep_link VARCHAR(500),
  scheduled_for TIMESTAMPTZ NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  last_error TEXT,
  cancelled_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT notification_reminders_status_check
    CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'CANCELLED', 'FAILED', 'EXHAUSTED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_reminders_unique_key_uidx
  ON notification_reminders (unique_key);
CREATE INDEX IF NOT EXISTS notification_reminders_due_idx
  ON notification_reminders (status, scheduled_for);
CREATE INDEX IF NOT EXISTS notification_reminders_entity_idx
  ON notification_reminders (entity_type, entity_id);

-- Admin campaigns (metadata only — recipients live in batch table)
CREATE TABLE IF NOT EXISTS notification_campaigns (
  id VARCHAR(100) PRIMARY KEY,
  created_by VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'marketing',
  deep_link VARCHAR(500),
  audience VARCHAR(60) NOT NULL DEFAULT 'all_users',
  audience_filter JSONB,
  status VARCHAR(30) NOT NULL DEFAULT 'DRAFT',
  scheduled_for TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  total_targeted INT NOT NULL DEFAULT 0,
  total_queued INT NOT NULL DEFAULT 0,
  total_sent INT NOT NULL DEFAULT 0,
  total_failed INT NOT NULL DEFAULT 0,
  total_skipped INT NOT NULL DEFAULT 0,
  test_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT notification_campaigns_status_check
    CHECK (status IN ('DRAFT', 'SCHEDULED', 'RUNNING', 'PAUSED', 'CANCELLED', 'COMPLETED', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS notification_campaigns_status_idx
  ON notification_campaigns (status, scheduled_for);
CREATE INDEX IF NOT EXISTS notification_campaigns_created_by_idx
  ON notification_campaigns (created_by);

-- Campaign recipient batches (avoid unbounded arrays on campaign row)
CREATE TABLE IF NOT EXISTS notification_campaign_recipients (
  id VARCHAR(100) PRIMARY KEY,
  campaign_id VARCHAR(100) NOT NULL REFERENCES notification_campaigns(id) ON DELETE CASCADE,
  user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  skip_reason VARCHAR(255),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT notification_campaign_recipients_status_check
    CHECK (status IN ('PENDING', 'QUEUED', 'SENT', 'SKIPPED', 'FAILED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_campaign_recipients_uidx
  ON notification_campaign_recipients (campaign_id, user_id);
CREATE INDEX IF NOT EXISTS notification_campaign_recipients_pending_idx
  ON notification_campaign_recipients (campaign_id, status);
