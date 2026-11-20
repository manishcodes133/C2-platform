from abc import ABC, abstractmethod
import logging
import asyncio
from typing import Any
from app.services.signal_control_service import signal_control_state
from app.services.external_simulator_client import ExternalSignalAnalyzerClient
from app.database import AsyncSessionLocal
from app.services.signal_analyzer_service import save_external_signal_record, enrich_external_signal_record

logger = logging.getLogger(__name__)

async def handle_external_simulator_message(message: dict[str, Any]) -> None:
    command = message.get("command")
    async with AsyncSessionLocal() as db:
        try:
            if command == "modifyStream":
                await save_external_signal_record(db, message)
            elif command == "callInfo":
                await enrich_external_signal_record(db, message)
            else:
                logger.debug(f"Ignored unknown simulator command: {command}")
        except Exception as exc:
            logger.error(f"Error processing external simulator message: {exc}", exc_info=True)


class BaseReceiverAdapter(ABC):
    @abstractmethod
    async def connect(self, host: str | None, port: int | None) -> None:
        """Connect to the signal source."""
        pass

    @abstractmethod
    async def disconnect(self) -> None:
        """Disconnect from the signal source."""
        pass


class SimulatorAdapter(BaseReceiverAdapter):
    async def connect(self, host: str | None, port: int | None) -> None:
        logger.info("Connecting to Simulator source (starting internal simulator stream)...")
        await signal_control_state.start_stream()

    async def disconnect(self) -> None:
        logger.info("Disconnecting from Simulator source (stopping internal simulator stream)...")
        await signal_control_state.stop_stream()


class USRPAdapter(BaseReceiverAdapter):
    async def connect(self, host: str | None, port: int | None) -> None:
        logger.info("Connecting USRP hardware (No-op placeholder)...")

    async def disconnect(self) -> None:
        logger.info("Disconnecting USRP hardware (No-op placeholder)...")


class GNURadioAdapter(BaseReceiverAdapter):
    async def connect(self, host: str | None, port: int | None) -> None:
        logger.info("Connecting to GNU Radio sink (No-op placeholder)...")

    async def disconnect(self) -> None:
        logger.info("Disconnecting from GNU Radio sink (No-op placeholder)...")


class DecodioAdapter(BaseReceiverAdapter):
    async def connect(self, host: str | None, port: int | None) -> None:
        from app.core.app_lifecycle import get_decodio_service_instance
        from app.licensing.runtime import require_capabilities
        await require_capabilities("decodio")
        service = get_decodio_service_instance()
        if service is None:
            raise ValueError("Configure an active signal analyzer asset first")
        if not host or port is None or not 1 <= port <= 65534:
            raise ValueError("A host and control port between 1 and 65534 are required")
        reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=service.connect_timeout)
        writer.close()
        await writer.wait_closed()
        await service.apply_runtime_config(
            enabled=True, host=host, port=port,
            connect_timeout=service.connect_timeout, read_timeout=service.read_timeout,
            heartbeat_interval=service.heartbeat_interval,
            reconnect_max_seconds=service.reconnect_max_seconds,
            ack_timeout_seconds=service.ack_timeout_seconds,
            json_format=service.json_format, event_aliases=service.event_aliases,
        )

    async def disconnect(self) -> None:
        from app.core.app_lifecycle import get_decodio_service_instance
        service = get_decodio_service_instance()
        if service is not None:
            await service.stop()


class ExternalSimulatorAdapter(BaseReceiverAdapter):
    def __init__(self) -> None:
        self.client = ExternalSignalAnalyzerClient(on_message=handle_external_simulator_message)
        self.proc: Any = None

    async def stop_simulator_process(self) -> None:
        if self.proc:
            try:
                self.proc.terminate()
                await self.proc.wait()
            except Exception:
                pass
            self.proc = None

    async def connect(self, host: str | None, port: int | None) -> None:
        if not host or port is None:
            raise ValueError("Host and port must be specified for external simulator")
        logger.info(f"Connecting to External Simulator at {host}:{port}...")

        # Auto-start simulator script if host is local
        if host in ("127.0.0.1", "localhost"):
            await self.stop_simulator_process()
            try:
                import sys
                import os
                import asyncio
                # Locate script path relative to workspace/backend
                script_path = os.path.join("tools", "external_sig_analyzer_simulator.py")
                if not os.path.exists(script_path):
                    script_path = os.path.join(os.path.dirname(__file__), "..", "..", "tools", "external_sig_analyzer_simulator.py")

                logger.info(f"Launching external simulator subprocess: {sys.executable} {script_path} {port}")
                self.proc = await asyncio.create_subprocess_exec(
                    sys.executable,
                    script_path,
                    str(port),
                    stdout=asyncio.subprocess.DEVNULL,
                    stderr=asyncio.subprocess.DEVNULL
                )
                # Give the simulator a moment to bind to the port
                await asyncio.sleep(0.5)
            except Exception as proc_exc:
                logger.error(f"Failed to auto-start external simulator process: {proc_exc}")

        from app.services.signal_analyzer_service import clear_logged_device_ids
        clear_logged_device_ids()
        await self.client.start(host, port)

    async def disconnect(self) -> None:
        logger.info("Disconnecting from External Simulator...")
        await self.client.stop()
        await self.stop_simulator_process()

        async with AsyncSessionLocal() as db:
            try:
                from sqlalchemy import update
                from app.models import Receiver
                await db.execute(
                    update(Receiver)
                    .filter(Receiver.receiver_type == "EXTERNAL_SIMULATOR")
                    .values(status="DISCONNECTED", connection_status="OFFLINE")
                )
                await db.commit()
                logger.info("Updated EXTERNAL_SIMULATOR receiver status to OFFLINE in database.")
            except Exception as exc:
                logger.error(f"Failed to update receiver status to OFFLINE on disconnect: {exc}")


class ReceiverSessionManager:
    def __init__(self) -> None:
        self.adapters: dict[str, BaseReceiverAdapter] = {
            "simulator": SimulatorAdapter(),
            "usrp": USRPAdapter(),
            "gnuradio": GNURadioAdapter(),
            "decodio": DecodioAdapter(),
            "external_simulator": ExternalSimulatorAdapter(),
        }
        self.active_adapter: BaseReceiverAdapter | None = None

    async def connect_session(self, connection_type: str, host: str | None, port: int | None) -> None:
        adapter = self.adapters.get(connection_type.lower())
        if not adapter:
            raise ValueError(f"Unsupported connection type: {connection_type}")
        
        # If another adapter is active, disconnect it first
        if self.active_adapter:
            try:
                await self.active_adapter.disconnect()
            except Exception as exc:
                logger.error("Failed to disconnect existing adapter: %s", exc)

        self.active_adapter = None
        await adapter.connect(host, port)
        self.active_adapter = adapter

    async def disconnect_session(self) -> None:
        if self.active_adapter:
            await self.active_adapter.disconnect()
            self.active_adapter = None
        else:
            # The configured Decodio integration also starts during app startup.
            await self.adapters["decodio"].disconnect()


receiver_session_manager = ReceiverSessionManager()
