import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, null, or_, case, cast, String, text
from sqlalchemy.orm.attributes import flag_modified
from fastapi import HTTPException
from datetime import datetime
import logging
import random

from geoalchemy2 import Geometry
from geoalchemy2.elements import WKTElement

from app.models import Alert, User, VMSCamera
from app.core.websocket_manager import manager

from sqlalchemy import text

logger = logging.getLogger(__name__)


VALID_TRANSITIONS = {
    "NEW": ["ACKNOWLEDGED"],
    "ACKNOWLEDGED": ["IN_PROGRESS"],
    "IN_PROGRESS": ["RESOLVED"],
    "RESOLVED": [],
}


def normalize_severity(severity: str | None) -> str:
    allowed = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
    value = (severity or "LOW").upper()
    return value if value in allowed else "LOW"


def normalize_status(status: str | None) -> str:
    allowed = {"NEW", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED"}
    val = (status or "NEW").upper().replace("-", "_").replace(" ", "_")
    if val == "ACK":
        val = "ACKNOWLEDGED"
    return val if val in allowed else "NEW"


def build_point(latitude: float | None, longitude: float | None):
    if latitude is None or longitude is None:
        return None

    return WKTElement(f"POINT({longitude} {latitude})", srid=4326)


def serialize_alert_row(row):
    other_dict = row.other
    if other_dict and isinstance(other_dict, dict) and "severity" in other_dict:
        other_dict = dict(other_dict)
        if row.severity:
            other_dict["severity"] = row.severity.lower()

    return {
        "id": str(row.id),
        "asset_id": str(row.asset_id) if row.asset_id else None,
        "alert_name": row.alert_name,
        "alert_type": row.alert_type,
        "severity": row.severity,
        "status": row.status,
        "description": row.description,
        "acknowledged_by": str(row.acknowledged_by) if row.acknowledged_by else None,
        "acknowledged_by_name": row.acknowledged_by_name,
        "acknowledged_at": row.acknowledged_at.isoformat() if hasattr(row.acknowledged_at, "isoformat") else str(row.acknowledged_at) if row.acknowledged_at else None,
        "created_at": row.created_at.isoformat() if hasattr(row.created_at, "isoformat") else str(row.created_at) if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if hasattr(row.updated_at, "isoformat") else str(row.updated_at) if getattr(row, "updated_at", None) else None,
        "last_seen": row.last_seen.isoformat() if hasattr(row.last_seen, "isoformat") else str(row.last_seen) if getattr(row, "last_seen", None) else None,
        "confidence": getattr(row, "confidence", None),
        "occurrence_count": getattr(row, "occurrence_count", None),
        "latitude": row.latitude,
        "longitude": row.longitude,
        "other": other_dict,
    }


async def get_alert_by_id(db: AsyncSession, alert_id):
    query = (
        select(
            Alert.id,
            Alert.asset_id,
            Alert.alert_name,
            Alert.alert_type,
            Alert.severity,
            Alert.status,
            Alert.description,
            Alert.acknowledged_by,
            User.username.label("acknowledged_by_name"),
            Alert.acknowledged_at,
            Alert.created_at,
            Alert.updated_at,
            Alert.last_seen,
            Alert.confidence,
            Alert.occurrence_count,
            func.ST_Y(Alert.location.cast(Geometry)).label("latitude"),
            func.ST_X(Alert.location.cast(Geometry)).label("longitude"),
            Alert.other,
        )
        .outerjoin(User, User.id == Alert.acknowledged_by)
        .where(Alert.id == alert_id)
    )

    result = await db.execute(query)
    row = result.first()

    if not row:
        return None

    return serialize_alert_row(row)


async def list_alerts(
    db: AsyncSession,
    status: str | None = None,
    severity: str | None = None,
    search: str | None = None,
    sort_by: str | None = None,
    limit: int | None = None,
    offset: int = 0,
):
    base_filter = or_(VMSCamera.id.is_(None), VMSCamera.is_selected.is_(True))

    query = (
        select(
            Alert.id,
            Alert.asset_id,
            Alert.alert_name,
            Alert.alert_type,
            Alert.severity,
            Alert.status,
            Alert.description,
            Alert.acknowledged_by,
            User.username.label("acknowledged_by_name"),
            Alert.acknowledged_at,
            Alert.created_at,
            Alert.updated_at,
            Alert.last_seen,
            Alert.confidence,
            Alert.occurrence_count,
            func.ST_Y(Alert.location.cast(Geometry)).label("latitude"),
            func.ST_X(Alert.location.cast(Geometry)).label("longitude"),
            Alert.other,
        )
        .outerjoin(User, User.id == Alert.acknowledged_by)
        .outerjoin(VMSCamera, VMSCamera.asset_id == Alert.asset_id)
        .where(base_filter)
    )

    if status and status.upper() != "ALL":
        query = query.where(Alert.status == normalize_status(status))

    if severity and severity.upper() != "ALL":
        query = query.where(Alert.severity == normalize_severity(severity))

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(
            or_(
                Alert.alert_name.ilike(term),
                Alert.alert_type.ilike(term),
                Alert.description.ilike(term),
                cast(Alert.id, String).ilike(term),
                cast(Alert.asset_id, String).ilike(term),
            )
        )

    # Legacy unpaginated behavior when limit is None
    if limit is None:
        query = query.order_by(Alert.created_at.desc())
        result = await db.execute(query)
        rows = result.all()
        return [serialize_alert_row(row) for row in rows]

    # Total count query with current filters
    count_query = (
        select(func.count(Alert.id))
        .outerjoin(VMSCamera, VMSCamera.asset_id == Alert.asset_id)
        .where(base_filter)
    )
    if status and status.upper() != "ALL":
        count_query = count_query.where(Alert.status == normalize_status(status))
    if severity and severity.upper() != "ALL":
        count_query = count_query.where(Alert.severity == normalize_severity(severity))
    if search and search.strip():
        term = f"%{search.strip()}%"
        count_query = count_query.where(
            or_(
                Alert.alert_name.ilike(term),
                Alert.alert_type.ilike(term),
                Alert.description.ilike(term),
                cast(Alert.id, String).ilike(term),
                cast(Alert.asset_id, String).ilike(term),
            )
        )

    total_res = await db.execute(count_query)
    total = total_res.scalar() or 0

    # Status tab counts & severity tab counts across all alerts
    status_counts_stmt = (
        select(Alert.status, func.count(Alert.id))
        .outerjoin(VMSCamera, VMSCamera.asset_id == Alert.asset_id)
        .where(base_filter)
        .group_by(Alert.status)
    )
    sev_counts_stmt = (
        select(Alert.severity, func.count(Alert.id))
        .outerjoin(VMSCamera, VMSCamera.asset_id == Alert.asset_id)
        .where(base_filter)
        .group_by(Alert.severity)
    )
    st_res, sev_res = await asyncio.gather(
        db.execute(status_counts_stmt),
        db.execute(sev_counts_stmt),
    )
    st_map = {str(r[0]).upper(): int(r[1]) for r in st_res.all()}
    sev_map = {str(r[0]).upper(): int(r[1]) for r in sev_res.all()}
    all_total = sum(st_map.values())

    tab_counts = {
        "ALL": all_total,
        "NEW": st_map.get("NEW", 0),
        "ACK": st_map.get("ACKNOWLEDGED", 0),
        "IN PROGRESS": st_map.get("IN_PROGRESS", 0),
        "RESOLVED": st_map.get("RESOLVED", 0),
    }

    severity_counts = {
        "ALL": all_total,
        "CRITICAL": sev_map.get("CRITICAL", 0),
        "HIGH": sev_map.get("HIGH", 0),
        "MEDIUM": sev_map.get("MEDIUM", 0),
        "LOW": sev_map.get("LOW", 0),
    }

    # Deterministic sorting
    status_rank = case(
        (Alert.status == "NEW", 4),
        (Alert.status == "ACKNOWLEDGED", 3),
        (Alert.status == "IN_PROGRESS", 2),
        (Alert.status == "RESOLVED", 1),
        else_=0,
    )
    severity_rank = case(
        (Alert.severity == "CRITICAL", 4),
        (Alert.severity == "HIGH", 3),
        (Alert.severity == "MEDIUM", 2),
        (Alert.severity == "LOW", 1),
        else_=0,
    )

    if sort_by == "priority":
        query = query.order_by(status_rank.desc(), severity_rank.desc(), Alert.created_at.desc(), Alert.id.desc())
    elif sort_by == "severity":
        query = query.order_by(severity_rank.desc(), status_rank.desc(), Alert.created_at.desc(), Alert.id.desc())
    else:  # time / default
        query = query.order_by(Alert.created_at.desc(), Alert.id.desc())

    query = query.limit(limit).offset(offset)
    result = await db.execute(query)
    rows = result.all()

    page = (offset // limit) + 1 if limit else 1
    has_more = (offset + len(rows)) < total

    return {
        "items": [serialize_alert_row(row) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": has_more,
        "page": page,
        "page_size": limit,
        "tab_counts": tab_counts,
        "severity_counts": severity_counts,
    }


def _infer_module_id(module_id: str | None, asset_id, alert_type: str, other: dict | None) -> str | None:
    from app.core.module_registry import normalize_module_id

    if module_id:
        normalized = normalize_module_id(module_id)
        if normalized:
            return normalized

    # Deduce from other dictionary metadata
    if other and isinstance(other, dict):
        if any(k in other for k in ("vms_event_id", "vms_config_id", "provider_camera_id")):
            return "VMS"
        if "pids_alarm_id" in other:
            return "PIDS_NODE"
        if any(k in other for k in ("access_event_id", "door_id")):
            return "ACCESS_CONTROL"
        if any(k in other for k in ("gateway_id", "light_id")):
            return "LIGHT"

    # Deduce from alert_type prefix or pattern
    t = str(alert_type).strip().upper().replace(" ", "_")
    if t.startswith("CAMERA") or t in {
        "ANPR_DETECTED", "PERSON_FALLEN", "INTRUSION_DETECTED", "LINE_CROSSING",
        "MOTION_DETECTED", "FIRE_DETECTED", "CROWD_DETECTED", "ANPR"
    }:
        return "CAMERA"
    if t.startswith("VMS"):
        return "VMS"
    if t.startswith("PIDS") or t in {"SENSOR_ALARM", "TAMPER_ALARM", "DIAGNOSTIC_FAULT", "COMMUNICATION_FAIL", "FIBER_CUT"}:
        return "PIDS_NODE"
    if t.startswith("RADAR") or t in {"NEW_TRACK", "TRACK_UPDATE", "LOST_TRACK", "ANOMALY", "THREAT_CHANGE"}:
        return "RADAR"
    if t.startswith("DIRECTION_FINDER") or t.startswith("DF_") or t in {"RF_GEOLOCATION", "RF_TRIANGULATION"}:
        return "DIRECTION_FINDER"
    if t.startswith("JAMMER"):
        return "JAMMER"
    if t.startswith("ELECTRIC_FENCE") or t.startswith("EF_"):
        return "ELECTRIC_FENCE"
    if t.startswith("VEHICLE") or t in {"OVERSPEED", "POSITION_JUMP", "GEOFENCE_BREACH", "GEOFENCE_ALERT", "GEOFENCE_ENTRY", "GEOFENCE_EXIT", "SOS"}:
        return "VEHICLE"
    if t.startswith("ACCESS_") or t in {"GRANTED", "DENIED", "FORCED_OPEN", "TAILGATE", "UNREGISTERED_FACE", "DOOR_HELD_OPEN", "ACCESS_CONTROL"}:
        return "ACCESS_CONTROL"
    if t.startswith("FLOODLIGHT") or t.startswith("GATEWAY_") or t.startswith("LIGHT_") or t == "FENCE_LIGHT_TRIGGER":
        return "LIGHT"
    if t.startswith("SIMULATION_") or t.startswith("SIMULATED_") or t.startswith("REPLAY_"):
        return "SAND_BOX"
    if t.startswith("NODE_") or t in {"COMMUNICATION_FAULT", "SYSTEM_HEALTH_ALERT"}:
        return "C2_NODE"
    if any(t.startswith(p) for p in ("SMS", "SIGNAL", "CDR", "RF", "CRFS", "DECODIO", "SPECTRUM")):
        return "SIGNAL_ANALYZER"

    return None



async def create_module_alert(
    db: AsyncSession,
    alert_name: str,
    alert_type: str,
    severity: str = "LOW",
    description: str = "",
    latitude: float | None = None,
    longitude: float | None = None,
    asset_id=None,
    other: dict | None = None,
    module_id: str | None = None,
):
    """
    Central function for persisting runtime alerts across all modules.
    Dynamically resolves severity from the Admin Alert Management configuration.
    """
    from app.services.alert_management_service import resolve_alert_severity

    eff_mod = _infer_module_id(module_id, asset_id, alert_type, other)
    resolved_sev = await resolve_alert_severity(
        db=db,
        module_id=eff_mod,
        alert_type=alert_type,
        fallback_severity=severity,
    )

    final_sev = normalize_severity(resolved_sev)

    alert_other = dict(other) if other and isinstance(other, dict) else other
    if alert_other and isinstance(alert_other, dict) and "severity" in alert_other:
        alert_other["severity"] = final_sev.lower()

    alert = Alert(
        asset_id=asset_id,
        alert_name=alert_name,
        alert_type=alert_type.upper(),
        severity=final_sev,
        status="NEW",
        updated_at=null(),
        description=description,
        location=build_point(latitude, longitude),
        other=alert_other,
    )

    db.add(alert)
    await db.commit()
    await db.refresh(alert)

    alert_data = await get_alert_by_id(db, alert.id)

    await manager.broadcast(
        {
            "event": "alert_created",
            "alert": alert_data,
        }
    )

    await _emit_alert_created_event(alert_data, other)

    return alert_data


async def _emit_alert_created_event(alert_data: dict | None, other: dict | None) -> None:
    """Best-effort ``alert.created`` rule-engine emission.

    Runs after the alert row is already committed and broadcast — must never
    raise or slow down the caller, so every failure mode (kill switch off,
    normalizer bug, a down queue) is swallowed here rather than propagating
    into the alert-creation path every module in the platform depends on.
    """
    if not alert_data:
        return

    try:
        from app.modules.rule_engine.config import settings as rule_engine_settings

        if not rule_engine_settings.enabled:
            return

        from app.modules.rule_engine.engine.dispatcher import handle_event
        from app.modules.rule_engine.engine.normalizers import normalize_alert_created_event

        event = normalize_alert_created_event(alert_data, other)
        if event is not None:
            await handle_event(event)
    except Exception:
        logger.exception(
            "alert_service.alert_created_emit_failed alert_id=%s",
            alert_data.get("id"),
        )


async def update_module_alert(
    db: AsyncSession,
    alert_id: str,
    severity: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
):
    result = await db.execute(
        select(Alert).where(Alert.id == alert_id).with_for_update()
    )
    alert = result.scalar_one_or_none()

    if not alert:
        return None

    if severity is not None:
        alert.severity = normalize_severity(severity)

    if latitude is not None and longitude is not None:
        alert.location = build_point(latitude, longitude)

    await db.commit()

    alert_data = await get_alert_by_id(db, alert_id)

    await manager.broadcast(
        {
            "event": "alert_updated",
            "alert": alert_data,
        }
    )

    return alert_data


async def update_module_alert_by_pids_id(
    db: AsyncSession,
    pids_alarm_id: str,
    severity: str | None = None,
    latitude: float | None = None,
    longitude: float | None = None,
):
    query = select(Alert).where(Alert.other["pids_alarm_id"].astext == pids_alarm_id)
    result = await db.execute(query)
    alert = result.scalar_one_or_none()

    if not alert:
        return None

    return await update_module_alert(
        db,
        str(alert.id),
        severity=severity,
        latitude=latitude,
        longitude=longitude,
    )


async def acknowledge_alert(db: AsyncSession, alert_id, user_id):
    async with db.begin():
        result = await db.execute(
            select(Alert).where(Alert.id == alert_id).with_for_update()
        )
        alert = result.scalar_one_or_none()

        if not alert:
            raise HTTPException(status_code=404, detail="Alert not found")

        if alert.status != "NEW":
            raise HTTPException(status_code=400, detail="Only NEW alerts can be acknowledged")

        alert.status = "ACKNOWLEDGED"
        alert.acknowledged_by = user_id
        alert.acknowledged_at = datetime.utcnow()

        if alert.alert_type == "PIDS" and alert.other and "pids_alarm_id" in alert.other:
            import uuid
            from app.modules.pids.services.alarm_service import AlarmService
            from app.modules.pids.schemas.alarm import AlarmAcknowledge
            try:
                pids_alarm_id = uuid.UUID(alert.other["pids_alarm_id"])
                await AlarmService(db).acknowledge(
                    pids_alarm_id, user_id, AlarmAcknowledge(comment="Acknowledged via Global SOP")
                )
            except Exception as e:
                import logging
                logging.getLogger(__name__).error(f"Failed to sync PIDS acknowledgement: {e}")

    alert_data = await get_alert_by_id(db, alert_id)

    await manager.broadcast(
        {
            "event": "alert_acknowledged",
            "alert": alert_data,
        }
    )

    return alert_data


# async def clear_alert(db: AsyncSession, alert_id):
#     async with db.begin():
#         result = await db.execute(
#             select(Alert).where(Alert.id == alert_id).with_for_update()
#         )
#         alert = result.scalar_one_or_none()

#         if not alert:
#             raise HTTPException(status_code=404, detail="Alert not found")

#         if alert.status != "ACKNOWLEDGED":
#             raise HTTPException(
#                 status_code=400,
#                 detail="Only ACKNOWLEDGED alerts can be cleared",
#             )

#         alert.status = "RESOLVED"

#     alert_data = await get_alert_by_id(db, alert_id)

#     await manager.broadcast(
#         {
#             "event": "alert_cleared",
#             "alert": alert_data,
#         }
#     )

#     return alert_data

async def clear_alert(db: AsyncSession, alert_id):
    async with db.begin():
        result = await db.execute(
            select(Alert).where(Alert.id == alert_id).with_for_update()
        )
        alert = result.scalar_one_or_none()

        if not alert:
            raise HTTPException(status_code=404, detail="Alert not found")

        if alert.status != "IN_PROGRESS":
            raise HTTPException(
                status_code=400,
                detail="Only IN_PROGRESS alerts can be resolved",
            )

        alert.status = "RESOLVED"

    alert_data = await get_alert_by_id(db, alert_id)

    await manager.broadcast({
        "event": "alert_cleared",
        "alert": alert_data,
    })

    return alert_data
    
async def progress_alert(db: AsyncSession, alert_id):
    async with db.begin():
        result = await db.execute(
            select(Alert).where(Alert.id == alert_id).with_for_update()
        )
        alert = result.scalar_one_or_none()

        if not alert:
            raise HTTPException(status_code=404, detail="Alert not found")

        if alert.status != "ACKNOWLEDGED":
            raise HTTPException(
                status_code=400,
                detail="Only ACKNOWLEDGED alerts can be moved to IN_PROGRESS",
            )

        alert.status = "IN_PROGRESS"

    alert_data = await get_alert_by_id(db, alert_id)

    await manager.broadcast({
        "event": "alert_in_progress",
        "alert": alert_data,
    })

    return alert_data

async def create_df_alert(db: AsyncSession, df_data):
    return await create_module_alert(
        db=db,
        alert_name="Direction Finder Alert",
        alert_type="DIRECTION_FINDER",
        severity="HIGH",
        description=(
            f"DF signal detected | "
            f"frequency={getattr(df_data, 'frequency_hz', None)} | "
            f"doa={getattr(df_data, 'doa_azimuth_deg', None)} | "
            f"snr={getattr(df_data, 'snr_db', None)}"
        ),
        latitude=getattr(df_data, "latitude", None),
        longitude=getattr(df_data, "longitude", None),
        asset_id=getattr(df_data, "asset_id", None),
        module_id="DIRECTION_FINDER",
    )


async def create_jammer_alert(db: AsyncSession, jammer_data):
    return await create_module_alert(
        db=db,
        alert_name="Jammer Alert",
        alert_type="JAMMER",
        severity="CRITICAL",
        description=(
            f"Jammer activity detected | "
            f"source={getattr(jammer_data, 'source_node', None)} | "
            f"power={getattr(jammer_data, 'power_dbm', None)}"
        ),
        latitude=getattr(jammer_data, "latitude", None),
        longitude=getattr(jammer_data, "longitude", None),
        asset_id=getattr(jammer_data, "asset_id", None),
        module_id="JAMMER",
    )


async def create_sms_threat_alert(db: AsyncSession, sms_threat):
    track = getattr(sms_threat, "track", None)

    return await create_module_alert(
        db=db,
        alert_name="SMS Threat Alert",
        alert_type="SMS_THREAT",
        severity=getattr(sms_threat, "priority", "LOW"),
        description=(
            f"SMS threat detected | "
            f"type={getattr(sms_threat, 'threat_type', None)} | "
            f"risk={getattr(sms_threat, 'risk_score', None)} | "
            f"action={getattr(sms_threat, 'recommended_action', None)}"
        ),
        latitude=getattr(track, "centroid_latitude", None),
        longitude=getattr(track, "centroid_longitude", None),
        module_id="SIGNAL_ANALYZER",
    )


async def create_signal_log_alert(db: AsyncSession, signal_log):
    if not getattr(signal_log, "is_intercepted", False) and not getattr(signal_log, "is_fake", False):
        return None

    severity = "CRITICAL" if getattr(signal_log, "is_fake", False) else "HIGH"

    return await create_module_alert(
        db=db,
        alert_name="Suspicious Signal Alert",
        alert_type="SIGNAL_LOG",
        severity=severity,
        description=(
            f"Suspicious signal detected | "
            f"imsi={getattr(signal_log, 'imsi', None)} | "
            f"imei={getattr(signal_log, 'imei', None)} | "
            f"network={getattr(signal_log, 'network', None)} | "
            f"signal={getattr(signal_log, 'signal_dbm', None)}"
        ),
        latitude=getattr(signal_log, "latitude", None),
        longitude=getattr(signal_log, "longitude", None),
        module_id="SIGNAL_ANALYZER",
    )


async def create_cdr_alert(db: AsyncSession, cdr):
    if not getattr(cdr, "is_fake", False):
        return None

    return await create_module_alert(
        db=db,
        alert_name="CDR Suspicious Activity",
        alert_type="CDR_RECORD",
        severity="MEDIUM",
        description=(
            f"Fake CDR detected | "
            f"msisdn={getattr(cdr, 'msisdn', None)} | "
            f"network={getattr(cdr, 'network', None)} | "
            f"type={getattr(cdr, 'call_type', None)}"
        ),
        latitude=getattr(cdr, "latitude", None),
        longitude=getattr(cdr, "longitude", None),
        module_id="SIGNAL_ANALYZER",
    )


async def create_rf_signal_alert(db: AsyncSession, signal):
    power = getattr(signal, "power_level", None)
    severity = "HIGH" if power is not None and power > -50 else "MEDIUM"

    return await create_module_alert(
        db=db,
        alert_name="RF Signal Alert",
        alert_type="RF_SIGNAL",
        severity=severity,
        description=(
            f"RF signal detected | "
            f"frequency={getattr(signal, 'frequency', None)} | "
            f"power={getattr(signal, 'power_level', None)} | "
            f"doa={getattr(signal, 'doa_deg', None)}"
        ),
        module_id="SIGNAL_ANALYZER",
    )


async def create_crfs_event_alert(db: AsyncSession, event):
    power = getattr(event, "power", None)
    severity = "HIGH" if power is not None and power > -55 else "MEDIUM"

    return await create_module_alert(
        db=db,
        alert_name="CRFS Event Alert",
        alert_type="CRFS_EVENT",
        severity=severity,
        description=(
            f"CRFS event detected | "
            f"type={getattr(event, 'event_type', None)} | "
            f"frequency={getattr(event, 'frequency_center', None)} | "
            f"power={getattr(event, 'power', None)}"
        ),
        module_id="SIGNAL_ANALYZER",
    )

async def create_electric_fence_alert(db: AsyncSession, asset_id, asset_name: str, latitude: float | None, longitude: float | None):
    return await create_module_alert(
        db=db,
        alert_name="Electric Fence Intrusion",
        alert_type="ELECTRIC_FENCE",
        severity="CRITICAL",
        description=f"Intrusion detected on fence line | device={asset_name}",
        latitude=latitude,
        longitude=longitude,
        asset_id=asset_id,
        module_id="ELECTRIC_FENCE",
    )

async def simulate_alerts_batch(db: AsyncSession, count: int = 50):
    bounded_count = max(1, min(count, 200))

    templates = [
        {
            "alert_type": "RADAR",
            "alert_name": "RADAR alert",
            "sender": "radar-blr-01",
            "source_name": "Radar BLR 01",
            "source_type": "RADAR",
            "source_details": "band=X,mode=TRACK",
            "description": "target_signature=fast_moving",
            "severity": ["LOW", "MEDIUM", "HIGH"],
        },
        {
            "alert_type": "DIRECTION_FINDER",
            "alert_name": "Direction Finder Alert",
            "sender": "df-node-blr-01",
            "source_name": "DF Node BLR 01",
            "source_type": "DIRECTION_FINDER",
            "source_details": "array=ULA,doa_quality=good",
            "description": "bearing_track=active",
            "severity": ["MEDIUM", "HIGH", "CRITICAL"],
        },
        {
            "alert_type": "JAMMER",
            "alert_name": "JAMMER alert",
            "sender": "jammer-blr-01",
            "source_name": "Jammer BLR 01",
            "source_type": "JAMMER",
            "source_details": "mode=barrage,power=high",
            "description": "rf_interference_detected=true",
            "severity": ["MEDIUM", "HIGH"],
        },
        {
            "alert_type": "TEMPERATURE",
            "alert_name": "TEMPERATURE alert",
            "sender": "thermal-blr-01",
            "source_name": "Thermal BLR 01",
            "source_type": "SENSOR",
            "source_details": "sensor=thermal,module=T-9",
            "description": "threshold_crossed=true",
            "severity": ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
        },
    ]

    created_alerts = []

    for index in range(bounded_count):
        template = templates[index % len(templates)]
        latitude = round(random.uniform(12.95, 12.99), 6)
        longitude = round(random.uniform(77.57, 77.61), 6)
        severity = random.choice(template["severity"])

        df_metrics = ""
        if template["alert_type"] == "DIRECTION_FINDER":
            avg_freq_mhz = round(random.uniform(440.002816, 440.004320), 6)
            doa_az_deg = round(random.uniform(314.7, 329.7), 1)
            rssi_last_dbm = round(random.uniform(-51.0, -43.4), 1)
            avg_snr_db = round(random.uniform(74.2, 81.5), 1)
            duration_ms = round(random.uniform(5.243, 6416.315), 3)
            df_metrics = (
                f" | name=440MHZ | doa_az_type=RELATIVE"
                f" | avg_freq_mhz={avg_freq_mhz:.6f}"
                f" | doa_az_deg={doa_az_deg:.1f}"
                f" | rssi_last_dbm={rssi_last_dbm:.1f}"
                f" | avg_snr_db={avg_snr_db:.1f}"
                f" | duration_ms={duration_ms:.3f}"
            )

        description = (
            f"TCP event={template['alert_type'].lower()} sender={template['sender']} "
            f"source_name={template['source_name']} | source_type={template['source_type']} | "
            f"source_details={template['source_details']} | {template['description']}"
            f"{df_metrics} | sample={index + 1}"
        )

        alert = Alert(
            alert_name=template["alert_name"],
            alert_type=template["alert_type"],
            severity=severity,
            status="NEW",
            updated_at=null(),
            description=description,
            location=WKTElement(f"POINT({longitude} {latitude})", srid=4326),
        )

        db.add(alert)
        created_alerts.append(alert)

    await db.commit()

    for alert in created_alerts:
        await db.refresh(alert)

    # await manager.broadcast(
    #     {
    #         "event": "alerts_simulated",
    #         "count": bounded_count,
    #     }
    # )
    for alert in created_alerts:
        await db.refresh(alert)
        alert_data = await get_alert_by_id(db, alert.id)
        await manager.broadcast({
            "event": "alert_created",
            "alert": alert_data,
        })

        return {
            "created": bounded_count,
            "event": "alerts_simulated",
        }


from uuid import UUID, uuid4
from sqlalchemy import text
from app.database_sync import SessionLocal

LAST_CENTROID = None

def centroid_changed(new_centroid):

    global LAST_CENTROID

    if LAST_CENTROID is None:

        LAST_CENTROID = new_centroid

        return True

    lat_diff = abs(
        LAST_CENTROID["lat"]
        - new_centroid["lat"]
    )

    lon_diff = abs(
        LAST_CENTROID["lon"]
        - new_centroid["lon"]
    )

    # ~50m threshold
    threshold = 0.0005

    changed = (
        lat_diff > threshold
        or lon_diff > threshold
    )

    if changed:

        LAST_CENTROID = new_centroid

    return changed

def create_triangulation_alert(triangulation: dict):

    session = SessionLocal()

    try:

        centroid = triangulation["centroid"]

        if not centroid_changed(centroid):

            print(
                "⚠️ CENTROID UNCHANGED - SKIPPING"
            )

            return None


        lat = centroid["lat"]
        lon = centroid["lon"]

        stations_raw = triangulation.get("stations", [])
        stations_payload = [
            {
                "system_id": str(st.get("system_id") or st.get("id") or "").strip(),
                "lat": float(st.get("lat")) if st.get("lat") is not None else None,
                "lon": float(st.get("lon")) if st.get("lon") is not None else None,
            }
            for st in stations_raw
            if (st.get("system_id") or st.get("id")) and st.get("lat") is not None and st.get("lon") is not None
        ]
        station_names = [st["system_id"] for st in stations_payload if st.get("system_id")]
        station_chain = " ↔ ".join(station_names) if len(station_names) >= 2 else (station_names[0] if station_names else "")

        import json
        other_json = json.dumps({
            "stations": stations_payload,
            "stationChain": station_chain,
        })

        query = text("""
            INSERT INTO alerts (
                id,
                severity,
                status,
                description,
                location,
                created_at,
                alert_name,
                alert_type,
                other
            )
            VALUES (
                :id,
                :severity,
                :status,
                :description,
                ST_SetSRID(
                    ST_MakePoint(:lon, :lat),
                    4326
                ),
                NOW(),
                :alert_name,
                :alert_type,
                CAST(:other AS jsonb)
            )
        """)

        session.execute(
            query,
            {
                "id": str(uuid4()),

                "severity": "HIGH",

                "status": "NEW",

                "description":
                    f"RF emitter triangulated near "
                    f"{lat:.6f}, {lon:.6f}",

                "lat": lat,
                "lon": lon,

                "alert_name":
                    "RF TRIANGULATION",

                "alert_type":
                    "RF_GEOLOCATION",

                "other": other_json,
            },
        )

        session.commit()

        print("🚨 ALERT INSERTED")

    except Exception as e:

        session.rollback()

        print("❌ ALERT INSERT ERROR:", e)

    finally:
        session.close()

async def get_alert_calendar_data(
    db: AsyncSession,
    view: str,
    year: int | None = None,
    month: int | None = None,
):
    """
    Returns alert counts for:

    WEEK  -> heatmap matrix (day vs 4-hour slot)
    MONTH -> alert count per date
    YEAR  -> alert count per month
    """

    # ==========================
    # WEEK VIEW
    # ==========================
    if view.lower() == "week":

        query = text("""
            SELECT
                EXTRACT(ISODOW FROM created_at) AS day_no,

                CASE
                    WHEN EXTRACT(HOUR FROM created_at) < 4 THEN 0
                    WHEN EXTRACT(HOUR FROM created_at) < 8 THEN 1
                    WHEN EXTRACT(HOUR FROM created_at) < 12 THEN 2
                    WHEN EXTRACT(HOUR FROM created_at) < 16 THEN 3
                    WHEN EXTRACT(HOUR FROM created_at) < 20 THEN 4
                    ELSE 5
                END AS slot_no,

                COUNT(*) AS count

            FROM alerts

            WHERE created_at >= date_trunc('week', now())
              AND created_at < date_trunc('week', now()) + interval '7 days'

            GROUP BY day_no, slot_no
            ORDER BY day_no, slot_no
        """)

        result = await db.execute(query)
        rows = result.mappings().all()

        # 6 rows (time slots) x 7 cols (Mon-Sun)
        matrix = [[0 for _ in range(7)] for _ in range(6)]

        for row in rows:
            day_index = int(row["day_no"]) - 1
            slot_index = int(row["slot_no"])

            matrix[slot_index][day_index] = row["count"]

        return {
            "view": "week",
            "labels": [
                "00:00 - 04:00",
                "04:00 - 08:00",
                "08:00 - 12:00",
                "12:00 - 16:00",
                "16:00 - 20:00",
                "20:00 - 24:00",
            ],
            "days": [
                "Mon",
                "Tue",
                "Wed",
                "Thu",
                "Fri",
                "Sat",
                "Sun",
            ],
            "matrix": matrix,
        }

    # ==========================
    # MONTH VIEW
    # ==========================
    elif view.lower() == "month":

        if not year or not month:
            return {
                "view": "month",
                "data": [],
                "message": "year and month are required"
            }

        query = text("""
            SELECT
                DATE(created_at) AS day,
                COUNT(*) AS count
            FROM alerts
            WHERE EXTRACT(YEAR FROM created_at) = :year
              AND EXTRACT(MONTH FROM created_at) = :month
            GROUP BY DATE(created_at)
            ORDER BY day
        """)

        result = await db.execute(
            query,
            {
                "year": year,
                "month": month,
            },
        )

        rows = result.mappings().all()

        return {
            "view": "month",
            "data": [
                {
                    "day": str(row["day"]),
                    "count": row["count"],
                }
                for row in rows
            ],
        }

    # ==========================
    # YEAR VIEW
    # ==========================
    elif view.lower() == "year":

        if not year:
            return {
                "view": "year",
                "data": [],
                "message": "year is required"
            }

        query = text("""
            SELECT
                EXTRACT(MONTH FROM created_at) AS month_no,
                COUNT(*) AS count
            FROM alerts
            WHERE EXTRACT(YEAR FROM created_at) = :year
            GROUP BY month_no
            ORDER BY month_no
        """)

        result = await db.execute(
            query,
            {
                "year": year,
            },
        )

        rows = result.mappings().all()

        month_names = {
            1: "Jan",
            2: "Feb",
            3: "Mar",
            4: "Apr",
            5: "May",
            6: "Jun",
            7: "Jul",
            8: "Aug",
            9: "Sep",
            10: "Oct",
            11: "Nov",
            12: "Dec",
        }

        return {
            "view": "year",
            "data": [
                {
                    "month": month_names[int(row["month_no"])],
                    "monthNo": int(row["month_no"]),
                    "count": row["count"],
                }
                for row in rows
            ],
        }

    return {
        "view": view,
        "data": [],
    }


async def create_df_intersection_alert(db: AsyncSession, payload):
    """
    Creates or updates a DF_INTERSECTION alert with server-side spatial and temporal deduplication.
    """
    from datetime import datetime, timezone
    from uuid import uuid4

    now_utc = datetime.now(timezone.utc)
    point_wkt = WKTElement(f"POINT({payload.lon} {payload.lat})", srid=4326)

    query = (
        select(Alert)
        .where(Alert.alert_type == "DF_INTERSECTION")
        .where(Alert.status.in_(["NEW", "ACKNOWLEDGED", "IN_PROGRESS"]))
        .where(
            func.ST_DWithin(
                Alert.location,
                point_wkt,
                500.0,
            )
        )
    )
    result = await db.execute(query)
    existing_alert = result.scalars().first()

    df_distances = getattr(payload, "dfDistances", None)

    if existing_alert:
        existing_alert.last_seen = now_utc
        existing_alert.updated_at = now_utc
        if getattr(payload, "confidence", None) is not None:
            existing_alert.confidence = payload.confidence
        existing_alert.occurrence_count = (existing_alert.occurrence_count or 1) + 1
        if df_distances:
            current_other = dict(existing_alert.other) if existing_alert.other and isinstance(existing_alert.other, dict) else {}
            current_other["dfDistances"] = df_distances
            existing_alert.other = current_other
            flag_modified(existing_alert, "other")
        await db.commit()
        await db.refresh(existing_alert)
        alert_data = await get_alert_by_id(db, existing_alert.id)
        await manager.broadcast({
            "event": "alert_updated",
            "alert": alert_data,
        })
        return alert_data

    new_id = uuid4()
    description = (
        getattr(payload, "description", None)
        or f"DF Intersection at Lat: {payload.lat:.6f}, Lon: {payload.lon:.6f} between {payload.df1 or 'DF 1'} & {payload.df2 or 'DF 2'}"
    )

    other_payload = dict(getattr(payload, "other", None) or {})
    if df_distances:
        other_payload["dfDistances"] = df_distances

    from app.services.alert_management_service import resolve_alert_severity
    resolved_sev = await resolve_alert_severity(
        db=db,
        module_id="DIRECTION_FINDER",
        alert_type="DF_INTERSECTION",
        fallback_severity="CRITICAL",
    )

    new_alert = Alert(
        id=new_id,
        alert_name="DF INTERSECTION",
        alert_type="DF_INTERSECTION",
        severity=normalize_severity(resolved_sev),
        status="NEW",
        description=description,
        location=point_wkt,
        created_at=now_utc,
        updated_at=null(),
        last_seen=now_utc,
        confidence=getattr(payload, "confidence", 1.0) or 1.0,
        occurrence_count=1,
        other=other_payload if other_payload else None,
    )
    db.add(new_alert)
    await db.commit()
    await db.refresh(new_alert)
    alert_data = await get_alert_by_id(db, new_id)
    await manager.broadcast({
        "event": "alert_created",
        "alert": alert_data,
    })
    return alert_data



#aditya

from app.models import Alert
from app.repositories.alert_repository import AlertRepository


class AlertService:
    def __init__(self, alert_repository: AlertRepository):
        self.alert_repository = alert_repository

    async def get_my_assigned_alerts(
        self,
        user_id: UUID,
    ) -> list[Alert]:
        return await self.alert_repository.get_assigned_to_user(
            user_id=user_id
        )