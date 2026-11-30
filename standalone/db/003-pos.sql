BEGIN;
-- Additive extension of the reviewed lab entity set; metadata and tenant RLS stay intact.
ALTER TABLE lab_records DROP CONSTRAINT IF EXISTS lab_records_kind_check;
ALTER TABLE lab_records ADD CONSTRAINT lab_records_kind_check CHECK (kind IN ('StoreProfile','Product','ProductCategory','ComplementGroup','DeliveryZone','NativeOrder','PosSale','PosCoupon','Customer'));
CREATE UNIQUE INDEX IF NOT EXISTS lab_pos_request ON lab_records(organization_id,(payload->>'client_request_id')) WHERE kind='PosSale';
CREATE UNIQUE INDEX IF NOT EXISTS lab_pos_open_table ON lab_records(organization_id,lower(payload->>'table_label')) WHERE kind='PosSale' AND payload->>'sale_type'='table' AND payload->>'table_status'='open';
CREATE UNIQUE INDEX IF NOT EXISTS lab_pos_coupon_code ON lab_records(organization_id,(payload->>'code')) WHERE kind='PosCoupon';
DROP POLICY IF EXISTS lab_records_insert ON lab_records;
DROP POLICY IF EXISTS lab_records_update ON lab_records;
CREATE POLICY lab_records_insert ON lab_records FOR INSERT TO fature_lab_app WITH CHECK (kind IN ('NativeOrder','PosSale') AND organization_id::text=current_setting('fature.organization_id',true));
CREATE POLICY lab_records_update ON lab_records FOR UPDATE TO fature_lab_app USING (kind IN ('NativeOrder','StoreProfile','PosSale','Customer') AND organization_id::text=current_setting('fature.organization_id',true)) WITH CHECK (kind IN ('NativeOrder','StoreProfile','PosSale','Customer') AND organization_id::text=current_setting('fature.organization_id',true));
COMMIT;
