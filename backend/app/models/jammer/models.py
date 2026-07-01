# """
# SQLAlchemy ORM models for EW Jammer platform.
# Designed for PostgreSQL with UUID primary keys, enums, timestamps and indexes.
# """

# from datetime import datetime
# import enum
# import uuid

# from sqlalchemy import (
#     Column,
#     String,
#     Integer,
#     Float,
#     Boolean,
#     DateTime,
#     ForeignKey,
#     Text,
#     Index,
# )
# from sqlalchemy.dialects.postgresql import UUID, ENUM
# from sqlalchemy.orm import relationship, declarative_base
# from sqlalchemy.sql import func

# Base = declarative_base()


# # ------------------------
# # Enums
# # ------------------------
# class SystemStatusEnum(str, enum.Enum):
#     ACTIVE = "ACTIVE"
#     STANDBY = "STANDBY"
#     OFFLINE = "OFFLINE"
#     EMERGENCY = "EMERGENCY"


# class HealthStatusEnum(str, enum.Enum):
#     OK = "OK"
#     WARNING = "WARNING"
#     ERROR = "ERROR"


# class ThreatLevelEnum(str, enum.Enum):
#     LOW = "LOW"
#     MEDIUM = "MEDIUM"
#     HIGH = "HIGH"
#     CRITICAL = "CRITICAL"


# class SeverityEnum(str, enum.Enum):
#     INFO = "INFO"
#     WARNING = "WARNING"
#     ERROR = "ERROR"
#     CRITICAL = "CRITICAL"


# # ------------------------
# # Models
# # ------------------------
# class JammerSystemStatus(Base):
#     __tablename__ = "jammer_system_status"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     system_name = Column(String(128), nullable=False, index=True)
#     system_status = Column(
#         ENUM(SystemStatusEnum, name="system_status_enum"), nullable=False, index=True
#     )
#     operation_mode = Column(String(64), nullable=True, index=True)
#     power_output_percent = Column(Float, nullable=True)
#     active_band = Column(String(32), nullable=True)
#     temperature = Column(Float, nullable=True)
#     uptime_seconds = Column(Integer, nullable=True)
#     emergency_state = Column(Boolean, nullable=False, default=False)
#     gps_status = Column(Boolean, nullable=True)
#     data_link_status = Column(Boolean, nullable=True)
#     last_heartbeat = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )
#     created_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False
#     )
#     updated_at = Column(
#         DateTime(timezone=True),
#         server_default=func.now(),
#         onupdate=func.now(),
#         nullable=False,
#     )

#     __table_args__ = (
#         Index("ix_jammer_system_status_last_heartbeat", "last_heartbeat"),
#     )


# class JammerFrequencyBand(Base):
#     __tablename__ = "jammer_frequency_bands"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     band_name = Column(String(32), nullable=False, unique=True, index=True)
#     min_frequency_mhz = Column(Float, nullable=False)
#     max_frequency_mhz = Column(Float, nullable=False)
#     current_power_percent = Column(Float, nullable=True)
#     signal_strength = Column(Float, nullable=True)
#     noise_level = Column(Float, nullable=True)
#     is_enabled = Column(Boolean, nullable=False, default=True, index=True)
#     last_updated = Column(
#         DateTime(timezone=True),
#         server_default=func.now(),
#         onupdate=func.now(),
#         nullable=False,
#     )

#     __table_args__ = (Index("ix_jammer_frequency_bands_band_name", "band_name"),)


# class JammerMode(Base):
#     __tablename__ = "jammer_modes"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     mode_name = Column(String(64), nullable=False, unique=True, index=True)
#     description = Column(Text, nullable=True)
#     is_active = Column(Boolean, nullable=False, default=False, index=True)
#     priority = Column(Integer, nullable=False, default=0)
#     attack_level = Column(Integer, nullable=False, default=0)
#     started_at = Column(DateTime(timezone=True), nullable=True)
#     updated_at = Column(
#         DateTime(timezone=True),
#         server_default=func.now(),
#         onupdate=func.now(),
#         nullable=False,
#     )


# class JammerSignalMetric(Base):
#     __tablename__ = "jammer_signal_metrics"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     total_interference = Column(Float, nullable=True)
#     noise_floor = Column(Float, nullable=True)
#     snr_degradation = Column(Float, nullable=True)
#     threat_suppression = Column(Float, nullable=True)
#     signal_quality = Column(Float, nullable=True)
#     jamming_efficiency = Column(Float, nullable=True)
#     recorded_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )

#     __table_args__ = (Index("ix_jammer_signal_metrics_recorded_at", "recorded_at"),)


# class JammerWaveformData(Base):
#     __tablename__ = "jammer_waveform_data"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     timestamp = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )
#     frequency_mhz = Column(Float, nullable=False, index=True)
#     amplitude = Column(Float, nullable=False)
#     noise_level = Column(Float, nullable=True)
#     interference_level = Column(Float, nullable=True)
#     signal_strength = Column(Float, nullable=True)
#     wave_type = Column(String(32), nullable=True)

#     __table_args__ = (
#         Index("ix_jammer_waveform_timestamp_freq", "timestamp", "frequency_mhz"),
#     )


