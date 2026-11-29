-- Only apply in an EXTERNAL PostgreSQL database after a staging review.
-- Never point this migration at Next Delivery production data.
CREATE TABLE IF NOT EXISTS sofia_inbox (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  incoming_id TEXT NOT NULL,
  contact_key TEXT NOT NULL,
  body TEXT NOT NULL,
  source_timestamp BIGINT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','processed','uncertain','failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(instance_id,incoming_id)
);
CREATE INDEX IF NOT EXISTS sofia_inbox_pending
  ON sofia_inbox (instance_id,contact_key,received_at)
  WHERE status='pending';
-- Worker ownership, manual reconciliation, retention and outbox come in
-- subsequent migration. Do NOT enable auto-ordering with this schema alone.
