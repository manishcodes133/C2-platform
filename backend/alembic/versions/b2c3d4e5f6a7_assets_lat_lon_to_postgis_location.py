"""assets: replace lat/lon floats with PostGIS location Geography

Replaces the lat (double precision) and lon (double precision) columns on
the assets table with a single location (geography(Point,4326)) column.

This migration is idempotent — the IF EXISTS / IF NOT EXISTS guards make it
safe to apply to a database that is already partially or fully migrated.

NOTE: migrate_to_postgis.py already applied these changes to the live
database. This file records the change in Alembic history for future
deployments and documentation purposes.

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-06-01 00:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "b2c3d4e5f6a7"
down_revision: Union[str, Sequence[str], None] = "a1b2c3d4e5f6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Add PostGIS geography column
    op.execute("""
        ALTER TABLE assets
        ADD COLUMN IF NOT EXISTS location geography(Point,4326)
    """)

    # 2. Populate from lat/lon if both columns still exist
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='assets' AND column_name='lat'
            ) AND EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_name='assets' AND column_name='lon'
            ) THEN
                UPDATE assets
                SET location = ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography
                WHERE lat IS NOT NULL AND lon IS NOT NULL AND location IS NULL;

                ALTER TABLE assets DROP COLUMN IF EXISTS lat;
                ALTER TABLE assets DROP COLUMN IF EXISTS lon;
            END IF;
        END $$;
    """)


def downgrade() -> None:
    # Restore lat/lon from location, drop location
    op.execute("""
        ALTER TABLE assets ADD COLUMN IF NOT EXISTS lat double precision;
        ALTER TABLE assets ADD COLUMN IF NOT EXISTS lon double precision;
    """)
    op.execute("""
        UPDATE assets
        SET lat = ST_Y(location::geometry),
            lon = ST_X(location::geometry)
        WHERE location IS NOT NULL;
    """)
    op.execute("ALTER TABLE assets DROP COLUMN IF EXISTS location")
