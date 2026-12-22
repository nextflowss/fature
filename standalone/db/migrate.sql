\set ON_ERROR_STOP on
BEGIN;
SELECT pg_advisory_xact_lock(20261130,5);
CREATE TABLE IF NOT EXISTS lab_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='002-commerce') AS apply_0 \gset
\if :apply_0
\ir 002-commerce.sql
INSERT INTO lab_schema_migrations(version) VALUES('002-commerce');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='003-pos') AS apply_1 \gset
\if :apply_1
\ir 003-pos.sql
INSERT INTO lab_schema_migrations(version) VALUES('003-pos');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='004-operator') AS apply_2 \gset
\if :apply_2
\ir 004-operator.sql
INSERT INTO lab_schema_migrations(version) VALUES('004-operator');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='005-management') AS apply_3 \gset
\if :apply_3
\ir 005-management.sql
INSERT INTO lab_schema_migrations(version) VALUES('005-management');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='006-stock') AS apply_4 \gset
\if :apply_4
\ir 006-stock.sql
INSERT INTO lab_schema_migrations(version) VALUES('006-stock');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='007-native-stock') AS apply_5 \gset
\if :apply_5
\ir 007-native-stock.sql
INSERT INTO lab_schema_migrations(version) VALUES('007-native-stock');
\endif
SELECT NOT EXISTS(SELECT 1 FROM lab_schema_migrations WHERE version='008-order-events') AS apply_6 \gset
\if :apply_6
\ir 008-order-events.sql
INSERT INTO lab_schema_migrations(version) VALUES('008-order-events');
\endif
ALTER TABLE lab_records VALIDATE CONSTRAINT lab_records_kind_check;
ALTER TABLE lab_records VALIDATE CONSTRAINT lab_stock_movement_shape;
COMMIT;

