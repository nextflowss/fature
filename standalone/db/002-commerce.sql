BEGIN;
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS lab_store_directory (
 slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
 organization_id uuid NOT NULL REFERENCES organizations(id)
);
CREATE TABLE IF NOT EXISTS lab_records (
 id text PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 120),
 organization_id uuid NOT NULL REFERENCES organizations(id),
 kind text NOT NULL CHECK (kind IN ('StoreProfile','Product','ProductCategory','ComplementGroup','DeliveryZone','NativeOrder')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object' AND NOT (payload ?| ARRAY['id','organization_id','created_date','updated_date'])),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (kind <> 'NativeOrder' OR (payload ? 'client_request_id' AND payload ? 'request_fingerprint' AND payload ? 'ticket_day' AND payload ? 'ticket_number' AND payload ? 'total' AND payload ? 'status' AND payload ? 'payment_status'))
);
CREATE INDEX IF NOT EXISTS lab_records_tenant_kind ON lab_records(organization_id,kind);
CREATE UNIQUE INDEX IF NOT EXISTS lab_one_store ON lab_records(organization_id) WHERE kind='StoreProfile';
CREATE UNIQUE INDEX IF NOT EXISTS lab_native_request ON lab_records(organization_id,(payload->>'client_request_id')) WHERE kind='NativeOrder';
CREATE UNIQUE INDEX IF NOT EXISTS lab_native_ticket ON lab_records(organization_id,(payload->>'ticket_day'),(payload->>'ticket_number')) WHERE kind='NativeOrder';
ALTER TABLE lab_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lab_records_read ON lab_records;
DROP POLICY IF EXISTS lab_records_insert ON lab_records;
DROP POLICY IF EXISTS lab_records_update ON lab_records;
CREATE POLICY lab_records_read ON lab_records FOR SELECT TO fature_lab_app USING (organization_id::text=current_setting('fature.organization_id',true));
CREATE POLICY lab_records_insert ON lab_records FOR INSERT TO fature_lab_app WITH CHECK (kind='NativeOrder' AND organization_id::text=current_setting('fature.organization_id',true));
CREATE POLICY lab_records_update ON lab_records FOR UPDATE TO fature_lab_app
 USING (kind IN ('NativeOrder','StoreProfile') AND organization_id::text=current_setting('fature.organization_id',true))
 WITH CHECK (kind IN ('NativeOrder','StoreProfile') AND organization_id::text=current_setting('fature.organization_id',true));
GRANT SELECT ON lab_store_directory,lab_records TO fature_lab_app;
GRANT INSERT(id,organization_id,kind,payload) ON lab_records TO fature_lab_app;
GRANT UPDATE(payload,updated_at) ON lab_records TO fature_lab_app;
COMMIT;
