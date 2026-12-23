BEGIN;
CREATE TABLE organizations (
 id uuid PRIMARY KEY,
 name text NOT NULL
);
CREATE TABLE accounts (
 id uuid PRIMARY KEY,
 organization_id uuid NOT NULL REFERENCES organizations(id),
 email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
 password_hash text NOT NULL,
 access_role text NOT NULL CHECK (access_role IN ('owner','staff')),
 active boolean NOT NULL DEFAULT true,
 can_read_orders boolean NOT NULL DEFAULT false,
 UNIQUE (organization_id,id)
);
CREATE TABLE sessions (
 token_hash text PRIMARY KEY CHECK (length(token_hash)=64),
 account_id uuid NOT NULL REFERENCES accounts(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at > created_at)
);
CREATE INDEX sessions_account_idx ON sessions(account_id);
CREATE TABLE lab_orders (
 id uuid PRIMARY KEY,
 organization_id uuid NOT NULL REFERENCES organizations(id),
 created_by uuid NOT NULL,
 total_cents integer NOT NULL CHECK (total_cents >= 0),
 status text NOT NULL CHECK (status IN ('received','preparing','ready','completed','cancelled')),
 FOREIGN KEY (organization_id,created_by) REFERENCES accounts(organization_id,id)
);
CREATE INDEX lab_orders_org_idx ON lab_orders(organization_id);
ALTER TABLE lab_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_orders FORCE ROW LEVEL SECURITY;
CREATE POLICY lab_orders_tenant ON lab_orders FOR SELECT TO fature_lab_app
 USING (organization_id::text = current_setting('fature.organization_id',true));
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO fature_lab_app;
GRANT SELECT ON organizations,accounts,sessions,lab_orders TO fature_lab_app;
GRANT UPDATE(active) ON accounts TO fature_lab_app;
GRANT INSERT ON sessions TO fature_lab_app;
GRANT UPDATE(revoked_at) ON sessions TO fature_lab_app;
COMMIT;
