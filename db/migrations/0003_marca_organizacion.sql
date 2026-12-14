-- ============================================================================
-- CRM RAH VZLA · Migración 0003: marca_organizacion (identidad visual)
-- Contrato: docs/CONTRATO_API_V2_PROPUESTO.md, sección «Marca de agencia».
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS marca_organizacion (
    organizacion_id UUID PRIMARY KEY REFERENCES organizaciones(id) ON DELETE CASCADE,
    nombre_publico VARCHAR(160) NOT NULL,
    logo_asset_id UUID,
    color_primario VARCHAR(7) NOT NULL DEFAULT '#1B6C80'
        CHECK (color_primario ~ '^#[0-9A-Fa-f]{6}$'),
    color_secundario VARCHAR(7) NOT NULL DEFAULT '#FFFFFF'
        CHECK (color_secundario ~ '^#[0-9A-Fa-f]{6}$'),
    whatsapp_comercial VARCHAR(30),
    pie_publicaciones VARCHAR(200) NOT NULL DEFAULT 'Información sujeta a verificación',
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Backfill: una fila de marca por organización existente, con su nombre comercial.
INSERT INTO marca_organizacion (organizacion_id, nombre_publico)
SELECT id, nombre_comercial FROM organizaciones
ON CONFLICT (organizacion_id) DO NOTHING;

-- RLS por organización, mismo patrón que el resto de tablas privadas (0001).
ALTER TABLE marca_organizacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE marca_organizacion FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_marca_organizacion ON marca_organizacion;
CREATE POLICY tenant_isolation_marca_organizacion ON marca_organizacion
    AS PERMISSIVE FOR ALL
    TO PUBLIC
    USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
    WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);

-- Permisos para el rol de aplicación si ya existe (0001 fijó default privileges,
-- pero se concede explícito por si la migración corre con otro rol).
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'rah_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON marca_organizacion TO rah_app;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS alembic_version (
    version_num VARCHAR(32) NOT NULL,
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);
DELETE FROM alembic_version;
INSERT INTO alembic_version (version_num) VALUES ('0003_marca_organizacion');

COMMIT;
