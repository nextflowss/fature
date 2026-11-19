-- EXTERNAL PostgreSQL only. Apply 001_inbox.sql first, in an isolated DB.
-- Do not execute against any Base44 database or Next Delivery production data.
-- This migration adds contact-level serialization and non-replayable claims.
ALTER TABLE sofia_inbox
 ADD COLUMN IF NOT EXISTS claim_token UUID,
 ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS reason_code TEXT;

CREATE TABLE IF NOT EXISTS sofia_contact_cursor (
 organization_id TEXT NOT NULL,
 instance_id TEXT NOT NULL,
 contact_key TEXT NOT NULL,
 last_received_at TIMESTAMPTZ NOT NULL,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(instance_id,contact_key)
);
-- A one-time backfill is safe to repeat for pre-migration text-only records.
-- Do not run while changing real webhooks; use staging and a maintenance window.
INSERT INTO sofia_contact_cursor
 (organization_id,instance_id,contact_key,last_received_at)
SELECT organization_id,instance_id,contact_key,MAX(received_at)
FROM sofia_inbox GROUP BY organization_id,instance_id,contact_key
ON CONFLICT(instance_id,contact_key)
DO UPDATE SET last_received_at=GREATEST(
 sofia_contact_cursor.last_received_at,EXCLUDED.last_received_at
),updated_at=NOW();

CREATE INDEX IF NOT EXISTS sofia_inbox_contact_pending_order
 ON sofia_inbox(instance_id,contact_key,source_timestamp,received_at,id)
 WHERE status='pending';
CREATE INDEX IF NOT EXISTS sofia_inbox_unresolved
 ON sofia_inbox(instance_id,contact_key,status)
 WHERE status IN ('processing','uncertain','failed');
-- NO TTL-based automatic reclaim of processing records. If interrupted after
-- an external effect, only manual reconciliation may close the batch.
