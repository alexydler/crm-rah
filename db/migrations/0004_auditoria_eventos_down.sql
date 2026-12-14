-- Reverso de 0004_auditoria_eventos.sql
BEGIN;

DROP TABLE IF EXISTS auditoria_eventos;

DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0003_marca_organizacion');

COMMIT;
