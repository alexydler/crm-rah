"""Borradores de contenido ligados a un inmueble (MCP de lectura y borradores)

Revision ID: 0006_borradores_contenido
Revises: 0005_asesor_por_cartera
Create Date: 2026-12-28

Espejo de db/migrations/0006_borradores_contenido.sql; mantener ambos en sincronía.
Nacen en pendiente_aprobacion; nada se aprueba, programa ni publica en esta fase.
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0006_borradores_contenido'
down_revision: Union[str, None] = '0005_asesor_por_cartera'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
CREATE TABLE IF NOT EXISTS borradores_contenido (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    inmueble_id UUID NOT NULL,
    creado_por_membresia_id UUID NOT NULL,
    canal VARCHAR(24) NOT NULL DEFAULT 'instagram' CHECK (canal IN ('instagram')),
    formato VARCHAR(24) NOT NULL DEFAULT 'reel'
        CHECK (formato IN ('reel', 'carrusel', 'historia', 'post')),
    titulo VARCHAR(180) NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    guion TEXT NOT NULL DEFAULT '',
    hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
    estado VARCHAR(30) NOT NULL DEFAULT 'pendiente_aprobacion'
        CHECK (estado IN ('pendiente_aprobacion')),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_borradores_org_id UNIQUE (organizacion_id, id),
    CONSTRAINT fk_borradores_inmueble_org
        FOREIGN KEY (organizacion_id, inmueble_id)
        REFERENCES inmuebles (organizacion_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_borradores_creado_por_org
        FOREIGN KEY (organizacion_id, creado_por_membresia_id)
        REFERENCES membresias (organizacion_id, id)
);

CREATE INDEX IF NOT EXISTS idx_borradores_org_estado
    ON borradores_contenido (organizacion_id, estado, creado_en DESC);

ALTER TABLE borradores_contenido ENABLE ROW LEVEL SECURITY;
ALTER TABLE borradores_contenido FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_borradores_contenido ON borradores_contenido;
CREATE POLICY tenant_isolation_borradores_contenido ON borradores_contenido
    AS PERMISSIVE FOR ALL
    TO PUBLIC
    USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
    WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS borradores_contenido")
