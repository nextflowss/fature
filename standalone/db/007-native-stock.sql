-- Synthetic lab only. Keep movement rows immutable under the existing RLS.
CREATE UNIQUE INDEX lab_stock_native_order_item_move
  ON lab_records(organization_id,(payload->>'order_id'),(payload->>'item_id'),(payload->>'origin'))
  WHERE kind='StockMovement' AND payload->>'origin' IN ('native_debit','native_reversal');
CREATE UNIQUE INDEX lab_stock_native_reversal_once
  ON lab_records(organization_id,(payload->>'reverses_movement_id'))
  WHERE kind='StockMovement' AND payload->>'origin'='native_reversal';
ALTER TABLE lab_records ADD CONSTRAINT lab_stock_native_movement_shape CHECK (
  kind<>'StockMovement' OR COALESCE(payload->>'origin','') NOT IN ('native_debit','native_reversal') OR
  (payload ?& ARRAY['order_id','item_id','direction'] AND COALESCE(payload->>'order_id','')<>'' AND
   payload->>'item_kind'='ingredient' AND
   ((payload->>'origin'='native_debit' AND payload->>'direction'='exit' AND NOT (payload ? 'reverses_movement_id')) OR
    (payload->>'origin'='native_reversal' AND payload->>'direction'='entry' AND COALESCE(payload->>'reverses_movement_id','')<>''))) IS TRUE);
