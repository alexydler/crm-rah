"""Asesor por cartera: inmuebles.asignado_membresia_id con FK compuesta por organización

Revision ID: 0005_asesor_por_cartera
Revises: 0004_auditoria_eventos
Create Date: 2026-12-14

Espejo de db/migrations/0005_asesor_por_cartera.sql; mantener ambos en sincronía.
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0005_asesor_por_cartera'
down_revision: Union[str, None] = '0004_auditoria_eventos'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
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
    """)


def downgrade() -> None:
    op.execute("""
        DROP INDEX IF EXISTS idx_inmuebles_org_asignado;
        ALTER TABLE inmuebles DROP CONSTRAINT IF EXISTS fk_inmuebles_asignado_org;
        ALTER TABLE inmuebles DROP COLUMN IF EXISTS asignado_membresia_id;
        ALTER TABLE membresias DROP CONSTRAINT IF EXISTS uq_membresias_org_id;
    """)
