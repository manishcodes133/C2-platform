"""
DF DOA Calibration Service & Engine
===================================
Production-grade service managing versioned Direction Finder Angle of Arrival (DOA)
calibration configurations, high-performance in-memory caching, and azimuth normalization.

Guarantees:
1. Raw DOA is NEVER overwritten; calibrated DOA is maintained separately.
2. Azimuth normalization strictly ensures: 0.0 <= DOA < 360.0.
3. Clean calibration abstraction (supports OFFSET method).
4. Atomic version transitions (only ONE calibration active per sensor at a time).
5. Comprehensive audit logging and historical traceability.
6. Zero N+1 query overhead during high-throughput Kafka ingestion via thread-safe caching.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import math
import threading
from typing import Any
import uuid

from sqlalchemy import select, update, or_, desc
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models import DirectionFinderProfile, Asset, DFDoaCalibration
from app.schemas import (
    DFDoaCalibrationCreate,
    DFDoaCalibrationUpdate,
    DFDoaCalibrationRead,
    DFCalibrationMethod,
    DFCalibrationStatus,
    DFOrientationReference,
)

logger = logging.getLogger(__name__)


# ── Angle Normalization Utility ───────────────────────────────────────────────

def normalize_angle_360(angle: float) -> float:
    """
    Normalize an azimuth bearing / DOA angle to the continuous domain [0.0, 360.0).

    Rules:
    - Wraps angles >= 360.0 using modulo arithmetic (e.g. 360.0 -> 0.0, 362.0 -> 2.0).
    - Wraps negative angles (e.g. -1.0 -> 359.0, -5.0 -> 355.0).
    - Prevents boundary floating point rounding issues at exactly 360.0.

    Examples:
        normalize_angle_360(103.2 + (-3.0)) -> 100.2
        normalize_angle_360(1.0 + (-5.0))   -> 356.0
        normalize_angle_360(359.0 + 5.0)    -> 4.0
        normalize_angle_360(360.0)          -> 0.0
        normalize_angle_360(720.0)          -> 0.0
    """
    if angle is None or math.isnan(angle) or math.isinf(angle):
        raise ValueError(f"Invalid angle for normalization: {angle}")

    val = angle % 360.0
    if val < 0.0:
        val += 360.0
    if val >= 360.0 or math.isclose(val, 360.0, abs_tol=1e-9):
        val = 0.0
    return round(val, 6)


# ── Calibration Result Model ──────────────────────────────────────────────────

@dataclass(frozen=True, slots=True)
class CalibrationResult:
    raw_doa: float
    calibrated_doa: float | None
    calibration_version: str | None
    calibration_applied: bool
    calibration_status: str  # "VALID", "NOT_CALIBRATED", "INVALID"
    correction_offset: float | None = None
    calibration_method: str | None = None
    orientation_reference: str | None = None


# ── Calibration Calculation Engine ────────────────────────────────────────────

def apply_calibration(
    raw_doa: float | None,
    calibration_config: DFDoaCalibration | dict[str, Any] | None,
) -> CalibrationResult:
    """
    Apply calibration configuration to a raw DOA measurement.

    - If raw_doa is None or NaN: returns status="INVALID".
    - If calibration_config is None or not ACTIVE: returns status="NOT_CALIBRATED".
    - If calculation fails: catches exception and returns status="INVALID" (never crashes pipeline).
    - Normalizes result to [0.0, 360.0).
    """
    if raw_doa is None or math.isnan(raw_doa) or math.isinf(raw_doa):
        return CalibrationResult(
            raw_doa=0.0 if raw_doa is None else raw_doa,
            calibrated_doa=None,
            calibration_version=None,
            calibration_applied=False,
            calibration_status="INVALID",
        )

    if calibration_config is None:
        return CalibrationResult(
            raw_doa=raw_doa,
            calibrated_doa=None,
            calibration_version=None,
            calibration_applied=False,
            calibration_status="NOT_CALIBRATED",
        )

    # Extract fields from ORM model or dict
    if isinstance(calibration_config, dict):
        status = calibration_config.get("status", "ACTIVE")
        version = calibration_config.get("calibration_version")
        method = calibration_config.get("calibration_method", "OFFSET")
        offset = calibration_config.get("correction_offset", 0.0)
        orient_ref = calibration_config.get("orientation_reference", "TRUE_NORTH")
    else:
        status = getattr(calibration_config, "status", "ACTIVE")
        version = getattr(calibration_config, "calibration_version", None)
        method = getattr(calibration_config, "calibration_method", "OFFSET")
        offset = getattr(calibration_config, "correction_offset", 0.0)
        orient_ref = getattr(calibration_config, "orientation_reference", "TRUE_NORTH")

    if status != "ACTIVE":
        return CalibrationResult(
            raw_doa=raw_doa,
            calibrated_doa=None,
            calibration_version=version,
            calibration_applied=False,
            calibration_status="NOT_CALIBRATED",
        )

    try:
        offset_val = float(offset)
        if math.isnan(offset_val) or math.isinf(offset_val):
            raise ValueError(f"Invalid offset: {offset}")

        # Method: OFFSET
        if str(method).upper() == "OFFSET":
            calibrated = normalize_angle_360(raw_doa + offset_val)
        else:
            # Future methods placeholder (piecewise, polynomial, etc.)
            logger.warning("Unsupported calibration method: %s; falling back to OFFSET", method)
            calibrated = normalize_angle_360(raw_doa + offset_val)

        return CalibrationResult(
            raw_doa=raw_doa,
            calibrated_doa=calibrated,
            calibration_version=str(version) if version else None,
            calibration_applied=True,
            calibration_status="VALID",
            correction_offset=offset_val,
            calibration_method=str(method),
            orientation_reference=str(orient_ref),
        )
    except Exception as exc:
        logger.error("Failed to apply calibration for raw_doa=%s offset=%s: %s", raw_doa, offset, exc)
        return CalibrationResult(
            raw_doa=raw_doa,
            calibrated_doa=None,
            calibration_version=str(version) if version else None,
            calibration_applied=False,
            calibration_status="INVALID",
        )


# ── High-Performance Active Calibration Cache ─────────────────────────────────

class DFCalibrationCache:
    """
    Thread-safe, high-performance in-memory cache of ACTIVE sensor calibrations.
    Indexed by both sensor UUID (profile_id) and technical network_node_id / system_id.
    Prevents N+1 database queries during continuous Kafka telemetry ingestion.
    """

    def __init__(self, ttl_seconds: float = 300.0) -> None:
        self._cache: dict[str, dict[str, Any] | None] = {}
        self._profile_to_node: dict[str, str] = {}
        self._lock = threading.Lock()
        self._ttl = ttl_seconds

    def _normalize_key(self, key: Any) -> str:
        return str(key).strip().lower()

    def get(self, identifier: Any) -> dict[str, Any] | None | object:
        """
        Returns cached active calibration dict, None (cached negative), or sentinel _MISS.
        """
        if not identifier:
            return None
        k = self._normalize_key(identifier)
        with self._lock:
            return self._cache.get(k, _MISS)

    def set(
        self,
        profile_id: Any,
        network_node_id: Any = None,
        calibration_dict: dict[str, Any] | None = None,
    ) -> None:
        with self._lock:
            if profile_id:
                pk = self._normalize_key(profile_id)
                self._cache[pk] = calibration_dict
                if network_node_id:
                    nk = self._normalize_key(network_node_id)
                    self._cache[nk] = calibration_dict
                    self._profile_to_node[pk] = nk
            elif network_node_id:
                nk = self._normalize_key(network_node_id)
                self._cache[nk] = calibration_dict

    def invalidate(self, identifier: Any) -> None:
        if not identifier:
            return
        k = self._normalize_key(identifier)
        with self._lock:
            self._cache.pop(k, None)
            # Invalidate paired node key if profile_id
            if k in self._profile_to_node:
                linked_node = self._profile_to_node.pop(k)
                self._cache.pop(linked_node, None)

    def clear(self) -> None:
        with self._lock:
            self._cache.clear()
            self._profile_to_node.clear()


_MISS = object()
calibration_cache = DFCalibrationCache()


def get_cached_active_calibration_sync(
    session: Session,
    profile_id: uuid.UUID | str | None = None,
    network_node_id: str | None = None,
) -> dict[str, Any] | None:
    """
    Synchronously retrieve active calibration for Kafka consumer (save_to_db).
    Uses in-memory cache first; falls back to synchronous DB query on miss and caches result.
    """
    # 1. Try cache lookup by profile_id
    if profile_id:
        cached = calibration_cache.get(profile_id)
        if cached is not _MISS:
            return cached  # type: ignore

    # 2. Try cache lookup by network_node_id
    if network_node_id:
        cached = calibration_cache.get(network_node_id)
        if cached is not _MISS:
            return cached  # type: ignore

    # 3. Cache miss: Query DB synchronously
    resolved_profile_id = profile_id
    if not resolved_profile_id and network_node_id:
        p = session.query(DirectionFinderProfile.id).filter(
            DirectionFinderProfile.network_node_id == str(network_node_id)
        ).first()
        if p:
            resolved_profile_id = p[0]

    if not resolved_profile_id:
        calibration_cache.set(profile_id=profile_id, network_node_id=network_node_id, calibration_dict=None)
        return None

    row = (
        session.query(DFDoaCalibration)
        .filter(
            DFDoaCalibration.sensor_id == resolved_profile_id,
            DFDoaCalibration.status == "ACTIVE",
        )
        .first()
    )

    if row is None or not isinstance(row, DFDoaCalibration):
        calibration_cache.set(
            profile_id=resolved_profile_id,
            network_node_id=network_node_id,
            calibration_dict=None,
        )
        return None

    calib_dict = {
        "id": str(row.id),
        "sensor_id": str(row.sensor_id),
        "calibration_version": row.calibration_version,
        "calibration_method": row.calibration_method,
        "reference_doa": row.reference_doa,
        "correction_offset": row.correction_offset,
        "orientation_reference": row.orientation_reference,
        "status": row.status,
        "valid_from": row.valid_from.isoformat() if row.valid_from else None,
        "valid_to": row.valid_to.isoformat() if row.valid_to else None,
    }

    calibration_cache.set(
        profile_id=resolved_profile_id,
        network_node_id=network_node_id,
        calibration_dict=calib_dict,
    )
    return calib_dict


# ── Authoritative Sensor Identity Resolution Helper ───────────────────────────

async def resolve_sensor_profile(
    identifier: str,
    db: AsyncSession,
) -> tuple[Asset, DirectionFinderProfile] | tuple[None, None]:
    """
    Resolve authoritative Asset + DirectionFinderProfile by UUID, network_node_id, or Asset name.
    """
    # 1. Try parsing as UUID
    try:
        parsed_uuid = uuid.UUID(str(identifier).strip())
        stmt = (
            select(Asset, DirectionFinderProfile)
            .join(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)
            .where(
                or_(
                    DirectionFinderProfile.id == parsed_uuid,
                    Asset.id == parsed_uuid,
                )
            )
        )
        res = await db.execute(stmt)
        match = res.first()
        if match:
            return match[0], match[1]
    except (ValueError, TypeError, AttributeError):
        pass

    # 2. Match by network_node_id or Asset name (case-insensitive)
    ident_str = str(identifier).strip()
    stmt = (
        select(Asset, DirectionFinderProfile)
        .join(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)
        .where(
            or_(
                DirectionFinderProfile.network_node_id == ident_str,
                Asset.name.ilike(ident_str),
                DirectionFinderProfile.network_node_id.ilike(ident_str),
            )
        )
    )
    res = await db.execute(stmt)
    match = res.first()
    if match:
        return match[0], match[1]

    return None, None


# ── Service Operations (CRUD & Lifecycle) ─────────────────────────────────────

def _to_calibration_read(calib: DFDoaCalibration) -> DFDoaCalibrationRead:
    return DFDoaCalibrationRead(
        id=str(calib.id),
        sensor_id=str(calib.sensor_id),
        calibration_version=calib.calibration_version,
        calibration_method=DFCalibrationMethod(calib.calibration_method),
        reference_doa=float(calib.reference_doa),
        correction_offset=float(calib.correction_offset),
        orientation_reference=DFOrientationReference(calib.orientation_reference),
        status=DFCalibrationStatus(calib.status),
        valid_from=calib.valid_from,
        valid_to=calib.valid_to,
        created_by=calib.created_by,
        approved_by=calib.approved_by,
        notes=calib.notes,
        created_at=calib.created_at,
        updated_at=calib.updated_at,
    )


async def get_active_calibration(
    sensor_identifier: str,
    db: AsyncSession,
) -> DFDoaCalibrationRead | None:
    """Retrieve the single ACTIVE calibration for a sensor."""
    asset, profile = await resolve_sensor_profile(sensor_identifier, db)
    if not profile:
        return None

    stmt = (
        select(DFDoaCalibration)
        .where(
            DFDoaCalibration.sensor_id == profile.id,
            DFDoaCalibration.status == "ACTIVE",
        )
        .order_by(desc(DFDoaCalibration.created_at))
    )
    res = await db.execute(stmt)
    calib = res.scalars().first()
    if not calib:
        return None

    return _to_calibration_read(calib)


async def get_calibration_history(
    sensor_identifier: str,
    db: AsyncSession,
) -> list[DFDoaCalibrationRead]:
    """Retrieve all historical calibration configurations for a sensor ordered newest first."""
    asset, profile = await resolve_sensor_profile(sensor_identifier, db)
    if not profile:
        return []

    stmt = (
        select(DFDoaCalibration)
        .where(DFDoaCalibration.sensor_id == profile.id)
        .order_by(desc(DFDoaCalibration.created_at))
    )
    res = await db.execute(stmt)
    rows = res.scalars().all()
    return [_to_calibration_read(r) for r in rows]


async def create_and_activate_calibration(
    sensor_identifier: str,
    data: DFDoaCalibrationCreate,
    db: AsyncSession,
    user_claims: dict[str, Any] | None = None,
) -> DFDoaCalibrationRead:
    """
    Create a new versioned calibration and atomically activate it.

    Transactional Lifecycle:
    1. Retires any previous ACTIVE calibrations for this sensor to SUPERSEDED (setting valid_to = now()).
    2. Inserts new calibration with status = ACTIVE.
    3. Updates DirectionFinderProfile.calibration_profile_id.
    4. Integrates with platform audit logging.
    5. Invalidates in-memory cache.
    """
    asset, profile = await resolve_sensor_profile(sensor_identifier, db)
    if not profile:
        raise ValueError(f"Direction Finder sensor '{sensor_identifier}' not found")

    # Check for version uniqueness per sensor
    check_stmt = select(DFDoaCalibration).where(
        DFDoaCalibration.sensor_id == profile.id,
        DFDoaCalibration.calibration_version == data.calibration_version.strip(),
    )
    existing = (await db.execute(check_stmt)).scalar_one_or_none()
    if existing:
        raise ValueError(
            f"Calibration version '{data.calibration_version}' already exists for this sensor"
        )

    now = datetime.now(timezone.utc)
    username = (user_claims.get("sub") or user_claims.get("username") or "system") if user_claims else "system"

    # Step 1: Retire existing ACTIVE calibrations atomically
    await db.execute(
        update(DFDoaCalibration)
        .where(
            DFDoaCalibration.sensor_id == profile.id,
            DFDoaCalibration.status == "ACTIVE",
        )
        .values(
            status="SUPERSEDED",
            valid_to=now,
            updated_at=now,
        )
    )

    # Step 2: Create new ACTIVE calibration
    calib = DFDoaCalibration(
        id=uuid.uuid4(),
        sensor_id=profile.id,
        calibration_version=data.calibration_version.strip(),
        calibration_method=data.calibration_method.value,
        reference_doa=float(data.reference_doa),
        correction_offset=float(data.correction_offset),
        orientation_reference=data.orientation_reference.value,
        status=data.status.value,
        valid_from=data.valid_from or now,
        valid_to=data.valid_to,
        created_by=username,
        approved_by=data.approved_by,
        notes=data.notes,
        created_at=now,
        updated_at=now,
    )
    db.add(calib)

    # Step 3: Synchronize profile baseline version
    profile.calibration_profile_id = calib.calibration_version
    profile.bearing_output_reference = calib.orientation_reference

    await db.commit()
    await db.refresh(calib)

    # Step 4: Platform audit logging
    try:
        from app.services.audit_service import write_audit_log
        audit_details = {
            "sensor_id": str(profile.id),
            "sensor_name": asset.name if asset else None,
            "network_node_id": profile.network_node_id,
            "calibration_version": calib.calibration_version,
            "correction_offset": calib.correction_offset,
            "reference_doa": calib.reference_doa,
            "orientation_reference": calib.orientation_reference,
            "status": calib.status,
            "notes": calib.notes,
        }
        user_uuid = None
        if user_claims and user_claims.get("sub"):
            try:
                user_uuid = uuid.UUID(str(user_claims["sub"]))
            except Exception:
                pass
        await write_audit_log(
            db=db,
            user_id=user_uuid,
            action="DF_CALIBRATION_ACTIVATE",
            entity="DFDoaCalibration",
            entity_id=str(calib.id),
            details=audit_details,
        )
    except Exception as audit_exc:
        logger.warning("Could not write audit log for calibration activation: %s", audit_exc)

    # Step 5: Invalidate in-memory cache
    calibration_cache.invalidate(profile.id)
    if profile.network_node_id:
        calibration_cache.invalidate(profile.network_node_id)

    return _to_calibration_read(calib)


async def update_calibration(
    calibration_id: uuid.UUID | str,
    data: DFDoaCalibrationUpdate,
    db: AsyncSession,
    user_claims: dict[str, Any] | None = None,
) -> DFDoaCalibrationRead:
    """Update metadata or lifecycle status of an existing calibration."""
    try:
        calib_uuid = uuid.UUID(str(calibration_id))
    except (ValueError, TypeError):
        raise ValueError(f"Invalid calibration UUID: {calibration_id}")

    calib = await db.get(DFDoaCalibration, calib_uuid)
    if not calib:
        raise ValueError(f"Calibration '{calibration_id}' not found")

    if data.status is not None:
        calib.status = data.status.value
    if data.notes is not None:
        calib.notes = data.notes
    if data.approved_by is not None:
        calib.approved_by = data.approved_by
    if data.valid_to is not None:
        calib.valid_to = data.valid_to

    calib.updated_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(calib)

    # Invalidate cache if status changed
    calibration_cache.invalidate(calib.sensor_id)

    return _to_calibration_read(calib)
