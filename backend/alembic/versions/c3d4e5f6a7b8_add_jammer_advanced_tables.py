"""add jammer advanced tables — targets, commands, analytics, recordings, heatmap

Revision ID: c3d4e5f6a7b8
Revises: a1b2c3d4e5f6
Create Date: 2026-05-21 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa

revision = "c3d4e5f6a7b8"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── jammer_devices ────────────────────────────────────────────────────────
    op.create_table(
        "jammer_devices",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="ONLINE"),
        sa.Column("sync_status", sa.String(32), nullable=False, server_default="SYNCED"),
        sa.Column("rf_load", sa.Float(), nullable=False, server_default="0"),
        sa.Column("latency_ms", sa.Float(), nullable=False, server_default="0"),
        sa.Column("telemetry_quality", sa.Float(), nullable=False, server_default="100"),
        sa.Column("active_bands", sa.Text(), nullable=True),  # JSON array
        sa.Column("shared_targets", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("coverage_overlap", sa.Float(), nullable=False, server_default="0"),
        sa.Column("position_x", sa.Float(), nullable=True),
        sa.Column("position_y", sa.Float(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    # ── jammer_targets ────────────────────────────────────────────────────────
    op.create_table(
        "jammer_targets",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("target_id", sa.String(32), nullable=False),
        sa.Column("threat_class", sa.String(16), nullable=False, server_default="UNKNOWN"),
        sa.Column("threat_level", sa.String(16), nullable=False, server_default="LOW"),
        sa.Column("frequency", sa.String(32), nullable=True),
        sa.Column("signal_strength", sa.Float(), nullable=True),
        sa.Column("distance_km", sa.Float(), nullable=True),
        sa.Column("azimuth", sa.Float(), nullable=True),
        sa.Column("velocity_kmh", sa.Float(), nullable=True),
        sa.Column("protocol", sa.String(64), nullable=True),
        sa.Column("engagement_status", sa.String(32), nullable=False, server_default="IDLE"),
        sa.Column("auto_track", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    # ── jammer_commands ───────────────────────────────────────────────────────
    op.create_table(
        "jammer_commands",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("command", sa.Text(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="QUEUED"),
        sa.Column("operator", sa.String(64), nullable=True),
        sa.Column("result", sa.Text(), nullable=True),
        sa.Column("priority", sa.String(16), nullable=False, server_default="MEDIUM"),
        sa.Column("category", sa.String(32), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("executed_at", sa.TIMESTAMP(timezone=True), nullable=True),
    )

    # ── jammer_analytics ─────────────────────────────────────────────────────
    op.create_table(
        "jammer_analytics",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("threats_detected", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("threats_neutralized", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("jam_success_rate", sa.Float(), nullable=False, server_default="0"),
        sa.Column("rf_suppression_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("active_engagements", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("avg_response_time_s", sa.Float(), nullable=False, server_default="0"),
        sa.Column("ew_efficiency_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("sigint_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("rf_occupancy_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("threat_density", sa.Float(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    # ── jammer_recordings ────────────────────────────────────────────────────
    op.create_table(
        "jammer_recordings",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("session_name", sa.String(128), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("file_size_mb", sa.Float(), nullable=False, server_default="0"),
        sa.Column("frequencies", sa.Text(), nullable=True),  # JSON array
        sa.Column("event_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False, server_default="RECORDING"),
        sa.Column("started_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("ended_at", sa.TIMESTAMP(timezone=True), nullable=True),
    )

    # ── jammer_heatmap ────────────────────────────────────────────────────────
    op.create_table(
        "jammer_heatmap",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("frequency_mhz", sa.Float(), nullable=False),
        sa.Column("intensity", sa.Float(), nullable=False, server_default="0"),
        sa.Column("label", sa.String(64), nullable=True),
        sa.Column("x_norm", sa.Float(), nullable=False, server_default="0"),
        sa.Column("y_norm", sa.Float(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    # ── jammer_system_health (extended) ──────────────────────────────────────
    # Already exists from a1b2c3d4e5f6 — add cpu_usage and dsp_load columns
    op.add_column("jammer_ew_system_health",
        sa.Column("cpu_usage", sa.Float(), nullable=True))
    op.add_column("jammer_ew_system_health",
        sa.Column("dsp_load", sa.Float(), nullable=True))
    op.add_column("jammer_ew_system_health",
        sa.Column("packets_per_sec", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("jammer_ew_system_health", "packets_per_sec")
    op.drop_column("jammer_ew_system_health", "dsp_load")
    op.drop_column("jammer_ew_system_health", "cpu_usage")
    op.drop_table("jammer_heatmap")
    op.drop_table("jammer_recordings")
    op.drop_table("jammer_analytics")
    op.drop_table("jammer_commands")
    op.drop_table("jammer_targets")
    op.drop_table("jammer_devices")
