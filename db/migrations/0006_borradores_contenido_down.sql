-- Reversión de la migración 0006: borra borradores_contenido y su política RLS.
BEGIN;
DROP TABLE IF EXISTS borradores_contenido;
DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0005_asesor_por_cartera');
COMMIT;
