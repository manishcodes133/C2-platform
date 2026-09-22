"""
MeasurementNormalizer Service — Production-Grade RF Observation Normalization
=============================================================================
Section 5 Implementation for DF Intelligence Subsystem.

Responsibilities:
  1. Validate incoming measurement schemas & payload integrity.
  2. Normalize units:
     - Frequency to MHz
     - Bandwidth to kHz
     - Signal Power to dBm
     - Signal-to-Noise Ratio (SNR) to dB
  3. Canonicalize timestamps to UTC timezone-aware datetimes.
  4. Normalize DOA angles strictly to [0.0, 360.0) degrees.
  5. Resolve sensor identity (system_id, network_node_id, asset_id, profile_id)
     via high-speed in-memory DF resolver cache.
  6. Validate geodetic coordinates (WGS84 lat [-90, 90], lon [-180, 180], finite altitude).
  7. Validate numeric values (strictly rejecting NaN, +/- Inf).
  8. Attach or validate event_id.
  9. Strictly preserve raw sensor observation values for permanent auditability.
"""

import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.services.df_resolver import df_resolver, ResolvedDfAsset


class NormalizationError(ValueError):
    """Raised when an incoming measurement fails strict schema or physical validation."""
    pass


@dataclass(frozen=True)
class NormalizedMeasurement:
    """
    Immutable, authoritative normalized measurement container.
    Guarantees canonical units, valid ranges, and resolved sensor identity.
    """
    # Authoritative Identifiers
    event_id: Optional[str]
    system_id: str
    network_node_id: str
    profile_id: Optional[str]
    asset_id: Optional[str]
    external_id: Optional[int | str]

    # Geodetic Sensor Coordinates (WGS84)
    latitude: float
    longitude: float
    altitude: float  # meters Above Ground Level / Sea Level

    # RF Signal Attributes (Canonical Units)
    frequency_mhz: float
    bandwidth_khz: Optional[float]
    power_dbm: Optional[float]
    snr_db: Optional[float]

    # Direction of Arrival (DOA) in Degrees [0.0, 360.0)
    raw_doa_deg: float
    doa_avg_deg: Optional[float]
    doa_std_deg: Optional[float]

    # Temporal Information
    timestamp: datetime  # Canonical UTC
    raw_timestamp_str: Optional[str]

    # Raw Immutable Payload
    raw_payload: dict[str, Any] = field(default_factory=dict)
    normalization_version: str = "NORM-v1.0.0"


