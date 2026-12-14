-- ============================================================================
-- CRM RAH VZLA · Migración 0005: asesor por cartera
-- inmuebles.asignado_membresia_id con FK compuesta: la membresía asignada
-- tiene que ser de la misma organización que el inmueble.
-- ============================================================================

BEGIN;

-- Destino de la FK compuesta (organizacion_id, asignado_membresia_id).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_membresias_org_id') THEN
        ALTER TABLE membresias ADD CONSTRAINT uq_membresias_org_id UNIQUE (organizacion_id, id);
    END IF;
END $$;

ALTER TABLE inmuebles ADD COLUMN IF NOT EXISTS asignado_membresia_id UUID;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_inmuebles_asignado_org') THEN
        ALTER TABLE inmuebles
            ADD CONSTRAINT fk_inmuebles_asignado_org
            FOREIGN KEY (organizacion_id, asignado_membresia_id)
            REFERENCES membresias (organizacion_id, id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_inmuebles_org_asignado
    ON inmuebles (organizacion_id, asignado_membresia_id)
    WHERE asignado_membresia_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);
DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0005_asesor_por_cartera');

COMMIT;
