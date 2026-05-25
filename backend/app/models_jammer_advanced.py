"""
models_jammer_advanced.py
=========================
Extended SQLAlchemy ORM models for the Jammer EW Control System.
Covers: devices, targets, commands, analytics, recordings, heatmap.
"""

import json
from sqlalchemy import (
    BigInteger, Boolean, Column, Float, Integer, String, Text,
    TIMESTAMP, UniqueConstraint,
)
from sqlalchemy.sql import func
from app.database import Base


class JammerDevice(Base):
    __tablename__ = "jammer_devices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    device_id = Column(String(32), nullable=False, unique=True)
    name = Column(String(64), nullable=False)
    status = Column(String(32), nullable=False, default="ONLINE")          # ONLINE | OFFLINE | DEGRADED
    sync_status = Column(String(32), nullable=False, default="SYNCED")     # SYNCED | SYNCING | LOST
    rf_load = Column(Float, nullable=False, default=0.0)
    latency_ms = Column(Float, nullable=False, default=0.0)
    telemetry_quality = Column(Float, nullable=False, default=100.0)
    active_bands = Column(Text, nullable=True)                              # JSON array string
    shared_targets = Column(Integer, nullable=False, default=0)
    coverage_overlap = Column(Float, nullable=False, default=0.0)
    position_x = Column(Float, nullable=True)
    position_y = Column(Float, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    def get_active_bands(self) -> list:
        try:
            return json.loads(self.active_bands or "[]")
        except Exception:
            return []


class JammerTarget(Base):
    __tablename__ = "jammer_targets"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    target_id = Column(String(32), nullable=False)
    threat_class = Column(String(16), nullable=False, default="UNKNOWN")   # HOSTILE | FRIENDLY | UNKNOWN
    threat_level = Column(String(16), nullable=False, default="LOW")       # LOW | MEDIUM | HIGH | CRITICAL
    frequency = Column(String(32), nullable=True)
    signal_strength = Column(Float, nullable=True)                         # dBm
    distance_km = Column(Float, nullable=True)
    azimuth = Column(Float, nullable=True)                                  # degrees
    velocity_kmh = Column(Float, nullable=True)
    protocol = Column(String(64), nullable=True)
    engagement_status = Column(String(32), nullable=False, default="IDLE") # LOCKED | TRACKING | JAMMING | ESCAPED | DESTROYED | IDLE
    auto_track = Column(Boolean, nullable=False, default=False)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())


class JammerCommand(Base):
    __tablename__ = "jammer_commands"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    command = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="QUEUED")          # SUCCESS | FAILED | EXECUTING | WARNING | QUEUED
    operator = Column(String(64), nullable=True)
    result = Column(Text, nullable=True)
    priority = Column(String(16), nullable=False, default="MEDIUM")        # CRITICAL | HIGH | MEDIUM | LOW
    category = Column(String(32), nullable=True)
    duration_ms = Column(Integer, nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    executed_at = Column(TIMESTAMP(timezone=True), nullable=True)


class JammerAnalytics(Base):
    __tablename__ = "jammer_analytics"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    threats_detected = Column(Integer, nullable=False, default=0)
    threats_neutralized = Column(Integer, nullable=False, default=0)
    jam_success_rate = Column(Float, nullable=False, default=0.0)
    rf_suppression_pct = Column(Float, nullable=False, default=0.0)
    active_engagements = Column(Integer, nullable=False, default=0)
    avg_response_time_s = Column(Float, nullable=False, default=0.0)
    ew_efficiency_pct = Column(Float, nullable=False, default=0.0)
    sigint_score = Column(Float, nullable=False, default=0.0)
    rf_occupancy_pct = Column(Float, nullable=False, default=0.0)
    threat_density = Column(Float, nullable=False, default=0.0)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class JammerRecording(Base):
    __tablename__ = "jammer_recordings"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_name = Column(String(128), nullable=False)
    duration_seconds = Column(Integer, nullable=False, default=0)
    file_size_mb = Column(Float, nullable=False, default=0.0)
    frequencies = Column(Text, nullable=True)                              # JSON array string
    event_count = Column(Integer, nullable=False, default=0)
    status = Column(String(32), nullable=False, default="RECORDING")       # RECORDING | COMPLETE | CORRUPTED
    started_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    ended_at = Column(TIMESTAMP(timezone=True), nullable=True)

    def get_frequencies(self) -> list:
        try:
            return json.loads(self.frequencies or "[]")
        except Exception:
            return []


class JammerHeatmap(Base):
    __tablename__ = "jammer_heatmap"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    frequency_mhz = Column(Float, nullable=False)
    intensity = Column(Float, nullable=False, default=0.0)                 # 0.0 – 1.0
    label = Column(String(64), nullable=True)
    x_norm = Column(Float, nullable=False, default=0.0)                    # 0.0 – 1.0 normalized position
    y_norm = Column(Float, nullable=False, default=0.0)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


__all__ = [
    "JammerDevice",
    "JammerTarget",
    "JammerCommand",
    "JammerAnalytics",
    "JammerRecording",
    "JammerHeatmap",
]
