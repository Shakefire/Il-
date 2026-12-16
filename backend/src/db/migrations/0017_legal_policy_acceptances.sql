-- Versioned legal policy acceptance records.
-- Additive only. Preserves all existing user data and historical acceptance versions.

CREATE TABLE IF NOT EXISTS policy_acceptances (
  id VARCHAR(100) PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  policy_id VARCHAR(60) NOT NULL,
  policy_version VARCHAR(40) NOT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source VARCHAR(80) NOT NULL DEFAULT 'web',
  channel VARCHAR(30) NOT NULL DEFAULT 'web',
  ip_address VARCHAR(45),
  user_agent TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS policy_acceptances_user_policy_version_uidx
  ON policy_acceptances (user_id, policy_id, policy_version);

CREATE INDEX IF NOT EXISTS policy_acceptances_user_idx
  ON policy_acceptances (user_id);
