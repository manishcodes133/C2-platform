"""add signal analyzer connection fields

Revision ID: xxxx_add_signal_analyzer_connection_fields
Revises: 9ed9c8c894a6
Create Date: 2026-05-28

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "sbc123"
down_revision: Union[str, Sequence[str], None] = "9ed9c8c894a6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assets",
        sa.Column("ip_address", sa.String(), nullable=True),
    )
    op.add_column(
        "assets",
        sa.Column("port", sa.Integer(), nullable=True),
    )
    op.add_column(
        "assets",
        sa.Column("operator_id", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("assets", "operator_id")
    op.drop_column("assets", "port")
    op.drop_column("assets", "ip_address")

