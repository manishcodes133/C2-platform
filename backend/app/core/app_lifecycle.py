import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Dict

# import select
from sqlalchemy import select
from fastapi import FastAPI

from app.config import settings
from app.database import AsyncSessionLocal
from app.integrations.crfs.service import CrfsIngestService
from app.integrations.decodio.service import DecodioIntegrationService
from app.integrations.sms.stream_worker import SmsStreamWorkerService
from app.integrations.tcp_listener.service import TcpListenerService
from app.services.decodio_config_service import ensure_decodio_config
from app.services.jammer_service import ensure_default_jammer

logger = logging.getLogger(__name__)


@dataclass
class _DecodioSnapshot:
    """Plain-Python snapshot of DecodioApiConfig — safe to use after session closes."""
    enabled: bool
    host: str
    port: int
    connect_timeout_seconds: float
    read_timeout_seconds: float
    heartbeat_interval_seconds: int
    reconnect_max_seconds: int
    ack_timeout_seconds: float
    json_format: str
    event_aliases: Dict[str, Any] = field(default_factory=dict)


def _snapshot_decodio_config(config) -> _DecodioSnapshot:
    """Materialize all ORM attributes into a plain dataclass while session is open."""
    return _DecodioSnapshot(
        enabled=config.enabled,
        host=config.host,
        port=config.port,
        connect_timeout_seconds=config.connect_timeout_seconds,
        read_timeout_seconds=config.read_timeout_seconds,
        heartbeat_interval_seconds=config.heartbeat_interval_seconds,
        reconnect_max_seconds=config.reconnect_max_seconds,
        ack_timeout_seconds=config.ack_timeout_seconds,
        json_format=config.json_format,
        event_aliases=dict(config.event_aliases) if config.event_aliases else {},
    )


def build_decodio_service(config: _DecodioSnapshot) -> DecodioIntegrationService:
    """Build DecodioIntegrationService from a session-independent snapshot."""
    return DecodioIntegrationService(
        enabled=config.enabled,
        host=config.host,
        port=config.port,
        connect_timeout=config.connect_timeout_seconds,
        read_timeout=config.read_timeout_seconds,
        heartbeat_interval=config.heartbeat_interval_seconds,
        reconnect_max_seconds=config.reconnect_max_seconds,
        ack_timeout_seconds=config.ack_timeout_seconds,
        json_format=config.json_format,
        event_aliases=config.event_aliases,
    )


# async def initialize_runtime_services(app: FastAPI) -> None:
#     async with AsyncSessionLocal() as session:
#         decodio_config = await ensure_decodio_config(session)
#         await ensure_default_jammer(session)

#     app.state.decodio_service = build_decodio_service(decodio_config)
#     await app.state.decodio_service.start()

#     app.state.tcp_listener_service = TcpListenerService(
#         enabled=settings.TCP_LISTENER_ENABLED,
#         host=settings.TCP_LISTENER_HOST,
#         # port=settings.TCP_LISTENER_PORT,
#         port = 9500,
#         idle_timeout_seconds=settings.TCP_LISTENER_IDLE_TIMEOUT_SECONDS,
#         max_line_bytes=settings.TCP_LISTENER_MAX_LINE_BYTES,
#     )
#     await app.state.tcp_listener_service.start()

#     app.state.crfs_ingest_service = CrfsIngestService(
#         enabled=settings.CRFS_ENABLED,
#         host=settings.CRFS_HOST,
#         port=settings.CRFS_PORT,
#         idle_timeout_seconds=settings.CRFS_IDLE_TIMEOUT_SECONDS,
#         max_message_bytes=settings.CRFS_MAX_MESSAGE_BYTES,
#         length_endian=settings.CRFS_LENGTH_ENDIAN,
#         signal_power_alert_threshold=settings.CRFS_SIGNAL_POWER_ALERT_THRESHOLD,
#         aoa_delta_threshold_deg=settings.CRFS_AOA_DELTA_ALERT_THRESHOLD_DEG,
#         redis_url=settings.REDIS_URL,
#         redis_stream=settings.CRFS_REDIS_STREAM,
#     )
#     await app.state.crfs_ingest_service.start()

