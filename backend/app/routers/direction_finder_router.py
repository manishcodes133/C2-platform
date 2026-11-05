import uuid
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.schemas import (
    DirectionFinderProfileCreate,
    DirectionFinderProfileRead,
    DirectionFinderProfileUpdate,
)
from app.services.direction_finder_service import (
    create_direction_finder_profile,
    delete_direction_finder_profile,
    export_direction_finder_profiles_csv,
    export_direction_finder_profiles_xml,
    get_direction_finder_profile,
    import_direction_finder_profiles_csv,
    import_direction_finder_profiles_xml,
    list_direction_finder_profiles,
    update_direction_finder_profile,
)

router = APIRouter(prefix="/direction-finders", tags=["direction-finders"])


def _to_direction_finder_profile_read(row) -> DirectionFinderProfileRead:
    payload = {column.name: getattr(row, column.name) for column in row.__table__.columns}
    payload["antenna_polarization_support"] = payload.get("antenna_polarization_support") or []
    payload["df_methods_supported"] = payload.get("df_methods_supported") or []
    payload["lever_arm_offset_m"] = payload.get("lever_arm_offset_m") or {}
    payload["transport_protocols"] = payload.get("transport_protocols") or []
    payload["message_protocols"] = payload.get("message_protocols") or []
    payload["data_format_profiles"] = payload.get("data_format_profiles") or []
    payload["geodetic_datum"] = payload.get("geodetic_datum") or "WGS84"
    payload["altitude_reference"] = payload.get("altitude_reference") or "MSL"
    payload["secure_boot_enabled"] = (
        True if payload.get("secure_boot_enabled") is None else payload.get("secure_boot_enabled")
    )
    return DirectionFinderProfileRead.model_validate(payload)


from app.integrations.tcp_listener.client_manager import df_tcp_client_manager


@router.post("", response_model=DirectionFinderProfileRead, include_in_schema=False)
@router.post("/", response_model=DirectionFinderProfileRead)
async def create(data: DirectionFinderProfileCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "write"))):
    try:
        row = await create_direction_finder_profile(data, db)
        df_tcp_client_manager.sync_from_database_background()
        return _to_direction_finder_profile_read(row)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/tcp-status")
async def get_tcp_devices_status(_claims: dict = Depends(require_permission("direction_finder", "read"))):
    """Check whether data is coming or not from remote Direction Finder devices."""
    return df_tcp_client_manager.get_device_status()


from app.services.df_tcp_forwarder import df_tcp_forwarder
from pydantic import BaseModel
from typing import Any


class DFTcpForwarderToggleRequest(BaseModel):
    system_id: str
    enabled: bool
    target_host: str | None = None
    target_port: int | None = None
    target_id: str


class DFTcpForwarderSendNowRequest(BaseModel):
    system_id: str
    reading: dict[str, Any]
    target_host: str | None = None
    target_port: int | None = None


@router.get("/tcp-forwarder/status")
async def get_df_tcp_forwarder_status(_claims: dict = Depends(require_permission("direction_finder", "read"))):
    """Get active status of DF TCP forwarder for all systems."""
    return df_tcp_forwarder.get_status()


@router.post("/tcp-forwarder/toggle")
async def toggle_df_tcp_forwarder(
    payload: DFTcpForwarderToggleRequest,
    _claims: dict = Depends(require_permission("direction_finder", "write")),
):
    """Enable or disable forwarding DF readings for a given system to a TCP target."""
    return df_tcp_forwarder.set_forwarding(
        system_id=payload.system_id,
        enabled=payload.enabled,
        host=payload.target_host,
        port=payload.target_port,
        target_id=payload.target_id
    )


@router.post("/tcp-forwarder/send-now")
async def send_now_df_tcp_forwarder(
    payload: DFTcpForwarderSendNowRequest,
    _claims: dict = Depends(require_permission("direction_finder", "write")),
):
    """Immediately forward a single DF reading to a TCP target."""
    success = await df_tcp_forwarder.send_immediate(
        system_id=payload.system_id,
        reading=payload.reading,
        host=payload.target_host,
        port=payload.target_port,
    )
    return {
        "ok": True,
        "sent": success,
        "system_id": payload.system_id,
        "clients_count": len(df_tcp_forwarder._clients),
    }



@router.get("", response_model=list[DirectionFinderProfileRead], include_in_schema=False)
@router.get("/", response_model=list[DirectionFinderProfileRead])
async def list_all(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "read"))):
    rows = await list_direction_finder_profiles(db)
    return [_to_direction_finder_profile_read(row) for row in rows]


@router.get("/{profile_id}", response_model=DirectionFinderProfileRead)
async def get_one(profile_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "read"))):
    row = await get_direction_finder_profile(profile_id, db)
    if row is None:
        raise HTTPException(status_code=404, detail="Direction finder profile not found")
    return _to_direction_finder_profile_read(row)


@router.patch("/{profile_id}", response_model=DirectionFinderProfileRead)
async def update(profile_id: uuid.UUID, data: DirectionFinderProfileUpdate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "write"))):
    try:
        row = await update_direction_finder_profile(profile_id, data, db)
        if row is None:
            raise HTTPException(status_code=404, detail="Direction finder profile not found")
        df_tcp_client_manager.sync_from_database_background()
        return _to_direction_finder_profile_read(row)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{profile_id}")
async def delete(profile_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "write"))):
    deleted = await delete_direction_finder_profile(profile_id, db)
    if not deleted:
        raise HTTPException(status_code=404, detail="Direction finder profile not found")
    df_tcp_client_manager.sync_from_database_background()
    return {"deleted": True}


@router.get("/export/csv")
async def export_csv(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "read"))):
    rows = await list_direction_finder_profiles(db)
    return PlainTextResponse(export_direction_finder_profiles_csv(rows), media_type="text/csv")


@router.get("/export/xml")
async def export_xml(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "read"))):
    rows = await list_direction_finder_profiles(db)
    return PlainTextResponse(export_direction_finder_profiles_xml(rows), media_type="application/xml")


@router.post("/import/csv")
async def import_csv(file: UploadFile = File(...), db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "write"))):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="CSV file required")
    content = (await file.read()).decode("utf-8")
    try:
        return await import_direction_finder_profiles_csv(content, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/import/xml")
async def import_xml(file: UploadFile = File(...), db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("direction_finder", "write"))):
    if not file.filename.lower().endswith(".xml"):
        raise HTTPException(status_code=400, detail="XML file required")
    content = (await file.read()).decode("utf-8")
    try:
        return await import_direction_finder_profiles_xml(content, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
