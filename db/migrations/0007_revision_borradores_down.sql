-- Reversión de 0007: solo se permite si los borradores siguen sin revisiones.
BEGIN;

-- Estos ALTER toman bloqueos exclusivos hasta el fin de la transacción.
-- La comprobación debe ver todos los tenants; no se expone a otras sesiones.
ALTER TABLE borradores_contenido DISABLE ROW LEVEL SECURITY;
ALTER TABLE borrador_revisiones DISABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM borrador_revisiones)
        OR EXISTS (
            SELECT 1 FROM borradores_contenido
            WHERE estado <> 'pendiente_aprobacion' OR version > 1
        )
    THEN
        RAISE EXCEPTION 'No se puede revertir 0007_revision_borradores: hay historial o borradores con estado o versión revisados';
    END IF;
END $$;

DROP TABLE borrador_revisiones;

ALTER TABLE borradores_contenido
    DROP CONSTRAINT borradores_contenido_estado_check,
    ADD CONSTRAINT borradores_contenido_estado_check
        CHECK (estado IN ('pendiente_aprobacion')),
    DROP COLUMN version,
    ENABLE ROW LEVEL SECURITY;

DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0006_borradores_contenido');

COMMIT;
