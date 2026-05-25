"""add radar_id and source to radar_tracks

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-05-19
"""
from alembic import op

revision = "b2c3d4e5f6a7"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE radar_tracks
            ADD COLUMN IF NOT EXISTS radar_id VARCHAR(16),
            ADD COLUMN IF NOT EXISTS source VARCHAR(32) NOT NULL DEFAULT 'simulator'
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS idx_radar_tracks_radar_id
            ON radar_tracks(radar_id)
    """)
    op.execute("""
        UPDATE radar_tracks SET radar_id = 'RADAR_1'
        WHERE radar_id IS NULL
          AND (track_id LIKE 'RADAR_1%' OR track_id LIKE 'R1_%' OR track_id LIKE 'SIM_R1%')
    """)
    op.execute("""
        UPDATE radar_tracks SET radar_id = 'RADAR_2'
        WHERE radar_id IS NULL
          AND (track_id LIKE 'RADAR_2%' OR track_id LIKE 'R2_%' OR track_id LIKE 'SIM_R2%')
    """)
    op.execute("""
        UPDATE radar_tracks SET radar_id = 'RADAR_3'
        WHERE radar_id IS NULL
          AND (track_id LIKE 'RADAR_3%' OR track_id LIKE 'R3_%' OR track_id LIKE 'SIM_R3%')
    """)
    op.execute("""
        UPDATE radar_tracks SET radar_id = 'RADAR_4'
        WHERE radar_id IS NULL
          AND (track_id LIKE 'RADAR_4%' OR track_id LIKE 'R4_%' OR track_id LIKE 'SIM_R4%')
    """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_radar_tracks_radar_id")
    op.execute("ALTER TABLE radar_tracks DROP COLUMN IF EXISTS source")
    op.execute("ALTER TABLE radar_tracks DROP COLUMN IF EXISTS radar_id")
