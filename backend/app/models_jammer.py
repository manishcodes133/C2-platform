"""
models_jammer.py - SQLAlchemy ORM models for the Jammer EW Control System.
Tables prefixed jammer_ew_ to avoid collision with existing jammer_profiles.
"""

from sqlalchemy import (
    BigInteger, Boolean, Column, Float, Integer, String, Text,
    TIMESTAMP, UniqueConstraint,
)
from sqlalchemy.sql import func
from app.database import Base


class JammerSystemStatus(Base):
    __tablename__ = "jammer_ew_system_status"
    id = Column(Integer, primary_key=True, autoincrement=True)
    system_status = Column(String(64), nullable=False, default="OPERATIONAL")
    jammer_status = Column(String(64), nullable=False, default="ACTIVE")
    power_output = Column(Float, nullable=False, default=0.0)
    system_temp = Column(Float, nullable=False, default=0.0)
    uptime_seconds = Column(BigInteger, nullable=False, default=0)
    gps_status = Column(String(32), nullable=False, default="LOCKED")
    data_link_status = Column(String(32), nullable=False, default="ONLINE")
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerFrequencyBand(Base):
    __tablename__ = "jammer_ew_frequency_bands"
    __table_args__ = (UniqueConstraint("band_name", name="uq_jammer_ew_band_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True)
    band_name = Column(String(32), nullable=False)
    min_frequency = Column(Float, nullable=False)
    max_frequency = Column(Float, nullable=False)
    power_percentage = Column(Float, nullable=False, default=0.0)
    is_enabled = Column(Boolean, nullable=False, default=False)
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerMode(Base):
    __tablename__ = "jammer_ew_modes"
    __table_args__ = (UniqueConstraint("mode_name", name="uq_jammer_ew_mode_name"),)
    id = Column(Integer, primary_key=True, autoincrement=True)
    mode_name = Column(String(64), nullable=False)
    description = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=False)
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerSignalMetrics(Base):
    __tablename__ = "jammer_ew_signal_metrics"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    total_interference = Column(Float, nullable=False, default=0.0)
    noise_floor = Column(Float, nullable=False, default=0.0)
    snr_degradation = Column(Float, nullable=False, default=0.0)
    threat_suppression = Column(Float, nullable=False, default=0.0)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class JammerConfiguration(Base):
    __tablename__ = "jammer_ew_configuration"
    id = Column(Integer, primary_key=True, autoincrement=True)
    frequency_hopping = Column(Boolean, nullable=False, default=False)
    hop_rate = Column(Float, nullable=False, default=100.0)
    dwell_time = Column(Float, nullable=False, default=10.0)
    amplitude = Column(Float, nullable=False, default=75.0)
    modulation = Column(String(32), nullable=False, default="FM")
    polarization = Column(String(32), nullable=False, default="LINEAR")
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerSystemHealth(Base):
    __tablename__ = "jammer_ew_system_health"
    __table_args__ = (UniqueConstraint("module_name", name="uq_jammer_ew_health_module"),)
    id = Column(Integer, primary_key=True, autoincrement=True)
    module_name = Column(String(64), nullable=False)
    health_status = Column(String(16), nullable=False, default="OK")
    temperature = Column(Float, nullable=True)
    voltage = Column(Float, nullable=True)
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerLog(Base):
    __tablename__ = "jammer_ew_logs"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    event_type = Column(String(64), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(16), nullable=False, default="INFO")
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


__all__ = [
    "JammerSystemStatus",
    "JammerFrequencyBand",
    "JammerMode",
    "JammerSignalMetrics",
    "JammerConfiguration",
    "JammerSystemHealth",
    "JammerLog",
]