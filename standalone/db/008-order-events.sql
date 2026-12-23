-- Native lab events are inserted atomically with the order change; no real delivery.
CREATE UNIQUE INDEX lab_records_order_tenant_identity ON lab_records(organization_id,id);
CREATE TABLE lab_order_events (
 event_id bigint NOT NULL CHECK (event_id>0),
 organization_id uuid NOT NULL,
 order_id text NOT NULL,
 event_type text NOT NULL CHECK (event_type IN ('received','accepted','ready_for_pickup','ready_for_delivery','ready_at_table','out_for_delivery','delivered','picked_up','completed_at_table','cancelled')),
 fulfillment_type text NOT NULL CHECK (fulfillment_type IN ('pickup','delivery','table')),
 whatsapp_state text NOT NULL CHECK (whatsapp_state IN ('simulated','not_applicable','invalid_contact')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (organization_id,event_id),
 FOREIGN KEY (organization_id,order_id) REFERENCES lab_records(organization_id,id),
 UNIQUE (organization_id,order_id,event_type),
 CHECK (fulfillment_type<>'table' OR whatsapp_state='not_applicable'),
 CHECK (event_type NOT IN ('delivered','picked_up','completed_at_table') OR whatsapp_state='not_applicable'),
 CHECK ((event_type NOT IN ('ready_for_pickup','picked_up') OR fulfillment_type='pickup') AND
        (event_type NOT IN ('ready_for_delivery','out_for_delivery','delivered') OR fulfillment_type='delivery') AND
        (event_type NOT IN ('ready_at_table','completed_at_table') OR fulfillment_type='table'))
);
ALTER TABLE lab_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_order_events FORCE ROW LEVEL SECURITY;
CREATE POLICY lab_order_events_read ON lab_order_events FOR SELECT TO fature_lab_app
 USING (organization_id::text=current_setting('fature.organization_id',true));
CREATE POLICY lab_order_events_insert ON lab_order_events FOR INSERT TO fature_lab_app
 WITH CHECK (organization_id::text=current_setting('fature.organization_id',true)
 AND EXISTS (SELECT 1 FROM lab_records r WHERE r.organization_id=lab_order_events.organization_id AND r.id=lab_order_events.order_id AND r.kind='NativeOrder'
 AND r.payload->>'fulfillment_type'=lab_order_events.fulfillment_type));
GRANT SELECT ON lab_order_events TO fature_lab_app;
GRANT INSERT(event_id,organization_id,order_id,event_type,fulfillment_type,whatsapp_state) ON lab_order_events TO fature_lab_app;
