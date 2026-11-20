import select
import uuid
# from app.models import Asset
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.schemas import AssetCreate, AssetRead, AssetUpdate
from app.services.asset_service import (
    create_asset,
    list_assets,
    update_asset,
    delete_asset,
    get_asset,
    get_asset_count,
)
from app.services.decodio_config_service import sync_decodio_config_from_asset
# from app.core.asset_appearance import AssetAppearance, read_appearances, save_appearance
import asyncio
from fastapi import HTTPException
import app.modules.pids.runtime as pids_runtime

from sqlalchemy import func
from sqlalchemy import select as se

router = APIRouter(prefix="/assets", tags=["assets"])


def _is_apu(row) -> bool:
	return (row.type or "").upper().replace("-", "_") == "APU"


def _sync_apu_connection(row, action: str) -> None:
	"""Connect the matching APU controller (single or dual axis) to a saved APU asset."""
	try:
		from app.services.apu import get_apu_manager
		from app.services.apu.dual_axis_manager import connect_dual_axis_asset, is_dual_axis_asset

		if is_dual_axis_asset(row):
			res = connect_dual_axis_asset(row)
			if not res.get("ok"):
				print(f"[DUAL-APU] Auto-connect on asset {action}: {res.get('error') or res}")
				return
			# Auto-home the azimuth drive once connected (ACTIVE assets only).
			if action == "create" and (getattr(row, "status", None) or "ACTIVE").upper() == "ACTIVE":
				try:
					from app.services.apu.dual_axis_manager import get_dual_axis_apu_manager
					get_dual_axis_apu_manager().controller.home_azimuth()
				except Exception as exc:
					print(f"[DUAL-APU] Auto-home on asset {action} error: {exc}")
			return

		apu_mgr = get_apu_manager()
		if getattr(row, "status", "ACTIVE") == "ACTIVE":
			aid = str(getattr(row, "id", "")) or None
			dev_code = str(getattr(row, "device_code", "") or "").strip()
			ip = str(getattr(row, "ip_address", "") or "").strip()
			baud = int(row.signal_source) if getattr(row, "signal_source", None) and str(row.signal_source).isdigit() else 9600
			slave = int(row.operator_id) if getattr(row, "operator_id", None) else 32

			if dev_code.upper() == "TCP" or (ip and not dev_code.upper().startswith("COM")):
				port = getattr(row, "port", None) or 4001
				target = f"{ip}:{port}" if ip else None
				if "sim" in str(getattr(row, "name", "")).lower() or getattr(row, "port", None) == 5004:
					apu_mgr.connect("simulator", sim_url=target, apu_id=aid)
				else:
					apu_mgr.connect("hardware", port=target, slave=slave, apu_id=aid)
			elif dev_code:
				apu_mgr.connect("hardware", port=dev_code, baudrate=baud, slave=slave, apu_id=aid)
			# Auto-home a newly added APU once it has connected.
			if action == "create":
				try:
					apu_mgr.home(aid)
				except Exception as exc:
					print(f"[APU] Auto-home on asset {action} error: {exc}")
		else:
			aid = str(getattr(row, "id", "")) or None
			apu_mgr.disconnect(aid)
	except Exception as exc:
		print(f"[APU] Auto-connect on asset {action} error: {exc}")


_apu_sync_tasks: set = set()


def _sync_apu_connection_in_background(row, action: str) -> None:
    """Connect the APU without holding up the save.

    Opening the drive link (TCP/serial handshake, simulator HTTP checks) can take
    several seconds, or until a timeout when the device is unreachable. The asset is
    already saved, so the HTTP response must not wait for it. The row is copied
    first because the request's database session closes when the response is sent.
    """
    from types import SimpleNamespace

    # `row` is a SQLAlchemy result Row (no __table__), so copy via its mapping.
    mapping = getattr(row, "_mapping", None)
    if mapping is not None:
        snapshot = SimpleNamespace(**dict(mapping))
    else:
        snapshot = SimpleNamespace(
            **{column.key: getattr(row, column.key, None) for column in row.__table__.columns}
        )

    async def _run() -> None:
        try:
            await asyncio.to_thread(_sync_apu_connection, snapshot, action)
        except Exception as exc:  # noqa: BLE001
            print(f"[APU] Background connect on asset {action} error: {exc}")

    task = asyncio.create_task(_run())
    _apu_sync_tasks.add(task)
    task.add_done_callback(_apu_sync_tasks.discard)


def _to_asset_read(row):
	return AssetRead(
		# marker_color=(appearance or {}).get('color'),
		# marker_icon=(appearance or {}).get('icon'),
		id=row.id,
		name=row.name,
		type=row.type,
		status=row.status,
        icon=getattr(row, "icon", None),
        color=getattr(row, "color", None),
		latitude=float(row.latitude) if row.latitude is not None else None,
		longitude=float(row.longitude) if row.longitude is not None else None,
		height_m=row.height_m,
		range_m=row.range_m,
		bearing_deg=row.bearing_deg,
		fov_deg=getattr(row, "fov_deg", None),
		signal_source=getattr(row, "signal_source", None),
		frequency=getattr(row, "frequency", None),
		ip_address=getattr(row, "ip_address", None),
		port=getattr(row, "port", None),
		operator_id=getattr(row, "operator_id", None),
		device_code=getattr(row, "device_code", None),
		apu_connection_type=getattr(row, "apu_connection_type", None),
		apu_el_port=getattr(row, "apu_el_port", None),
		apu_range_factor=getattr(row, "apu_range_factor", None),
		df_radius_m=getattr(row, "df_radius_m", None),
		tcp_port=getattr(row, "tcp_port", None),
		circle_range_km=getattr(row, "circle_range_km", None),
		connection_status=getattr(row, "connection_status", None),
		health_status=getattr(row, "health_status", None),
		last_seen_at=getattr(row, "last_seen_at", None),
		created_at=row.created_at,
		updated_at=getattr(row, "updated_at", None),
	)

