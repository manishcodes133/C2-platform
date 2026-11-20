"""Add assets.apu_range_factor (APU Factor: multiplies the DF range for the target position).

Additive and idempotent.

Revision ID: d7f2b9c31a84
Revises: c4e8a1f7b265
Create Date: 2026-11-20
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'd7f2b9c31a84'
down_revision: Union[str, Sequence[str], None] = 'c4e8a1f7b265'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("ALTER TABLE assets ADD COLUMN IF NOT EXISTS apu_range_factor DOUBLE PRECISION")


def downgrade() -> None:
    op.execute("ALTER TABLE assets DROP COLUMN IF EXISTS apu_range_factor")