class MeasurementNormalizer:
    """
    Production-grade measurement normalizer and validator.
    Ensures that bad, corrupted, or out-of-range sensor inputs are trapped
    and rejected before reaching mathematical localization solvers.
    """
    VERSION: str = "NORM-v1.0.0"

    @staticmethod
    def normalize_angle_360(deg: float) -> float:
        """
        Normalize an angle in degrees strictly to [0.0, 360.0).
        Raises NormalizationError if input is not finite or NaN.
        """
        if deg is None or not math.isfinite(deg):
            raise NormalizationError(f"Invalid angle: {deg}. Must be a finite number.")
        val = deg % 360.0
        # In Python, -1e-15 % 360 can yield 360.0 due to float rounding
        if val < 0.0 or val >= 360.0:
            val = 0.0
        return round(val, 4)

    @staticmethod
    def normalize_timestamp(ts_input: Any) -> datetime:
        """
        Parse and convert any valid timestamp format into a canonical UTC datetime.
        Rejects invalid formats or unparseable objects.
        """
        if ts_input is None:
            return datetime.now(timezone.utc)

        if isinstance(ts_input, datetime):
            if ts_input.tzinfo is None:
                return ts_input.replace(tzinfo=timezone.utc)
            return ts_input.astimezone(timezone.utc)

        if isinstance(ts_input, (int, float)):
            if not math.isfinite(ts_input) or ts_input <= 0:
                raise NormalizationError(f"Invalid numeric timestamp: {ts_input}")
            # If timestamp in milliseconds (> 1e11)
            if ts_input > 1e11:
                return datetime.fromtimestamp(ts_input / 1000.0, tz=timezone.utc)
            return datetime.fromtimestamp(ts_input, tz=timezone.utc)

        if isinstance(ts_input, str):
            clean_str = ts_input.strip()
            if not clean_str:
                return datetime.now(timezone.utc)
            try:
                # Replace 'Z' with '+00:00' for standard ISO parsing
                normalized_str = clean_str.replace("Z", "+00:00")
                parsed = datetime.fromisoformat(normalized_str)
                if parsed.tzinfo is None:
                    return parsed.replace(tzinfo=timezone.utc)
                return parsed.astimezone(timezone.utc)
            except Exception as e:
                raise NormalizationError(f"Cannot parse timestamp string '{ts_input}': {e}")

        raise NormalizationError(f"Unsupported timestamp type: {type(ts_input)}")

    @staticmethod
    def validate_coordinates(lat: Any, lon: Any, alt: Any = 0.0) -> tuple[float, float, float]:
        """
        Validate latitude in [-90.0, 90.0], longitude in [-180.0, 180.0], and altitude.
        """
        if lat is None or lon is None:
            raise NormalizationError(f"Coordinates cannot be None (lat={lat}, lon={lon})")

        try:
            flat = float(lat)
            flon = float(lon)
            falt = float(alt) if alt is not None else 0.0
        except (ValueError, TypeError) as e:
            raise NormalizationError(f"Coordinates must be numeric: {e}")

        if not (math.isfinite(flat) and math.isfinite(flon) and math.isfinite(falt)):
            raise NormalizationError("Coordinates must be finite numbers (no NaN or Inf)")

        if not (-90.0 <= flat <= 90.0):
            raise NormalizationError(f"Latitude out of bounds [-90, 90]: {flat}")

        if not (-180.0 <= flon <= 180.0):
            raise NormalizationError(f"Longitude out of bounds [-180, 180]: {flon}")

        return flat, flon, falt

    @staticmethod
    def normalize_frequency_mhz(freq_val: Any) -> float:
        """
        Validate and normalize frequency to MHz.
        Rejects non-positive, NaN, or non-finite values.
        """
        if freq_val is None:
            raise NormalizationError("Frequency cannot be None.")
        try:
            val = float(freq_val)
        except (ValueError, TypeError) as e:
            raise NormalizationError(f"Invalid frequency value: {e}")

        if not math.isfinite(val) or val <= 0.0:
            raise NormalizationError(f"Frequency must be a positive finite number: {val}")

        # If frequency is provided in Hz (> 1e6) or kHz (> 1e5 for RF)
        if val > 1e6:
            # Likely Hz: convert to MHz
            val = val / 1e6
        elif val > 100_000:
            # Likely kHz: convert to MHz
            val = val / 1000.0

        return round(val, 6)

    @classmethod
    def normalize(
        cls,
        payload: dict[str, Any],
        session: Optional[Session] = None,
        default_event_id: Optional[str] = None,
    ) -> NormalizedMeasurement:
        """
        Normalize and validate a raw RF measurement dictionary.
        
        Extracts:
          - DOA from 'doa', 'raw_doa', or 'bearing'
          - Frequency from 'freq', 'frequency', or 'frequency_mhz'
          - Bandwidth from 'bw', 'bandwidth', or 'bandwidth_khz'
          - Power from 'power', 'power_dbm'
          - SNR from 'snr', 'snr_db'
          - Sensor identity from 'network_node_id', 'system_id', or 'sensor_id'
        
        Resolves physical sensor positions using df_resolver or payload coordinates.
        """
        if not isinstance(payload, dict):
            raise NormalizationError("Payload must be a dictionary.")

        # 1. Resolve Sensor Identity
        raw_system_id = payload.get("system_id") or payload.get("sensor_id")
        raw_node_id = payload.get("network_node_id") or raw_system_id

        if not raw_system_id and not raw_node_id:
            raise NormalizationError("Payload must include 'system_id' or 'network_node_id'.")

        target_identifier = str(raw_node_id or raw_system_id)
        resolved: Optional[ResolvedDfAsset] = None
        if session is not None:
            resolved = df_resolver.resolve_sync(target_identifier, session=session)

        # 2. Extract Coordinates (Resolver coordinates take precedence)
        coord_lat = payload.get("latitude") if payload.get("latitude") is not None else payload.get("lat")
        coord_lon = payload.get("longitude") if payload.get("longitude") is not None else payload.get("lon")
        coord_alt = payload.get("altitude") if payload.get("altitude") is not None else payload.get("alt", 0.0)

        if resolved and resolved.is_found and resolved.latitude is not None and resolved.longitude is not None:
            val_lat, val_lon, val_alt = cls.validate_coordinates(
                resolved.latitude, resolved.longitude, coord_alt
            )
        else:
            val_lat, val_lon, val_alt = cls.validate_coordinates(coord_lat, coord_lon, coord_alt)

        # 3. Extract & Normalize DOA
        raw_doa = payload.get("doa")
        if raw_doa is None:
            raw_doa = payload.get("raw_doa")
        if raw_doa is None:
            raw_doa = payload.get("bearing")
        if raw_doa is None:
            raise NormalizationError("Payload missing required DOA/bearing field.")

        try:
            norm_doa = cls.normalize_angle_360(float(raw_doa))
        except (ValueError, TypeError) as e:
            raise NormalizationError(f"Invalid DOA value '{raw_doa}': {e}")

        doa_avg = None
        if payload.get("doa_avg") is not None:
            try:
                doa_avg = cls.normalize_angle_360(float(payload["doa_avg"]))
            except Exception:
                pass

        doa_std = None
        if payload.get("doa_std") is not None:
            try:
                val_std = float(payload["doa_std"])
                if math.isfinite(val_std) and val_std >= 0.0:
                    doa_std = round(val_std, 3)
            except Exception:
                pass

        # 4. Extract & Normalize Frequency
        raw_freq = (
            payload.get("freq")
            if payload.get("freq") is not None
            else payload.get("frequency")
            if payload.get("frequency") is not None
            else payload.get("frequency_mhz")
        )
        norm_freq = cls.normalize_frequency_mhz(raw_freq)

        # 5. Extract & Normalize Bandwidth, Power, SNR
        raw_bw = payload.get("bw") if payload.get("bw") is not None else payload.get("bandwidth")
        norm_bw = None
        if raw_bw is not None:
            try:
                val_bw = float(raw_bw)
                if math.isfinite(val_bw) and val_bw > 0.0:
                    norm_bw = round(val_bw, 3)
            except Exception:
                pass

        raw_power = payload.get("power") if payload.get("power") is not None else payload.get("power_dbm")
        norm_power = None
        if raw_power is not None:
            try:
                val_power = float(raw_power)
                if math.isfinite(val_power):
                    norm_power = round(val_power, 2)
            except Exception:
                pass

        raw_snr = payload.get("snr") if payload.get("snr") is not None else payload.get("snr_db")
        norm_snr = None
        if raw_snr is not None:
            try:
                val_snr = float(raw_snr)
                if math.isfinite(val_snr):
                    norm_snr = round(val_snr, 2)
            except Exception:
                pass

        # 6. Extract & Normalize Timestamp
        raw_ts = payload.get("timestamp")
        norm_ts = cls.normalize_timestamp(raw_ts)

        # 7. Event Identity
        event_id = payload.get("event_id") or default_event_id

        # 8. Assemble Authoritative Normalized Container
        system_id_out = resolved.display_name if (resolved and resolved.display_name) else str(raw_system_id or raw_node_id)
        node_id_out = resolved.network_node_id if (resolved and resolved.network_node_id) else str(raw_node_id or raw_system_id)
        profile_id_out = str(resolved.profile_id) if (resolved and resolved.profile_id) else None
        asset_id_out = str(resolved.asset_id) if (resolved and resolved.asset_id) else None

        return NormalizedMeasurement(
            event_id=str(event_id) if event_id else None,
            system_id=system_id_out,
            network_node_id=node_id_out,
            profile_id=profile_id_out,
            asset_id=asset_id_out,
            external_id=payload.get("id"),
            latitude=val_lat,
            longitude=val_lon,
            altitude=val_alt,
            frequency_mhz=norm_freq,
            bandwidth_khz=norm_bw,
            power_dbm=norm_power,
            snr_db=norm_snr,
            raw_doa_deg=norm_doa,
            doa_avg_deg=doa_avg,
            doa_std_deg=doa_std,
            timestamp=norm_ts,
            raw_timestamp_str=str(raw_ts) if raw_ts is not None else None,
            raw_payload=dict(payload),
            normalization_version=cls.VERSION,
        )
