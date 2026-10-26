"""Keeps TCP connections for Direction Finder profiles in sync with the database.

For every DF profile that has a port:
- a listener is opened on that port (devices that push to the platform), and
- if the profile IP is a remote host, or the port is already taken locally by the
  device itself, the platform also connects out to <ip>:<port> (devices that serve).

Reconciles on a timer and immediately when a profile is created/updated/deleted,
so no backend restart is needed.
"""

import asyncio
import ipaddress
import socket

from sqlalchemy import select

from app.config import settings
from app.database import AsyncSessionLocal
from app.integrations.tcp_listener.service import TcpListenerService
from app.logging_config import logger
from app.models import DirectionFinderProfile

RECONCILE_INTERVAL_SECONDS = 10


def _is_local_host(host: str | None) -> bool:
    if not host:
        return True
    host = host.strip()
    if host.lower() in {"localhost", "0.0.0.0", "::", "::1"}:
        return True
    try:
        if ipaddress.ip_address(host).is_loopback:
            return True
    except ValueError:
        pass
    try:
        local_ips = {info[4][0] for info in socket.getaddrinfo(socket.gethostname(), None)}
        return host in local_ips
    except OSError:
        return False


class DfConnectionManager:
    def __init__(self) -> None:
        self._listeners: dict[int, TcpListenerService] = {}
        self._clients: dict[tuple[str, int], asyncio.Task] = {}
        self._task: asyncio.Task | None = None
        self._wake = asyncio.Event()
        self._lock = asyncio.Lock()

    def request_reconcile(self) -> None:
        self._wake.set()

    async def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run(), name="df-connection-manager")

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None
        async with self._lock:
            for task in self._clients.values():
                task.cancel()
            await asyncio.gather(*self._clients.values(), return_exceptions=True)
            self._clients.clear()
            for service in self._listeners.values():
                await service.stop()
            self._listeners.clear()

    async def _run(self) -> None:
        while True:
            try:
                await self.reconcile()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("DF connection reconcile failed: %s", exc)
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=RECONCILE_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                pass
            self._wake.clear()

    async def _desired(self) -> tuple[set[int], set[tuple[str, int]]]:
        async with AsyncSessionLocal() as session:
            rows = (
                await session.execute(
                    select(DirectionFinderProfile.primary_ipv4, DirectionFinderProfile.port).where(
                        DirectionFinderProfile.port.isnot(None)
                    )
                )
            ).all()
        ports: set[int] = set()
        remotes: set[tuple[str, int]] = set()
        for ip, port in rows:
            ports.add(int(port))
            ip = (ip or "").strip()
            if ip and not _is_local_host(ip):
                remotes.add((ip, int(port)))
        return ports, remotes

    async def reconcile(self) -> None:
        ports, remotes = await self._desired()
        async with self._lock:
            # Listeners
            for port in list(self._listeners):
                if port not in ports:
                    await self._listeners.pop(port).stop()
            for port in ports:
                service = self._listeners.get(port)
                if service is None:
                    service = TcpListenerService(
                        enabled=settings.TCP_LISTENER_ENABLED,
                        host=settings.TCP_LISTENER_HOST,
                        port=port,
                        idle_timeout_seconds=settings.TCP_LISTENER_IDLE_TIMEOUT_SECONDS,
                        max_line_bytes=settings.TCP_LISTENER_MAX_LINE_BYTES,
                    )
                    self._listeners[port] = service
                service._port_system_id = None  # re-read the port -> DF profile mapping
                if service._server is None and service.enabled:
                    await service.start()  # retries each cycle if the bind failed

            # Outbound clients: remote device IPs, plus local ports we could not bind
            # (a local device is already serving on that port).
            wanted = set(remotes)
            for port, service in self._listeners.items():
                if service.enabled and service._server is None:
                    wanted.add(("127.0.0.1", port))

            for key in list(self._clients):
                if key not in wanted or self._clients[key].done():
                    self._clients.pop(key).cancel()
            for host, port in wanted:
                if (host, port) not in self._clients:
                    service = self._listeners[port]
                    self._clients[(host, port)] = asyncio.create_task(
                        service.stream_from(host, port), name=f"df-client:{host}:{port}"
                    )
                    logger.info("DF outbound stream scheduled for %s:%s", host, port)


df_connection_manager = DfConnectionManager()
