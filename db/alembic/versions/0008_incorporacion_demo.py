"""Alta e invitaciones de un solo uso para el CRM DEMO local."""
from pathlib import Path

from alembic import op

revision = '0008_incorporacion_demo'
down_revision = '0007_revision_borradores'
branch_labels = None
depends_on = None


def _ddl(nombre: str) -> str:
    archivo = Path(__file__).resolve().parents[2] / 'migrations' / f'{nombre}.sql'
    return archivo.read_text(encoding='utf-8').split('-- Inicio DDL Alembic', 1)[1].split('-- Fin DDL Alembic', 1)[0]


def upgrade() -> None:
    op.execute(_ddl(revision))


def downgrade() -> None:
    op.execute(_ddl(f'{revision}_down'))
