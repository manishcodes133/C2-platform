from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, Field


class TimestampMixin(BaseModel):
    created_at: Optional[datetime]
    updated_at: Optional[datetime]


# System status
class JammerSystemStatusRead(BaseModel):
    id: UUID
    system_name: str
    system_status: str
    operation_mode: Optional[str]
    power_output_percent: Optional[float]
    active_band: Optional[str]
    temperature: Optional[float]
    uptime_seconds: Optional[int]
    emergency_state: bool
    gps_status: Optional[bool]
    data_link_status: Optional[bool]
    last_heartbeat: Optional[datetime]
    created_at: Optional[datetime]
    updated_at: Optional[datetime]

    class Config:
        orm_mode = True


# Frequency band
class JammerFrequencyBandRead(BaseModel):
    id: UUID
    band_name: str
    min_frequency_mhz: float
    max_frequency_mhz: float
    current_power_percent: Optional[float]
    signal_strength: Optional[float]
    noise_level: Optional[float]
    is_enabled: bool
    last_updated: Optional[datetime]

    class Config:
        orm_mode = True


# Mode
class JammerModeRead(BaseModel):
    id: UUID
    mode_name: str
    description: Optional[str]
    is_active: bool
    priority: int
    attack_level: int
    started_at: Optional[datetime]
    updated_at: Optional[datetime]

    class Config:
        orm_mode = True


# Waveform / FFT / Threat simplified reads
class JammerWaveformRead(BaseModel):
    id: UUID
    timestamp: datetime
    frequency_mhz: float
    amplitude: float
    noise_level: Optional[float]
    interference_level: Optional[float]
    signal_strength: Optional[float]

    class Config:
        orm_mode = True


class JammerFFTSpectrumRead(BaseModel):
    id: UUID
    timestamp: datetime
    frequency_mhz: float
    power_dbm: float
    peak_detected: bool
    threat_detected: bool

    class Config:
        orm_mode = True


class JammerThreatTrackRead(BaseModel):
    id: UUID
    target_id: str
    threat_type: Optional[str]
    azimuth: Optional[float]
    elevation: Optional[float]
    distance_km: Optional[float]
    speed: Optional[float]
    signal_frequency: Optional[float]
    threat_level: str
    is_active: bool
    detected_at: datetime

    class Config:
        orm_mode = True


# Simple alert
class JammerAlertRead(BaseModel):
    id: UUID
    alert_type: str
    severity: str
    message: str
    source_module: Optional[str]
    is_acknowledged: bool
    created_at: datetime

    class Config:
        orm_mode = True
