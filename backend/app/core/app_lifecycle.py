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
from app.integrations.df_stream import service as df_stream
from app.services.decodio_config_service import ensure_decodio_config
from app.services.jammer_service import ensure_default_jammer
from app.modules.pids.runtime import start_runtime as start_pids_runtime, stop_runtime as stop_pids_runtime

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


from app.models import DirectionFinderProfile, Asset
from app.core.db_utils import check_column_exists, check_table_exists

decodio_service_instance: DecodioIntegrationService | None = None


def get_decodio_service_instance() -> DecodioIntegrationService | None:
    return decodio_service_instance


async def initialize_runtime_services(app: FastAPI) -> None:
    from app.licensing.runtime import register
    global decodio_service_instance
    decodio_snapshot: _DecodioSnapshot | None = None
    ports = []

    async with AsyncSessionLocal() as session:
        try:
            orm_config = await ensure_decodio_config(session)
            decodio_snapshot = _snapshot_decodio_config(orm_config)
        except Exception as exc:
            logger.warning(
                "[startup] Failed to load Decodio config — Decodio service will be "
                "disabled for this session. Error: %s", exc
            )

        # Jammer init handles its own schema errors internally.
        # TODO: Remove guard once Alembic migration chain is fully repaired
        #       (assets.location geometry, assets.device_code).
        # await ensure_default_jammer(session)

        server_ports = []
        if check_table_exists("direction_finder_profiles") and check_column_exists(
            "direction_finder_profiles", "port"
        ):
            has_ip = check_column_exists("direction_finder_profiles", "primary_ipv4")
            if has_ip:
                result = await session.execute(
                    select(DirectionFinderProfile.port, DirectionFinderProfile.primary_ipv4)
                    .where(DirectionFinderProfile.port.isnot(None))
                )
                for port, ip in result.fetchall():
                    ip_str = (ip or "").strip()
                    if not ip_str or ip_str == "0.0.0.0":
                        server_ports.append(port)
            else:
                result = await session.execute(
                    select(DirectionFinderProfile.port)
                    .where(DirectionFinderProfile.port.isnot(None))
                )
                server_ports = [row[0] for row in result.fetchall()]
        else:
            logger.warning(
                "[startup] Skipping DF port query — 'direction_finder_profiles.port' "
                "column is absent."
            )

    # ── Start Decodio service ─────────────────────────────────────────────────
    try:
        if decodio_snapshot is not None:
            decodio_service_instance = build_decodio_service(decodio_snapshot)
            app.state.decodio_service = decodio_service_instance
            await register('decodio', ('decodio',), app.state.decodio_service.start, app.state.decodio_service.stop)
        else:
            logger.warning("[startup] Decodio service skipped — no config available.")
            decodio_service_instance = None
            app.state.decodio_service = None
    except Exception as exc:
        logger.warning("[startup] Decodio service failed to start: %s", exc)
        decodio_service_instance = None
        app.state.decodio_service = None

    # ── DF stream server (pushes DF data to connected TCP clients as JSON) ────
    df_stream.df_stream_server = df_stream.DfStreamServer(
        enabled=settings.DF_STREAM_ENABLED,
        host=settings.DF_STREAM_HOST,
        port=settings.DF_STREAM_PORT,
    )
    app.state.df_stream_server = df_stream.df_stream_server
    await register('df_stream', ('direction_finder',), df_stream.df_stream_server.start, df_stream.df_stream_server.stop)

    # ── Start TCP listeners for inbound DF profiles (0.0.0.0 / local) ─────────
    app.state.tcp_listener_services = []
    for port in set(server_ports):
        service = TcpListenerService(
            enabled=settings.TCP_LISTENER_ENABLED,
            host=settings.TCP_LISTENER_HOST,
            port=port,
            idle_timeout_seconds=settings.TCP_LISTENER_IDLE_TIMEOUT_SECONDS,
            max_line_bytes=settings.TCP_LISTENER_MAX_LINE_BYTES,
        )
        app.state.tcp_listener_services.append(service)

    for service in app.state.tcp_listener_services:
        await register(f'direction_finder:{service.port}', ('direction_finder', 'tcp_listener'), service.start, service.stop)

    # ── Start DF Outbound TCP Client Manager (connects to remote DF devices) ──
    from app.integrations.tcp_listener.client_manager import df_tcp_client_manager
    app.state.df_tcp_client_manager = df_tcp_client_manager
    await register(
        'df_tcp_client_manager',
        ('direction_finder',),
        df_tcp_client_manager.start,
        df_tcp_client_manager.stop,
    )

    # ── Start DF TCP Forwarder Stream Server (port 9300 for Hercules / clients) ──
    from app.services.df_tcp_forwarder import df_tcp_forwarder
    app.state.df_tcp_forwarder = df_tcp_forwarder
    async def _start_df_tcp_forwarder():
        await df_tcp_forwarder.start_server(settings.TCP_LISTENER_HOST, settings.TCP_LISTENER_PORT)

    await register(
        'df_tcp_forwarder',
        ('direction_finder',),
        _start_df_tcp_forwarder,
        df_tcp_forwarder.stop_server,
    )

    # Start PIDS multi-TCP runtimes
    try:
        await register('pids', ('pids',), start_pids_runtime, stop_pids_runtime)
    except Exception as exc:
        logger.warning("[startup] PIDS Manager failed to start: %s", exc)


async def shutdown_runtime_services(app: FastAPI) -> None:
    await _stop_state_service(app, "decodio_service")
    for service in getattr(app.state, "tcp_listener_services", []):
        await service.stop()
    await _stop_state_service(app, "df_tcp_client_manager")
    await _stop_state_service(app, "df_stream_server")
    if hasattr(app.state, "df_tcp_forwarder"):
        await app.state.df_tcp_forwarder.stop_server()
    await _stop_state_service(app, "crfs_ingest_service")
    await _stop_state_service(app, "sms_stream_worker_service")
    await stop_pids_runtime()


async def _stop_state_service(app: FastAPI, state_key: str) -> None:
    service = getattr(app.state, state_key, None)
    if service is not None:
        await service.stop()
