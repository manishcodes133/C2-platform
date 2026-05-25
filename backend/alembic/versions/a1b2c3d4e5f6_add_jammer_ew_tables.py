"""add jammer ew tables

Revision ID: a1b2c3d4e5f6
Revises:
Create Date: 2026-05-14 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "a1b2c3d4e5f6"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "jammer_ew_system_status",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("system_status", sa.String(64), nullable=False, server_default="OPERATIONAL"),
        sa.Column("jammer_status", sa.String(64), nullable=False, server_default="ACTIVE"),
        sa.Column("power_output", sa.Float(), nullable=False, server_default="0"),
        sa.Column("system_temp", sa.Float(), nullable=False, server_default="0"),
        sa.Column("uptime_seconds", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("gps_status", sa.String(32), nullable=False, server_default="LOCKED"),
        sa.Column("data_link_status", sa.String(32), nullable=False, server_default="ONLINE"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "jammer_ew_frequency_bands",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("band_name", sa.String(32), nullable=False),
        sa.Column("min_frequency", sa.Float(), nullable=False),
        sa.Column("max_frequency", sa.Float(), nullable=False),
        sa.Column("power_percentage", sa.Float(), nullable=False, server_default="0"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("band_name", name="uq_jammer_ew_band_name"),
    )

    op.create_table(
        "jammer_ew_modes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("mode_name", sa.String(64), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("mode_name", name="uq_jammer_ew_mode_name"),
    )

    op.create_table(
        "jammer_ew_signal_metrics",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("total_interference", sa.Float(), nullable=False, server_default="0"),
        sa.Column("noise_floor", sa.Float(), nullable=False, server_default="0"),
        sa.Column("snr_degradation", sa.Float(), nullable=False, server_default="0"),
        sa.Column("threat_suppression", sa.Float(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "jammer_ew_configuration",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("frequency_hopping", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("hop_rate", sa.Float(), nullable=False, server_default="100"),
        sa.Column("dwell_time", sa.Float(), nullable=False, server_default="10"),
        sa.Column("amplitude", sa.Float(), nullable=False, server_default="75"),
        sa.Column("modulation", sa.String(32), nullable=False, server_default="FM"),
        sa.Column("polarization", sa.String(32), nullable=False, server_default="LINEAR"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    op.create_table(
        "jammer_ew_system_health",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("module_name", sa.String(64), nullable=False),
        sa.Column("health_status", sa.String(16), nullable=False, server_default="OK"),
        sa.Column("temperature", sa.Float(), nullable=True),
        sa.Column("voltage", sa.Float(), nullable=True),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("module_name", name="uq_jammer_ew_health_module"),
    )

    op.create_table(
        "jammer_ew_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("severity", sa.String(16), nullable=False, server_default="INFO"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("jammer_ew_logs")
    op.drop_table("jammer_ew_system_health")
    op.drop_table("jammer_ew_configuration")
    op.drop_table("jammer_ew_signal_metrics")
    op.drop_table("jammer_ew_modes")
    op.drop_table("jammer_ew_frequency_bands")
    op.drop_table("jammer_ew_system_status")