# class JammerFFTSpectrum(Base):
#     __tablename__ = "jammer_fft_spectrum"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     timestamp = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )
#     frequency_mhz = Column(Float, nullable=False, index=True)
#     power_dbm = Column(Float, nullable=False)
#     peak_detected = Column(Boolean, nullable=False, default=False, index=True)
#     signal_type = Column(String(64), nullable=True)
#     threat_detected = Column(Boolean, nullable=False, default=False, index=True)

#     __table_args__ = (
#         Index("ix_jammer_fft_timestamp_freq", "timestamp", "frequency_mhz"),
#     )


# class JammerThreatTrack(Base):
#     __tablename__ = "jammer_threat_tracks"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     target_id = Column(String(64), nullable=False, index=True)
#     threat_type = Column(String(64), nullable=True)
#     azimuth = Column(Float, nullable=True)
#     elevation = Column(Float, nullable=True)
#     distance_km = Column(Float, nullable=True, index=True)
#     speed = Column(Float, nullable=True)
#     signal_frequency = Column(Float, nullable=True)
#     threat_level = Column(
#         ENUM(ThreatLevelEnum, name="threat_level_enum"), nullable=False, index=True
#     )
#     is_active = Column(Boolean, nullable=False, default=True, index=True)
#     detected_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )

#     __table_args__ = (Index("ix_jammer_threat_target_id", "target_id"),)


# class JammerSystemHealth(Base):
#     __tablename__ = "jammer_system_health"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     module_name = Column(String(128), nullable=False, index=True)
#     health_status = Column(
#         ENUM(HealthStatusEnum, name="health_status_enum"), nullable=False, index=True
#     )
#     temperature = Column(Float, nullable=True)
#     voltage = Column(Float, nullable=True)
#     current = Column(Float, nullable=True)
#     fan_speed = Column(Float, nullable=True)
#     health_score = Column(Float, nullable=True)
#     updated_at = Column(
#         DateTime(timezone=True),
#         server_default=func.now(),
#         onupdate=func.now(),
#         nullable=False,
#     )


# class JammerPowerControl(Base):
#     __tablename__ = "jammer_power_control"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     total_power = Column(Float, nullable=True)
#     rf_output_power = Column(Float, nullable=True)
#     battery_level = Column(Float, nullable=True)
#     cooling_load = Column(Float, nullable=True)
#     voltage_level = Column(Float, nullable=True)
#     current_load = Column(Float, nullable=True)
#     updated_at = Column(
#         DateTime(timezone=True),
#         server_default=func.now(),
#         onupdate=func.now(),
#         nullable=False,
#     )


# class JammerQuickActionLog(Base):
#     __tablename__ = "jammer_quick_actions_log"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     action_name = Column(String(64), nullable=False, index=True)
#     executed_by = Column(String(128), nullable=True)
#     action_status = Column(String(32), nullable=False)
#     remarks = Column(Text, nullable=True)
#     executed_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )


# class JammerAlert(Base):
#     __tablename__ = "jammer_alerts"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     alert_type = Column(String(64), nullable=False, index=True)
#     severity = Column(
#         ENUM(SeverityEnum, name="severity_enum"), nullable=False, index=True
#     )
#     message = Column(Text, nullable=False)
#     source_module = Column(String(128), nullable=True)
#     is_acknowledged = Column(Boolean, nullable=False, default=False, index=True)
#     created_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )


# class JammerOperatorSession(Base):
#     __tablename__ = "jammer_operator_sessions"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     operator_id = Column(String(64), nullable=False, index=True)
#     operator_name = Column(String(128), nullable=False)
#     role = Column(String(64), nullable=True)
#     login_time = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )
#     logout_time = Column(DateTime(timezone=True), nullable=True)
#     current_operation = Column(String(128), nullable=True)


# class JammerRFTarget(Base):
#     __tablename__ = "jammer_rf_targets"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     target_name = Column(String(128), nullable=True)
#     frequency = Column(Float, nullable=False, index=True)
#     signal_strength = Column(Float, nullable=True)
#     modulation = Column(String(64), nullable=True)
#     device_type = Column(String(64), nullable=True)
#     country_code = Column(String(8), nullable=True)
#     status = Column(String(32), nullable=True, index=True)
#     detected_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )


# class JammerSimulationData(Base):
#     __tablename__ = "jammer_simulation_data"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     scenario_name = Column(String(128), nullable=False, index=True)
#     target_count = Column(Integer, nullable=False, default=0)
#     signal_density = Column(Float, nullable=True)
#     jamming_level = Column(Float, nullable=True)
#     simulation_speed = Column(Float, nullable=True)
#     created_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )


# class JammerEventLog(Base):
#     __tablename__ = "jammer_event_logs"
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     event_type = Column(String(64), nullable=False, index=True)
#     event_source = Column(String(128), nullable=True)
#     event_message = Column(Text, nullable=False)
#     severity = Column(
#         ENUM(SeverityEnum, name="severity_enum"), nullable=False, index=True
#     )
#     created_at = Column(
#         DateTime(timezone=True), server_default=func.now(), nullable=False, index=True
#     )


# # End of models
