"""fix device_code unique constraint on assets

Replaces the partial unique index (WHERE device_code IS NOT NULL) with a
proper UNIQUE constraint so that ON CONFLICT (device_code) works correctly.

PostgreSQL requires a full unique constraint or a non-partial unique index
for ON CONFLICT column-list syntax. A partial index does NOT qualify.

Revision ID: a1b2c3d4e5f6
Revises: 72a5331106cc
Create Date: 2026-06-01 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, Sequence[str], None] = "72a5331106cc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── 1. Remove duplicate device_code rows (keep the oldest by created_at) ──
    # This is a safety step — if duplicates exist the UNIQUE constraint will fail.
    op.execute("""
        DELETE FROM assets
        WHERE id IN (
            SELECT id FROM (
                SELECT id,
                       ROW_NUMBER() OVER (
                           PARTITION BY device_code
                           ORDER BY created_at ASC NULLS LAST
                       ) AS rn
                FROM assets
                WHERE device_code IS NOT NULL
            ) ranked
            WHERE rn > 1
        )
    """)

    # ── 2. Drop the old partial unique index ──────────────────────────────────
    # The partial index (WHERE device_code IS NOT NULL) cannot be used by
    # ON CONFLICT (device_code) — PostgreSQL requires a full constraint.
    op.execute("""
        DROP INDEX IF EXISTS idx_assets_device_code
    """)

    # ── 3. Add a proper UNIQUE constraint ─────────────────────────────────────
    # nullable=True is fine — UNIQUE constraints in PostgreSQL allow multiple
    # NULL values (NULLs are never considered equal to each other).
    op.create_unique_constraint(
        "uq_assets_device_code",
        "assets",
        ["device_code"],
    )


def downgrade() -> None:
    # Remove the full unique constraint
    op.drop_constraint("uq_assets_device_code", "assets", type_="unique")

    # Restore the original partial unique index
    op.create_index(
        "idx_assets_device_code",
        "assets",
        ["device_code"],
        unique=True,
        postgresql_where=sa.text("device_code IS NOT NULL"),
    )
