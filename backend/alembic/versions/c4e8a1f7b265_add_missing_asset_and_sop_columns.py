"""Add columns missing from older databases (assets, sop_step_instances).

Additive and idempotent: only ADD COLUMN / CREATE INDEX ... IF NOT EXISTS.
Creates no tables and drops/alters nothing, so it is safe on a database that
was built from a different migration history.

Revision ID: c4e8a1f7b265
Revises: 1a93cfd66e76
Create Date: 2026-11-17
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'c4e8a1f7b265'
down_revision: Union[str, Sequence[str], None] = '1a93cfd66e76'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS tcp_port INTEGER")
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS circle_range_km DOUBLE PRECISION")
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS connection_status VARCHAR")
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS health_status VARCHAR")
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP WITH TIME ZONE")
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()")
    op.execute("CREATE INDEX IF NOT EXISTS ix_assets_tcp_port ON assets (tcp_port)")

    op.execute("ALTER TABLE sop_step_instances ADD COLUMN IF NOT EXISTS completed_by UUID")
    op.execute("CREATE INDEX IF NOT EXISTS ix_sop_step_instances_completed_by ON sop_step_instances (completed_by)")


def downgrade() -> None:
    # Intentionally a no-op: these columns may pre-date this migration on some
    # databases, so dropping them could destroy data this migration did not add.
    pass
