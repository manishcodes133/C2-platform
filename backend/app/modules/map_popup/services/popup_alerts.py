"""Pop-up candidate alerts: the volume filter, the restore list and the
single-alert loader shared by the token endpoint.

Pop-ups are driven by the ``alert_created`` / ``tracking_alert`` WebSocket
messages; this module is the REST side — what to re-show after a reload — and
applies the same volume filter so restore never shows more than live would.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from geoalchemy2 import Geometry
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Alert, VMSCamera
from app.models_tracking import TrackingAlert, TrackingEntity

from ..config import SEVERITY_RANK, settings
from .location import DbLookups, ResolvedLocation, resolve_location
from .nearest import find_nearest_cameras

SOURCE_ALERT = "alert"
SOURCE_TRACKING = "tracking_alert"


def passes_volume_filter(
    *,
    severity: Optional[str],
    alert_type: Optional[str],
    created_at: Optional[datetime],
    now: Optional[datetime] = None,
) -> bool:
    """Min severity, max age, exclusion list — the single source of truth."""
    now = now or datetime.now(timezone.utc)
    if SEVERITY_RANK.get((severity or "").upper(), -1) < settings.min_severity_rank:
        return False
    if (alert_type or "").upper() in settings.excluded_types:
        return False
    if created_at is None:
        return False
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return created_at >= now - timedelta(hours=settings.max_age_hours)


def _severities_at_or_above_min() -> list[str]:
    return [s for s, r in SEVERITY_RANK.items() if r >= settings.min_severity_rank]


def _alert_dict(a: Alert, lat: Any, lon: Any) -> dict[str, Any]:
    return {
        "source": SOURCE_ALERT,
        "id": str(a.id),
        "alert_name": a.alert_name,
        "alert_type": a.alert_type,
        "severity": a.severity,
        "description": a.description,
        "created_at": a.created_at,
        "open": a.status == "NEW",
        "lat": lat,
        "lon": lon,
        "asset_id": a.asset_id,
        "other": a.other,
    }


def _tracking_dict(t: TrackingAlert, lat: Any, lon: Any) -> dict[str, Any]:
    return {
        "source": SOURCE_TRACKING,
        "id": str(t.id),
        "alert_name": t.message,
        "alert_type": t.alert_type,
        "severity": t.severity,
        "description": t.message,
        "created_at": t.created_at,
        "open": not t.resolved,
        "lat": lat,
        "lon": lon,
        "asset_id": None,
        "other": {"entity_id": t.entity_id, "category": t.category},
    }


async def load_alert(db: AsyncSession, alert_id: str, source: str = SOURCE_ALERT) -> Optional[dict[str, Any]]:
    """Load one alert as a pop-up target, or ``None`` if missing."""
    try:
        aid = uuid.UUID(str(alert_id))
    except (ValueError, TypeError):
        return None

    if source == SOURCE_TRACKING:
        row = (
            await db.execute(
                select(TrackingAlert, TrackingEntity.lat, TrackingEntity.lon)
                .outerjoin(TrackingEntity, TrackingEntity.entity_id == TrackingAlert.entity_id)
                .where(TrackingAlert.id == aid)
            )
        ).first()
        return _tracking_dict(*row) if row else None

    row = (
        await db.execute(
            select(
                Alert,
                func.ST_Y(Alert.location.cast(Geometry)).label("lat"),
                func.ST_X(Alert.location.cast(Geometry)).label("lon"),
            ).where(Alert.id == aid)
        )
    ).first()
    return _alert_dict(*row) if row else None


async def resolve_alert_location(db: AsyncSession, alert: dict[str, Any]) -> ResolvedLocation:
    return await resolve_location(
        DbLookups(db),
        lat=alert["lat"],
        lon=alert["lon"],
        asset_id=alert["asset_id"],
        other=alert["other"],
    )


async def alert_nearest_cameras(db: AsyncSession, alert: dict[str, Any]):
    """(location, ranked nearest cameras) for an alert."""
    location = await resolve_alert_location(db, alert)
    origin = location.origin
    if not (location.known or origin.building_id or origin.floor_id):
        return location, []
    return location, await find_nearest_cameras(db, origin)


def _serialize(alert: dict[str, Any], location: ResolvedLocation, cameras: list[dict[str, Any]]) -> dict[str, Any]:
    created = alert["created_at"]
    return {
        "source": alert["source"],
        "alert_id": alert["id"],
        "alert_name": alert["alert_name"],
        "alert_type": alert["alert_type"],
        "severity": alert["severity"],
        "description": alert["description"],
        "created_at": created.isoformat() if created else None,
        "location": location.to_dict() if location.known else None,
        "location_unknown": not location.known,
        "cameras": cameras,
    }


async def list_unacknowledged_popups(db: AsyncSession) -> dict[str, Any]:
    """Unacknowledged alerts that qualify for a pop-up, newest first, capped."""
    cap = settings.restore_max_popups
    since = datetime.now(timezone.utc) - timedelta(hours=settings.max_age_hours)
    severities = _severities_at_or_above_min()

    alert_q = (
        select(
            Alert,
            func.ST_Y(Alert.location.cast(Geometry)).label("lat"),
            func.ST_X(Alert.location.cast(Geometry)).label("lon"),
        )
        .outerjoin(VMSCamera, VMSCamera.asset_id == Alert.asset_id)
        # Same rule as the alert dashboard: a deselected camera's alerts stay hidden.
        .where(or_(VMSCamera.id.is_(None), VMSCamera.is_selected.is_(True)))
        .where(Alert.status == "NEW", Alert.created_at >= since, Alert.severity.in_(severities))
        .order_by(Alert.created_at.desc())
        .limit(cap)
    )
    if settings.excluded_types:
        alert_q = alert_q.where(func.upper(Alert.alert_type).not_in(settings.excluded_types))

    tracking_q = (
        select(TrackingAlert, TrackingEntity.lat, TrackingEntity.lon)
        .outerjoin(TrackingEntity, TrackingEntity.entity_id == TrackingAlert.entity_id)
        .where(TrackingAlert.resolved.is_(False), TrackingAlert.created_at >= since)
        .where(func.upper(TrackingAlert.severity).in_(severities))
        .order_by(TrackingAlert.created_at.desc())
        .limit(cap)
    )
    if settings.excluded_types:
        tracking_q = tracking_q.where(func.upper(TrackingAlert.alert_type).not_in(settings.excluded_types))

    candidates = [_alert_dict(*r) for r in (await db.execute(alert_q)).all()]
    candidates += [_tracking_dict(*r) for r in (await db.execute(tracking_q)).all()]
    # The SQL above already filters; re-checking with the shared predicate keeps
    # restore and the live filter from ever drifting apart.
    candidates = [
        a for a in candidates
        if passes_volume_filter(severity=a["severity"], alert_type=a["alert_type"], created_at=a["created_at"])
    ]
    candidates.sort(key=lambda a: a["created_at"], reverse=True)
    candidates = candidates[:cap]

    popups, live_used = [], 0
    for alert in candidates:
        location, ranked = await alert_nearest_cameras(db, alert)
        cams = []
        for r in ranked:
            entry = r.to_dict()
            # Hard cap on simultaneous live streams: past it the frontend still
            # gets the camera but is told not to open a stream.
            entry["live_allowed"] = live_used < settings.max_live_streams
            live_used += entry["live_allowed"]
            cams.append(entry)
        popups.append(_serialize(alert, location, cams))

    return {
        "alerts": popups,
        "limits": {
            "max_popups": cap,
            "max_live_streams": settings.max_live_streams,
            "min_severity": settings.min_severity.upper(),
            "max_age_hours": settings.max_age_hours,
        },
    }
