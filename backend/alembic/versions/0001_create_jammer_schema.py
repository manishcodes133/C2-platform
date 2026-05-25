"""create jammer schema
Revision ID: 0001_create_jammer_schema
Revises:
Create Date: 2026-05-19 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "0001_create_jammer_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    # Enums
    op.execute(
        "CREATE TYPE system_status_enum AS ENUM ('ACTIVE','STANDBY','OFFLINE','EMERGENCY')"
    )
    op.execute("CREATE TYPE health_status_enum AS ENUM ('OK','WARNING','ERROR')")
    op.execute(
        "CREATE TYPE threat_level_enum AS ENUM ('LOW','MEDIUM','HIGH','CRITICAL')"
    )
    op.execute(
        "CREATE TYPE severity_enum AS ENUM ('INFO','WARNING','ERROR','CRITICAL')"
    )

    # Tables
    op.create_table(
        "jammer_system_status",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("system_name", sa.String(128), nullable=False),
        sa.Column(
            "system_status",
            sa.Enum(
                "ACTIVE", "STANDBY", "OFFLINE", "EMERGENCY", name="system_status_enum"
            ),
            nullable=False,
        ),
        sa.Column("operation_mode", sa.String(64)),
        sa.Column("power_output_percent", sa.Float()),
        sa.Column("active_band", sa.String(32)),
        sa.Column("temperature", sa.Float()),
        sa.Column("uptime_seconds", sa.Integer()),
        sa.Column(
            "emergency_state",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("gps_status", sa.Boolean()),
        sa.Column("data_link_status", sa.Boolean()),
        sa.Column(
            "last_heartbeat",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_index(
        "ix_jammer_system_status_last_heartbeat",
        "jammer_system_status",
        ["last_heartbeat"],
    )

    op.create_table(
        "jammer_frequency_bands",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("band_name", sa.String(32), nullable=False),
        sa.Column("min_frequency_mhz", sa.Float(), nullable=False),
        sa.Column("max_frequency_mhz", sa.Float(), nullable=False),
        sa.Column("current_power_percent", sa.Float()),
        sa.Column("signal_strength", sa.Float()),
        sa.Column("noise_level", sa.Float()),
        sa.Column(
            "is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "last_updated", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )
    op.create_index(
        "ix_jammer_frequency_bands_band_name", "jammer_frequency_bands", ["band_name"]
    )

    op.create_table(
        "jammer_modes",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("mode_name", sa.String(64), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("attack_level", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_signal_metrics",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("total_interference", sa.Float()),
        sa.Column("noise_floor", sa.Float()),
        sa.Column("snr_degradation", sa.Float()),
        sa.Column("threat_suppression", sa.Float()),
        sa.Column("signal_quality", sa.Float()),
        sa.Column("jamming_efficiency", sa.Float()),
        sa.Column(
            "recorded_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )
    op.create_index(
        "ix_jammer_signal_metrics_recorded_at", "jammer_signal_metrics", ["recorded_at"]
    )

    op.create_table(
        "jammer_waveform_data",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "timestamp", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
        sa.Column("frequency_mhz", sa.Float(), nullable=False),
        sa.Column("amplitude", sa.Float(), nullable=False),
        sa.Column("noise_level", sa.Float()),
        sa.Column("interference_level", sa.Float()),
        sa.Column("signal_strength", sa.Float()),
        sa.Column("wave_type", sa.String(32)),
    )
    op.create_index(
        "ix_jammer_waveform_timestamp_freq",
        "jammer_waveform_data",
        ["timestamp", "frequency_mhz"],
    )

    op.create_table(
        "jammer_fft_spectrum",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "timestamp", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
        sa.Column("frequency_mhz", sa.Float(), nullable=False),
        sa.Column("power_dbm", sa.Float(), nullable=False),
        sa.Column(
            "peak_detected",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("signal_type", sa.String(64)),
        sa.Column(
            "threat_detected",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.create_index(
        "ix_jammer_fft_timestamp_freq",
        "jammer_fft_spectrum",
        ["timestamp", "frequency_mhz"],
    )

    op.create_table(
        "jammer_threat_tracks",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("target_id", sa.String(64), nullable=False),
        sa.Column("threat_type", sa.String(64)),
        sa.Column("azimuth", sa.Float()),
        sa.Column("elevation", sa.Float()),
        sa.Column("distance_km", sa.Float()),
        sa.Column("speed", sa.Float()),
        sa.Column("signal_frequency", sa.Float()),
        sa.Column(
            "threat_level",
            sa.Enum("LOW", "MEDIUM", "HIGH", "CRITICAL", name="threat_level_enum"),
            nullable=False,
        ),
        sa.Column(
            "is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "detected_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )
    op.create_index("ix_jammer_threat_target_id", "jammer_threat_tracks", ["target_id"])

    op.create_table(
        "jammer_system_health",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("module_name", sa.String(128), nullable=False),
        sa.Column(
            "health_status",
            sa.Enum("OK", "WARNING", "ERROR", name="health_status_enum"),
            nullable=False,
        ),
        sa.Column("temperature", sa.Float()),
        sa.Column("voltage", sa.Float()),
        sa.Column("current", sa.Float()),
        sa.Column("fan_speed", sa.Float()),
        sa.Column("health_score", sa.Float()),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_power_control",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("total_power", sa.Float()),
        sa.Column("rf_output_power", sa.Float()),
        sa.Column("battery_level", sa.Float()),
        sa.Column("cooling_load", sa.Float()),
        sa.Column("voltage_level", sa.Float()),
        sa.Column("current_load", sa.Float()),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_quick_actions_log",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("action_name", sa.String(64), nullable=False),
        sa.Column("executed_by", sa.String(128)),
        sa.Column("action_status", sa.String(32), nullable=False),
        sa.Column("remarks", sa.Text()),
        sa.Column(
            "executed_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_alerts",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("alert_type", sa.String(64), nullable=False),
        sa.Column(
            "severity",
            sa.Enum("INFO", "WARNING", "ERROR", "CRITICAL", name="severity_enum"),
            nullable=False,
        ),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("source_module", sa.String(128)),
        sa.Column(
            "is_acknowledged",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_operator_sessions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("operator_id", sa.String(64), nullable=False),
        sa.Column("operator_name", sa.String(128), nullable=False),
        sa.Column("role", sa.String(64)),
        sa.Column(
            "login_time", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
        sa.Column("logout_time", sa.DateTime(timezone=True)),
        sa.Column("current_operation", sa.String(128)),
    )

    op.create_table(
        "jammer_rf_targets",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("target_name", sa.String(128)),
        sa.Column("frequency", sa.Float(), nullable=False),
        sa.Column("signal_strength", sa.Float()),
        sa.Column("modulation", sa.String(64)),
        sa.Column("device_type", sa.String(64)),
        sa.Column("country_code", sa.String(8)),
        sa.Column("status", sa.String(32)),
        sa.Column(
            "detected_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_simulation_data",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("scenario_name", sa.String(128), nullable=False),
        sa.Column("target_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("signal_density", sa.Float()),
        sa.Column("jamming_level", sa.Float()),
        sa.Column("simulation_speed", sa.Float()),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )

    op.create_table(
        "jammer_event_logs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("event_source", sa.String(128)),
        sa.Column("event_message", sa.Text(), nullable=False),
        sa.Column(
            "severity",
            sa.Enum("INFO", "WARNING", "ERROR", "CRITICAL", name="severity_enum"),
            nullable=False,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")
        ),
    )


def downgrade():
    op.drop_table("jammer_event_logs")
    op.drop_table("jammer_simulation_data")
    op.drop_table("jammer_rf_targets")
    op.drop_table("jammer_operator_sessions")
    op.drop_table("jammer_alerts")
    op.drop_table("jammer_quick_actions_log")
    op.drop_table("jammer_power_control")
    op.drop_table("jammer_system_health")
    op.drop_table("jammer_threat_tracks")
    op.drop_table("jammer_fft_spectrum")
    op.drop_table("jammer_waveform_data")
    op.drop_table("jammer_signal_metrics")
    op.drop_table("jammer_modes")
    op.drop_table("jammer_frequency_bands")
    op.drop_table("jammer_system_status")
    op.execute("DROP TYPE IF EXISTS system_status_enum")
    op.execute("DROP TYPE IF EXISTS health_status_enum")
    op.execute("DROP TYPE IF EXISTS threat_level_enum")
    op.execute("DROP TYPE IF EXISTS severity_enum")
