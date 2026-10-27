"""Map Pop-up API.

Router → services → DB. Every operator-facing endpoint needs any authenticated
user (the same bar as the VMS read endpoints — operators are who see pop-ups).
The one exception is ``/api/cameras/stream-auth``: it is called by MediaMTX,
not a browser, and authenticates by the stream token itself.

Routes:
  GET  /api/cameras/nearest            nearest cameras for a location or an alert
  POST /api/cameras/stream-token       issue / refresh a short-lived stream token
  POST /api/cameras/stream-auth        MediaMTX ``authHTTPAddress`` hook
  GET  /api/map-popup/alerts/unacknowledged   restore list after a reload
  POST /api/map-popup/alerts/acknowledge-all  acknowledge every qualifying alert
"""

from __future__ import annotations

import logging
from typing import Optional
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app import audit
from app.database import AsyncSessionLocal, get_db
from app.deps import get_current_user_claims, session_user_id
from app.models_tracking import TrackingAlert
from app.services.alert_service import acknowledge_alert
from app.modules.vms.services.stream_service import get_stream_service

from ..config import settings
from ..services.nearest import Origin, find_nearest_cameras
from ..services.popup_alerts import (
    SOURCE_ALERT,
    SOURCE_TRACKING,
    alert_nearest_cameras,
    list_unacknowledged_popup_ids,
    list_unacknowledged_popups,
    load_alert,
)
from ..services.stream_token import issue_stream_token, verify_stream_token
from .schemas import (
    AcknowledgeAllResponse,
    NearestCamerasResponse,
    RestoreResponse,
    StreamAuthRequest,
    StreamTokenRequest,
    StreamTokenResponse,
)

logger = logging.getLogger(__name__)

cameras_router = APIRouter(prefix="/api/cameras", tags=["map-popup"])
popup_router = APIRouter(prefix="/api/map-popup", tags=["map-popup"])


@cameras_router.get("/nearest", response_model=NearestCamerasResponse)
async def nearest_cameras(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
    building_id: Optional[str] = Query(default=None),
    floor_id: Optional[str] = Query(default=None),
    alert_id: Optional[str] = Query(default=None, description="Resolve the location from this alert instead"),
    alert_source: str = Query(default=SOURCE_ALERT, pattern=f"^({SOURCE_ALERT}|{SOURCE_TRACKING})$"),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
):
    """Nearest available cameras: same floor, then same building, then by distance within the radius."""
    if alert_id:
        alert = await load_alert(db, alert_id, alert_source)
        if not alert:
            raise HTTPException(status_code=404, detail="Alert not found")
        location, ranked = await alert_nearest_cameras(db, alert)
        return {"location": location.to_dict() if location.known else None, "location_unknown": not location.known,
                "cameras": [r.to_dict() for r in ranked]}

    if (lat is None) != (lon is None):
        raise HTTPException(status_code=422, detail="lat and lon must be given together")
    if lat is None and not (building_id or floor_id):
        raise HTTPException(status_code=422, detail="Provide lat+lon, building_id/floor_id, or alert_id")

    ranked = await find_nearest_cameras(db, Origin(lat, lon, building_id, floor_id))
    known = lat is not None
    return {
        "location": {"lat": lat, "lon": lon, "building_id": building_id, "floor_id": floor_id, "source": "request"}
        if known else None,
        "location_unknown": not known,
        "cameras": [r.to_dict() for r in ranked],
    }


@cameras_router.post("/stream-token", response_model=StreamTokenResponse)
async def create_stream_token(
    body: StreamTokenRequest,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    """Issue (or refresh) a stream token for one camera on one alert.

    Refused unless the alert exists and is still unacknowledged, and the camera
    is currently one of that alert's nearest cameras. Call again before
    ``expires_at`` to refresh while the pop-up stays open.
    """
    alert = await load_alert(db, body.alert_id, body.alert_source)
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    if not alert["open"]:
        raise HTTPException(status_code=409, detail="Alert is no longer open")

    _location, ranked = await alert_nearest_cameras(db, alert)
    if body.camera_id not in {r.camera.id for r in ranked}:
        raise HTTPException(status_code=403, detail="Camera is not one of the nearest cameras for this alert")

    token, expires_at = issue_stream_token(
        camera_id=body.camera_id, alert_id=alert["id"], user_id=claims["sub"]
    )
    # Registers the MediaMTX path server-side (upstream credentials never leave
    # the backend) and returns path-only URLs; the token is the only secret here.
    stream = await get_stream_service().get_stream(body.camera_id, db)
    return {
        "camera_id": body.camera_id,
        "alert_id": alert["id"],
        "token": token,
        "expires_at": expires_at,
        "expires_in": settings.stream_token_ttl_seconds,
        "whep_url": f"{stream['whep_url']}?token={token}",
        "hls_url": f"{stream['hls_url']}?token={token}",
    }


@cameras_router.post("/stream-auth", include_in_schema=False)
async def stream_auth(body: StreamAuthRequest):
    """MediaMTX ``authHTTPAddress`` hook: allow a read only with a valid token for that path."""
    token = body.token or body.password or (parse_qs(body.query or "").get("token") or [""])[0]
    claims = verify_stream_token(token) if token else None
    path = (body.path or "").strip("/")
    if body.action not in ("read", "playback") or not claims or claims.get("path") != path:
        raise HTTPException(status_code=401, detail="Invalid stream token")
    return {}


@popup_router.get("/alerts/unacknowledged", response_model=RestoreResponse)
async def restore_unacknowledged(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
):
    """Unacknowledged alerts to re-show after a reload (volume filter + hard caps applied)."""
    return await list_unacknowledged_popups(db)


@popup_router.post("/alerts/acknowledge-all", response_model=AcknowledgeAllResponse)
async def acknowledge_all(
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    """Acknowledge (alerts) / resolve (tracking alerts) everything that qualifies
    for a pop-up, including alerts beyond the panel's restore cap.

    Each alert goes through the normal single-alert acknowledge, in its own
    session, so broadcasts, PIDS sync and row locking behave as for one click.
    An alert someone else already handled counts as done.
    """
    user_id = session_user_id(claims)
    alert_ids, tracking_ids = await list_unacknowledged_popup_ids(db)
    await db.rollback()  # end the read transaction; acknowledge_alert opens its own

    acknowledged = failed = 0
    for alert_id in alert_ids:
        try:
            async with AsyncSessionLocal() as session:
                await acknowledge_alert(session, alert_id, user_id)
            acknowledged += 1
        except HTTPException as exc:
            if exc.status_code in (400, 404):  # already acknowledged / gone
                acknowledged += 1
            else:
                failed += 1
        except Exception:
            logger.exception("map_popup.acknowledge_all failed alert=%s", alert_id)
            failed += 1

    if tracking_ids:
        async with AsyncSessionLocal() as session:
            await session.execute(
                update(TrackingAlert).where(TrackingAlert.id.in_(tracking_ids)).values(resolved=True)
            )
            await session.commit()
        acknowledged += len(tracking_ids)

    audit.log(
        "alert.acknowledge_all", "alert", None,
        {"acknowledged": acknowledged, "failed": failed, "source": "map_popup"},
    )
    return {"acknowledged": acknowledged, "failed": failed}
