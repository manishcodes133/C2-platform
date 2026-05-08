"""add vehicle_profiles table

Revision ID: a1b2c3d4e5f6
Revises: f887f241e5c6
Create Date: 2026-05-07 00:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = 'f887f241e5c6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'vehicle_profiles',
        sa.Column('id',             sa.UUID(),          nullable=False),
        sa.Column('asset_id',       sa.UUID(),          nullable=False),
        sa.Column('vehicle_number', sa.String(50),      nullable=False),
        sa.Column('vehicle_type',   sa.String(50),      nullable=True),
        sa.Column('manufacturer',   sa.String(100),     nullable=True),
        sa.Column('model',          sa.String(100),     nullable=True),
        sa.Column('fuel_type',      sa.String(50),      nullable=True),
        sa.Column('crew_capacity',  sa.Integer(),       nullable=True),
        sa.Column('max_speed',      sa.Float(),         nullable=True),
        sa.Column('imei_number',    sa.String(30),      nullable=True),
        sa.Column('sim_number',     sa.String(30),      nullable=True),
        sa.Column('status',         sa.String(20),      nullable=True, server_default='ACTIVE'),
        sa.Column('created_at',     sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.Column('updated_at',     sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['asset_id'], ['assets.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('asset_id',       name='uq_vehicle_profiles_asset_id'),
        sa.UniqueConstraint('vehicle_number', name='uq_vehicle_profiles_vehicle_number'),
    )
    op.create_index('ix_vehicle_profiles_asset_id', 'vehicle_profiles', ['asset_id'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_vehicle_profiles_asset_id', table_name='vehicle_profiles')
    op.drop_table('vehicle_profiles')
