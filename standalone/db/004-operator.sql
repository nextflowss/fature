BEGIN;
DROP POLICY IF EXISTS lab_records_insert ON lab_records;
DROP POLICY IF EXISTS lab_records_update ON lab_records;
CREATE POLICY lab_records_insert ON lab_records FOR INSERT TO fature_lab_app WITH CHECK (kind IN ('NativeOrder','PosSale','PosCoupon') AND organization_id::text=current_setting('fature.organization_id',true));
CREATE POLICY lab_records_update ON lab_records FOR UPDATE TO fature_lab_app USING (kind IN ('NativeOrder','StoreProfile','PosSale','Customer','PosCoupon') AND organization_id::text=current_setting('fature.organization_id',true)) WITH CHECK (kind IN ('NativeOrder','StoreProfile','PosSale','Customer','PosCoupon') AND organization_id::text=current_setting('fature.organization_id',true));
COMMIT;
