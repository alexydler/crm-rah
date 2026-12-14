-- Reverso de 0005_asesor_por_cartera.sql
BEGIN;

DROP INDEX IF EXISTS idx_inmuebles_org_asignado;
ALTER TABLE inmuebles DROP CONSTRAINT IF EXISTS fk_inmuebles_asignado_org;
ALTER TABLE inmuebles DROP COLUMN IF EXISTS asignado_membresia_id;
ALTER TABLE membresias DROP CONSTRAINT IF EXISTS uq_membresias_org_id;

DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0004_auditoria_eventos');

COMMIT;
