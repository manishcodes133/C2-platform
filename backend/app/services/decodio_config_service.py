from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Asset, DecodioApiConfig
from app.schemas import DecodioConfigRead, DecodioConfigUpdate


DEFAULT_EVENT_ALIASES = {
    "callInfo": ["callInfo", "call_info", "CALL_INFO"],
    "dataInfo": ["dataInfo", "data_info", "DATA_INFO"],
    "triggerUpdate": ["triggerUpdate", "trigger_update", "TRIGGER_UPDATE", "alert"],
    "slotInfo": ["slotInfo", "slot_info", "SLOT_INFO"],
    "laInfo": ["laInfo", "la_info", "LA_INFO"],
    "LiveChanged": ["LiveChanged", "liveChanged", "LIVE_CHANGED"],
}


def _to_read(config: DecodioApiConfig) -> DecodioConfigRead:
    return DecodioConfigRead(
        enabled=config.enabled,
        host=config.host,
        port=config.port,
        connect_timeout_seconds=config.connect_timeout_seconds,
        read_timeout_seconds=config.read_timeout_seconds,
        heartbeat_interval_seconds=config.heartbeat_interval_seconds,
        ack_timeout_seconds=config.ack_timeout_seconds,
        reconnect_max_seconds=config.reconnect_max_seconds,
        json_format=config.json_format,
        event_aliases=config.event_aliases or DEFAULT_EVENT_ALIASES,
        updated_at=config.updated_at,
    )


async def _get_active_signal_analyzer_asset(db: AsyncSession) -> Asset | None:
    result = await db.execute(
        select(Asset)
        .where(Asset.type == "SIGNAL_ANALYZER")
        .where(Asset.status == "ACTIVE")
        .order_by(Asset.created_at.desc())
        .limit(1)
    )
    return result.scalar_one_or_none()


async def ensure_decodio_config(db: AsyncSession) -> DecodioApiConfig:
    sa_asset = await _get_active_signal_analyzer_asset(db)

    default_host = getattr(settings, "DECODIO_HOST", "127.0.0.1")
    default_port = getattr(settings, "DECODIO_PORT", 12346)
    default_enabled = getattr(settings, "DECODIO_ENABLED", True)

    target_host = sa_asset.ip_address if (sa_asset and sa_asset.ip_address) else default_host
    target_port = sa_asset.port if (sa_asset and sa_asset.port) else default_port
    target_enabled = (sa_asset.status == "ACTIVE") if sa_asset else default_enabled

    result = await db.execute(select(DecodioApiConfig).limit(1))
    config = result.scalar_one_or_none()
    if config is not None:
        changed = False
        if target_host and config.host != target_host:
            config.host = target_host
            changed = True
        if target_port and config.port != target_port:
            config.port = target_port
            changed = True
        if not config.event_aliases:
            config.event_aliases = DEFAULT_EVENT_ALIASES
            changed = True
        if changed:
            await db.commit()
            await db.refresh(config)
        return config

    config = DecodioApiConfig(
        id=1,
        enabled=target_enabled,
        host=target_host,
        port=target_port,
        connect_timeout_seconds=getattr(settings, "DECODIO_CONNECT_TIMEOUT_SECONDS", 5.0),
        read_timeout_seconds=getattr(settings, "DECODIO_READ_TIMEOUT_SECONDS", 45.0),
        heartbeat_interval_seconds=getattr(settings, "DECODIO_HEARTBEAT_INTERVAL_SECONDS", 15),
        ack_timeout_seconds=getattr(settings, "DECODIO_ACK_TIMEOUT_SECONDS", 8.0),
        reconnect_max_seconds=getattr(settings, "DECODIO_RECONNECT_MAX_SECONDS", 60),
        json_format="auto",
        event_aliases=DEFAULT_EVENT_ALIASES,
    )
    db.add(config)
    await db.commit()
    await db.refresh(config)
    return config


async def sync_decodio_config_from_asset(db: AsyncSession, asset: Asset, app=None) -> DecodioConfigRead | None:
    if not asset or (asset.type or "").upper().replace("-", "_") != "SIGNAL_ANALYZER":
        return None

    config = await ensure_decodio_config(db)
    changed = False

    if asset.ip_address and config.host != asset.ip_address:
        config.host = asset.ip_address
        changed = True
    if asset.port and config.port != asset.port:
        config.port = asset.port
        changed = True

    is_active = (asset.status == "ACTIVE")
    if config.enabled != is_active:
        config.enabled = is_active
        changed = True

    if changed:
        await db.commit()
        await db.refresh(config)

    read_cfg = _to_read(config)

    if app is not None:
        service = getattr(app.state, "decodio_service", None)
        if service is not None:
            await service.apply_runtime_config(
                enabled=read_cfg.enabled,
                host=read_cfg.host,
                port=read_cfg.port,
                connect_timeout=read_cfg.connect_timeout_seconds,
                read_timeout=read_cfg.read_timeout_seconds,
                heartbeat_interval=read_cfg.heartbeat_interval_seconds,
                reconnect_max_seconds=read_cfg.reconnect_max_seconds,
                ack_timeout_seconds=read_cfg.ack_timeout_seconds,
                json_format=read_cfg.json_format,
                event_aliases=read_cfg.event_aliases,
            )

    return read_cfg


async def get_decodio_config(db: AsyncSession) -> DecodioConfigRead:
    config = await ensure_decodio_config(db)
    return _to_read(config)


async def update_decodio_config(db: AsyncSession, payload: DecodioConfigUpdate) -> DecodioConfigRead:
    config = await ensure_decodio_config(db)

    config.enabled = payload.enabled
    config.host = payload.host
    config.port = payload.port
    config.connect_timeout_seconds = payload.connect_timeout_seconds
    config.read_timeout_seconds = payload.read_timeout_seconds
    config.heartbeat_interval_seconds = payload.heartbeat_interval_seconds
    config.ack_timeout_seconds = payload.ack_timeout_seconds
    config.reconnect_max_seconds = payload.reconnect_max_seconds
    config.json_format = payload.json_format
    config.event_aliases = payload.event_aliases or DEFAULT_EVENT_ALIASES

    await db.commit()
    await db.refresh(config)
    return _to_read(config)

