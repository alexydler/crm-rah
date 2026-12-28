"""Estados, versión e historial de revisión de borradores de contenido.

Revision ID: 0007_revision_borradores
Revises: 0006_borradores_contenido
Create Date: 2026-12-28

Espejo de db/migrations/0007_revision_borradores{,_down}.sql.
"""
from typing import Sequence, Union

from alembic import op


revision: str = '0007_revision_borradores'
down_revision: Union[str, None] = '0006_borradores_contenido'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
ALTER TABLE borradores_contenido
    DROP CONSTRAINT borradores_contenido_estado_check,
    ADD CONSTRAINT borradores_contenido_estado_check
        CHECK (estado IN ('pendiente_aprobacion', 'requiere_cambios', 'aprobado')),
    ADD COLUMN version INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT borradores_contenido_version_check CHECK (version >= 1);

CREATE TABLE borrador_revisiones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL,
    borrador_id UUID NOT NULL,
    creado_por_membresia_id UUID NOT NULL,
    accion VARCHAR(24) NOT NULL,
    comentario TEXT,
    version INTEGER NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT borrador_revisiones_accion_check
        CHECK (accion IN ('aprobar', 'requerir_cambios', 'reenviar')),
    CONSTRAINT borrador_revisiones_comentario_check
        CHECK (
            (comentario IS NULL OR char_length(comentario) <= 2000)
            AND (
                accion <> 'requerir_cambios'
                OR (comentario IS NOT NULL AND comentario ~ '[^[:space:]]')
            )
        ),
    CONSTRAINT borrador_revisiones_version_check CHECK (version >= 2),
    CONSTRAINT uq_borrador_revisiones_org_borrador_version
        UNIQUE (organizacion_id, borrador_id, version),
    CONSTRAINT fk_borrador_revisiones_borrador_org
        FOREIGN KEY (organizacion_id, borrador_id)
        REFERENCES borradores_contenido (organizacion_id, id) ON DELETE CASCADE,
    CONSTRAINT fk_borrador_revisiones_creado_por_org
        FOREIGN KEY (organizacion_id, creado_por_membresia_id)
        REFERENCES membresias (organizacion_id, id)
);

ALTER TABLE borrador_revisiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE borrador_revisiones FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_borrador_revisiones ON borrador_revisiones
    AS PERMISSIVE FOR ALL
    TO PUBLIC
    USING (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid)
    WITH CHECK (organizacion_id = NULLIF(current_setting('app.organizacion_id', true), '')::uuid);

-- Retirar permisos por defecto, incluidos UPDATE y DELETE.
REVOKE ALL PRIVILEGES ON borrador_revisiones FROM PUBLIC, rah_app;
GRANT SELECT, INSERT ON borrador_revisiones TO rah_app;
    """)


def downgrade() -> None:
    op.execute("""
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
    """)
