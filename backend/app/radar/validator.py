"""
Radar Message Validator
Validates and normalizes incoming radar track packets.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

# ── Validation errors ─────────────────────────────────────────────────────────


class ValidationError(Exception):
    """Raised when a radar packet fails validation."""

    def __init__(self, field: str, reason: str):
        self.field = field
        self.reason = reason
        super().__init__(f"[{field}] {reason}")


# ── Field rules ───────────────────────────────────────────────────────────────

_TRACK_ID_RE = re.compile(r"^[A-Za-z0-9_\-]{1,64}$")

REQUIRED_FIELDS = ("track_id", "timestamp", "lat", "lon")

FIELD_RANGES: dict[str, tuple[float, float]] = {
    "lat": (-90.0, 90.0),
    "lon": (-180.0, 180.0),
    "altitude": (-500.0, 60_000.0),
    "speed": (0.0, 3_000.0),  # m/s — Mach ~3 max
    "heading": (0.0, 360.001),  # allow exactly 360.0 (floating point edge case)
    "signal_strength": (-150.0, 10.0),  # allow 0 and small positive (some simulators)
}


def _parse_timestamp(raw: Any) -> datetime:
    """Parse ISO-8601 string or epoch float → UTC datetime."""
    if isinstance(raw, (int, float)):
        return datetime.fromtimestamp(raw, tz=timezone.utc)
    if isinstance(raw, datetime):
        return (
            raw.astimezone(timezone.utc)
            if raw.tzinfo
            else raw.replace(tzinfo=timezone.utc)
        )
    if isinstance(raw, str):
        raw = raw.strip()
        # Try ISO-8601 with/without Z
        for fmt in (
            "%Y-%m-%dT%H:%M:%SZ",
            "%Y-%m-%dT%H:%M:%S.%fZ",
            "%Y-%m-%dT%H:%M:%S%z",
            "%Y-%m-%dT%H:%M:%S.%f%z",
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%dT%H:%M:%S.%f",
        ):
            try:
                dt = datetime.strptime(raw, fmt)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.astimezone(timezone.utc)
            except ValueError:
                continue
    raise ValidationError("timestamp", f"Cannot parse timestamp: {raw!r}")


def validate(raw: dict[str, Any]) -> dict[str, Any]:
    """
    Validate and normalize a raw radar packet dict.

    Returns a clean, normalized dict ready for the queue.
    Raises ValidationError on any failure.
    """
    # ── 1. Required fields ────────────────────────────────────────────────────
    for field in REQUIRED_FIELDS:
        if field not in raw or raw[field] is None or raw[field] == "":
            raise ValidationError(field, "required field missing or null")

    # ── 2. track_id format ────────────────────────────────────────────────────
    track_id = str(raw["track_id"]).strip()
    if not _TRACK_ID_RE.match(track_id):
        raise ValidationError("track_id", f"invalid format: {track_id!r}")

    # ── 3. Timestamp → UTC datetime ───────────────────────────────────────────
    timestamp_dt = _parse_timestamp(raw["timestamp"])

    # ── 4. Numeric range checks ───────────────────────────────────────────────
    numeric_fields = {
        "lat": float,
        "lon": float,
        "altitude": float,
        "speed": float,
        "heading": float,
        "signal_strength": float,
    }
    cleaned: dict[str, Any] = {}
    for field, cast in numeric_fields.items():
        if field not in raw or raw[field] is None:
            if field in ("lat", "lon"):
                raise ValidationError(field, "required numeric field missing")
            cleaned[field] = None
            continue
        try:
            val = cast(raw[field])
        except (TypeError, ValueError):
            raise ValidationError(
                field, f"cannot cast to {cast.__name__}: {raw[field]!r}"
            )

        if field in FIELD_RANGES:
            lo, hi = FIELD_RANGES[field]
            if not (lo <= val <= hi):
                raise ValidationError(field, f"value {val} out of range [{lo}, {hi}]")
        cleaned[field] = round(val, 6) if field in ("lat", "lon") else round(val, 3)

    # ── 5. Optional string fields ─────────────────────────────────────────────
    cleaned["track_id"] = track_id
    cleaned["timestamp"] = timestamp_dt.isoformat()
    cleaned["status"] = str(raw.get("status", "TRACKED")).upper()
    cleaned["drone_type"] = str(raw.get("drone_type", "UNKNOWN")).upper()

    # ── 6. Pass-through extra fields (DOA, RF, confidence, etc.) ─────────────
    # These are not validated but must survive for downstream consumers
    _PASSTHROUGH = (
        "doa",
        "doa_delta",
        "frequency",
        "freq_mhz",
        "bandwidth_mhz",
        "power_dbm",
        "snr_db",
        "confidence",
        "signal_type",
        "range_m",
        "distance_m",
        "radar_id",
        "radar_id_tag",
        "threat_level",
        "source",
        "source_addr",
        "source_port",
        "received_at",
        "ingest_ns",
    )
    for field in _PASSTHROUGH:
        if field in raw and raw[field] is not None:
            cleaned[field] = raw[field]

    return cleaned