#     app.state.sms_stream_worker_service = SmsStreamWorkerService()
#     await app.state.sms_stream_worker_service.start()

from app.models import DirectionFinderProfile
from app.core.db_utils import check_column_exists, check_table_exists

async def initialize_runtime_services(app: FastAPI) -> None:
    decodio_snapshot: _DecodioSnapshot | None = None
    ports = []

    async with AsyncSessionLocal() as session:
        try:
            orm_config = await ensure_decodio_config(session)
            # Materialize all attributes NOW while session is still open.
            # This prevents DetachedInstanceError when build_decodio_service()
            # accesses fields after the session closes.
            decodio_snapshot = _snapshot_decodio_config(orm_config)
        except Exception as exc:
            logger.warning(
                "[startup] Failed to load Decodio config — Decodio service will be "
                "disabled for this session. TODO: Check decodio_api_config table and "
                "Alembic migrations. Error: %s", exc
            )

        # Jammer init handles its own schema errors internally.
        # TODO: Remove guard once Alembic migration chain is fully repaired
        #       (assets.location geometry, assets.device_code).
        await ensure_default_jammer(session)

        # Fetch DF listener ports — guarded against missing columns/tables.
        # TODO: Remove guards once migration 'add port to direction_finder_profiles' is applied.
        if check_table_exists("direction_finder_profiles") and check_column_exists(
            "direction_finder_profiles", "port"
        ):
            result = await session.execute(
                select(DirectionFinderProfile.port)
                .where(DirectionFinderProfile.port.isnot(None))
            )
            ports = [row[0] for row in result.fetchall()]
        else:
            logger.warning(
                "[startup] Skipping DF port query — 'direction_finder_profiles.port' "
                "column is absent. TCP listeners will not start until the schema "
                "migration is applied."
            )

    # ── Start Decodio service (outside session — uses plain snapshot) ──────────
    try:
        if decodio_snapshot is not None:
            app.state.decodio_service = build_decodio_service(decodio_snapshot)
            await app.state.decodio_service.start()
        else:
            logger.warning("[startup] Decodio service skipped — no config available.")
            app.state.decodio_service = None
    except Exception as exc:
        logger.warning("[startup] Decodio service failed to start: %s", exc)
        app.state.decodio_service = None

    # ── Start TCP listeners for DF profiles ───────────────────────────────────
    app.state.tcp_listener_services = []
    for port in set(ports):
        service = TcpListenerService(
            enabled=settings.TCP_LISTENER_ENABLED,
            host=settings.TCP_LISTENER_HOST,
            port=port,
            idle_timeout_seconds=settings.TCP_LISTENER_IDLE_TIMEOUT_SECONDS,
            max_line_bytes=settings.TCP_LISTENER_MAX_LINE_BYTES,
        )
        app.state.tcp_listener_services.append(service)

    results = await asyncio.gather(
        *[service.start() for service in app.state.tcp_listener_services],
        return_exceptions=True,
    )

    for service, result in zip(app.state.tcp_listener_services, results):
        if isinstance(result, Exception):
            logger.warning(
                "TCP listener service on %s:%s failed to start: %s",
                service.host,
                service.port,
                result,
            )


async def shutdown_runtime_services(app: FastAPI) -> None:
    await _stop_state_service(app, "decodio_service")
    await _stop_state_service(app, "tcp_listener_service")
    await _stop_state_service(app, "crfs_ingest_service")
    await _stop_state_service(app, "sms_stream_worker_service")


async def _stop_state_service(app: FastAPI, state_key: str) -> None:
    service = getattr(app.state, state_key, None)
    if service is not None:
        await service.stop()
