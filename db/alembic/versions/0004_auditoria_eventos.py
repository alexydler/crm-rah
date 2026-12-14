"""Auditoría persistente: tabla auditoria_eventos con RLS por organización

Revision ID: 0004_auditoria_eventos
Revises: 0003_marca_organizacion
Create Date: 2026-12-14

Espejo de db/migrations/0004_auditoria_eventos.sql; mantener ambos en sincronía.
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0004_auditoria_eventos'
down_revision: Union[str, None] = '0003_marca_organizacion'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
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
    """)

    op.execute("""
        ALTER TABLE auditoria_eventos ENABLE ROW LEVEL SECURITY;
        ALTER TABLE auditoria_eventos FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS tenant_isolation_auditoria_eventos ON auditoria_eventos;
        CREATE POLICY tenant_isolation_auditoria_eventos ON auditoria_eventos
            AS PERMISSIVE FOR ALL
            TO PUBLIC
            USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
            WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
    """)

    # La aplicación solo inserta y lee auditoría: nunca la actualiza ni la borra.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'rah_app') THEN
                REVOKE UPDATE, DELETE ON auditoria_eventos FROM rah_app;
                GRANT SELECT, INSERT ON auditoria_eventos TO rah_app;
            END IF;
        END $$;
    """)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS auditoria_eventos;")
