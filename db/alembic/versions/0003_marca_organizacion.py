"""Marca de organización: identidad visual por agencia con RLS

Revision ID: 0003_marca_organizacion
Revises: 0002_rls_usuario_lectura
Create Date: 2026-12-14

Espejo de db/migrations/0003_marca_organizacion.sql; mantener ambos en sincronía.
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0003_marca_organizacion'
down_revision: Union[str, None] = '0002_rls_usuario_lectura'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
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
    """)

    # Backfill: una fila de marca por organización existente, con su nombre comercial.
    op.execute("""
        INSERT INTO marca_organizacion (organizacion_id, nombre_publico)
        SELECT id, nombre_comercial FROM organizaciones
        ON CONFLICT (organizacion_id) DO NOTHING;
    """)

    op.execute("""
        ALTER TABLE marca_organizacion ENABLE ROW LEVEL SECURITY;
        ALTER TABLE marca_organizacion FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS tenant_isolation_marca_organizacion ON marca_organizacion;
        CREATE POLICY tenant_isolation_marca_organizacion ON marca_organizacion
            AS PERMISSIVE FOR ALL
            TO PUBLIC
            USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
            WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
    """)

    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'rah_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON marca_organizacion TO rah_app;
            END IF;
        END $$;
    """)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS marca_organizacion;")
