-- ============================================================================
-- CRM RAH VZLA · Migración 0004: auditoria_eventos (auditoría persistente)
-- Registra acciones sensibles por organización, sin tokens ni datos personales:
-- solo identificadores (sub, membresía, objetivo) y la acción.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS auditoria_eventos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    usuario_sub VARCHAR(120) NOT NULL,
    membresia_id UUID,
    accion VARCHAR(60) NOT NULL,
    objetivo_id UUID,
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auditoria_org_creado
    ON auditoria_eventos (organizacion_id, creado_en DESC);

ALTER TABLE auditoria_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria_eventos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_auditoria_eventos ON auditoria_eventos;
CREATE POLICY tenant_isolation_auditoria_eventos ON auditoria_eventos
    AS PERMISSIVE FOR ALL
    TO PUBLIC
    USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
    WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);

-- La aplicación solo inserta y lee auditoría: nunca la actualiza ni la borra.
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'rah_app') THEN
        REVOKE UPDATE, DELETE ON auditoria_eventos FROM rah_app;
        GRANT SELECT, INSERT ON auditoria_eventos TO rah_app;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);
DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0004_auditoria_eventos');

COMMIT;
