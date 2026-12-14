-- Reverso de 0003_marca_organizacion.sql
BEGIN;

DROP TABLE IF EXISTS marca_organizacion;

DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0002_rls_usuario_lectura');

COMMIT;