def _to_asset_read_apu(row):
	return AssetRead(
		# marker_color=(appearance or {}).get('color'),
		# marker_icon=(appearance or {}).get('icon'),
		id=row.id,
		name=row.name,
		type=row.type,
		status=row.status,
        # icon=getattr(row, "icon", None),
        # color=getattr(row, "color", None),
		# latitude=float(row.latitude) if row.latitude is not None else None,
		# longitude=float(row.longitude) if row.longitude is not None else None,
		# height_m=row.height_m,
		# range_m=row.range_m,
		# bearing_deg=row.bearing_deg,
		# fov_deg=getattr(row, "fov_deg", None),
		# signal_source=getattr(row, "signal_source", None),
		# frequency=getattr(row, "frequency", None),
		# ip_address=getattr(row, "ip_address", None),
		# port=getattr(row, "port", None),
		# operator_id=getattr(row, "operator_id", None),
		# device_code=getattr(row, "device_code", None),
		# apu_connection_type=getattr(row, "apu_connection_type", None),
		# apu_el_port=getattr(row, "apu_el_port", None),
		# df_radius_m=getattr(row, "df_radius_m", None),

		# created_at=row.created_at,

	)


@router.post("", response_model=AssetRead, include_in_schema=False)
@router.post("/", response_model=AssetRead)
async def create(
    request: Request,
    data: AssetCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    row = await create_asset(data, db)
    if (row.type or "").upper().replace("-", "_") == "SIGNAL_ANALYZER":
        await sync_decodio_config_from_asset(db, row, app=request.app)
    if row.type == "PIDS_NODE" and pids_runtime._manager:
        await pids_runtime._manager.start_runtime(row)
    if _is_apu(row):
        _sync_apu_connection_in_background(row, "create")

    if (row.type or "").upper() == "RADAR":
        from app.radar.radar_tcp_manager import radar_tcp_manager
        await radar_tcp_manager.start_listener(row)
    return _to_asset_read(row)


@router.put("/{asset_id}", response_model=AssetRead)
async def update(
    request: Request,
    asset_id: uuid.UUID,
    data: AssetUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    row = await update_asset(asset_id, data, db)
    if (row.type or "").upper().replace("-", "_") == "SIGNAL_ANALYZER":
        await sync_decodio_config_from_asset(db, row, app=request.app)
    if row.type == "PIDS_NODE" and pids_runtime._manager:
        if getattr(row, "status", "ACTIVE") == "ACTIVE":
            # (Re)start the TCP connection for active assets
            await pids_runtime._manager.start_runtime(row)
        else:
            # Asset was set to INACTIVE — tear down any existing TCP connection
            await pids_runtime._manager.stop_runtime(row.id)
    if _is_apu(row):
        _sync_apu_connection_in_background(row, "update")

    if (row.type or "").upper() == "RADAR":
        from app.radar.radar_tcp_manager import radar_tcp_manager
        await radar_tcp_manager.restart_listener(row)
    return _to_asset_read(row)


@router.delete("/{asset_id}")
async def remove(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    from app.models import Asset
    from sqlalchemy import select
    result = await db.execute(select(Asset).where(Asset.id == asset_id))
    asset = result.scalar_one_or_none()
    
    await delete_asset(asset_id, db)
    
    if asset and asset.type == "PIDS_NODE" and pids_runtime._manager:
        await pids_runtime._manager.stop_runtime(asset_id)

    if asset and _is_apu(asset):
        from app.services.apu.dual_axis_manager import get_dual_axis_apu_manager, is_dual_axis_asset
        if is_dual_axis_asset(asset):
            await asyncio.to_thread(get_dual_axis_apu_manager().disconnect)
    if asset and (asset.type or "").upper() == "RADAR":
        from app.radar.radar_tcp_manager import radar_tcp_manager
        await radar_tcp_manager.stop_listener(asset_id)
        
    return {"status": "ok"}


@router.get("", response_model=list[AssetRead], include_in_schema=False)
@router.get("/", response_model=list[AssetRead])
async def list_all(
    exclude_unselected_cameras: bool = False,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    rows = await list_assets(db, exclude_unselected_cameras=exclude_unselected_cameras)
    # appearances = await asyncio.to_thread(read_appearances)
    # return [_to_asset_read(row, appearances.get(str(row.id), {})) for row in rows]
    return [_to_asset_read(row) for row in rows]


@router.get("/apu", response_model=list[AssetRead])
async def list_apu_assets(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    """List APU assets for the APU selection dropdown."""
    from app.models import Asset

    result = await db.execute(
        se(Asset)
        .where(func.upper(Asset.type) == "APU")
        .order_by(Asset.name.asc())
    )

    rows = result.scalars().all()

    return [_to_asset_read_apu(row) for row in rows]


@router.get("/{asset_id}", response_model=AssetRead)
async def get_by_id(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    row = await get_asset(asset_id, db)
    return _to_asset_read(row)


@router.get("/count")
async def asset_count(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    total_assets = await get_asset_count(db)

    return {
        "total_assets": total_assets
    }
