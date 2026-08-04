"""
VMS Configuration Service
=========================
Business logic for VMS configuration CRUD operations.
Handles password encryption and default configuration management.
"""

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.encryption import encrypt_password
# from ..models.configuration import VMSConfiguration

from app.models import VMSConfiguration
from ..schemas.configuration import (
    VMSConfigurationCreate,
    VMSConfigurationUpdate,
    VMSConfigurationResponse,
    VMSConfigurationListResponse,
    VMSConnectionTestResult,
)

logger = logging.getLogger(__name__)


class VMSConfigurationService:
    """Service for managing VMS configurations."""
    
    def __init__(self, db: AsyncSession):
        self.db = db
    
    # ─── CRUD Operations ──────────────────────────────────────────────────────
    
    async def list_configurations(self) -> VMSConfigurationListResponse:
        """Get all VMS configurations."""
        result = await self.db.execute(
            select(VMSConfiguration).order_by(VMSConfiguration.name)
        )
        configs = result.scalars().all()
        
        # Find default
        default_id = None
        for config in configs:
            if config.is_default:
                default_id = config.id
                break
        
        return VMSConfigurationListResponse(
            configurations=[self._to_response(c) for c in configs],
            total=len(configs),
            default_id=default_id,
        )
    
    async def get_configuration(self, config_id: UUID) -> Optional[VMSConfigurationResponse]:
        """Get a single configuration by ID."""
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        config = result.scalar_one_or_none()
        
        if not config:
            return None
        
        return self._to_response(config)
    
    async def get_default_configuration(self) -> Optional[VMSConfiguration]:
        """Get the default configuration (raw model for internal use)."""
        result = await self.db.execute(
            select(VMSConfiguration).where(
                VMSConfiguration.is_default == True,
                VMSConfiguration.is_enabled == True,
            )
        )
        return result.scalar_one_or_none()
    
    async def get_configuration_by_name(self, name: str) -> Optional[VMSConfiguration]:
        """Get configuration by name."""
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.name == name)
        )
        return result.scalar_one_or_none()
    
    async def create_configuration(self, data: VMSConfigurationCreate) -> VMSConfigurationResponse:
        """Create a new VMS configuration."""
        # Check for duplicate name
        existing = await self.get_configuration_by_name(data.name)
        if existing:
            raise ValueError(f"Configuration with name '{data.name}' already exists")
        
        # If this is the first config or marked as default, handle default logic
        if data.is_default:
            await self._clear_default()
        
        # Create configuration
        config = VMSConfiguration(
            name=data.name,
            description=data.description,
            provider=data.provider,
            protocol=data.protocol,
            host=data.host,
            api_port=data.api_port,
            stream_port=data.stream_port,
            streaming_port=data.streaming_port,
            websocket_port=data.websocket_port,
            onvif_port=data.onvif_port,
            base_path=data.base_path,
            api_version=data.api_version,
            username=data.username,
            encrypted_password=encrypt_password(data.password) if data.password else None,
            authentication_type=data.authentication_type,
            client_id=data.client_id,
            connection_timeout=data.connection_timeout,
            read_timeout=data.read_timeout,
            retry_count=data.retry_count,
            retry_delay=data.retry_delay,
            ssl_verify=data.ssl_verify,
            is_enabled=data.is_enabled,
            is_default=data.is_default,
        )
        
        self.db.add(config)
        await self.db.commit()
        await self.db.refresh(config)
        
        logger.info(f"Created VMS configuration: {config.name} (provider={config.provider})")
        
        return self._to_response(config)
    
    async def update_configuration(
        self, 
        config_id: UUID, 
        data: VMSConfigurationUpdate
    ) -> Optional[VMSConfigurationResponse]:
        """Update an existing configuration."""
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        config = result.scalar_one_or_none()
        
        if not config:
            return None
        
        # Check for duplicate name if name is being changed
        update_data = data.model_dump(exclude_unset=True)
        
        if "name" in update_data and update_data["name"] != config.name:
            existing = await self.get_configuration_by_name(update_data["name"])
            if existing:
                raise ValueError(f"Configuration with name '{update_data['name']}' already exists")
        
        # Handle password separately
        if "password" in update_data:
            password = update_data.pop("password")
            if password:
                config.encrypted_password = encrypt_password(password)

        # Update other fields
        for key, value in update_data.items():
            if hasattr(config, key):
                setattr(config, key, value)
        
        await self.db.commit()
        await self.db.refresh(config)
        
        logger.info(f"Updated VMS configuration: {config.name}")
        
        return self._to_response(config)
    
    async def delete_configuration(self, config_id: UUID) -> bool:
        """Delete a configuration."""
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        config = result.scalar_one_or_none()
        
        if not config:
            return False
        
        name = config.name
        was_default = config.is_default
        
        await self.db.delete(config)
        await self.db.commit()
        
        # If deleted config was default, set another as default
        if was_default:
            await self._set_first_as_default()
        
        logger.info(f"Deleted VMS configuration: {name}")
        
        return True
    
    async def set_default(self, config_id: UUID) -> Optional[VMSConfigurationResponse]:
        """Set a configuration as the default."""
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        config = result.scalar_one_or_none()
        
        if not config:
            return None
        
        # Clear other defaults
        await self._clear_default()
        
        # Set this as default
        config.is_default = True
        await self.db.commit()
        await self.db.refresh(config)
        
        logger.info(f"Set default VMS configuration: {config.name}")
        
        return self._to_response(config)
    
    # ─── Connection Testing ───────────────────────────────────────────────────
    
    async def test_connection(self, config_id: UUID) -> VMSConnectionTestResult:
        """Run a rich connection test against a stored configuration.

        Returns granular diagnostics (transport status, auth status, server
        version, camera count, response time) suitable for direct display in
        the Admin → Assets → VMS UI. Credentials are never echoed back.
        """
        result_row = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        config = result_row.scalar_one_or_none()

        tested_at = datetime.now(timezone.utc)

        if not config:
            return VMSConnectionTestResult(
                success=False,
                connection_status="failed",
                authentication_status="unknown",
                provider="unknown",
                tested_at=tested_at,
                message="Configuration not found",
                error="Configuration not found",
            )

        # Import inside the method to keep service decoupled from adapter at module load.
        from ..adapters.factory import VMSProviderFactory
        from .vms_service import measure_provider_probe

        provider = VMSProviderFactory.create(config)
        try:
            probe = await measure_provider_probe(provider)
        finally:
            close = getattr(provider, "close", None)
            if callable(close):
                try:
                    await close()
                except Exception as exc:  # noqa: BLE001
                    logger.debug("Provider close after test failed: %s", exc)

        server_info = probe.get("server_info") or {}
        server_version = server_info.get("server_version")
        api_version = server_info.get("api_version") or config.api_version

        success = (
            probe["connection_status"] == "ok"
            and probe["authentication_status"] == "ok"
        )

        # Persist the outcome on the configuration row.
        if success:
            config.last_connected_at = tested_at
            config.last_connection_error = None
            config.camera_count = probe["camera_count"]
            if server_version:
                config.server_version = server_version
            message = f"Successfully connected to {config.name}"
        else:
            config.last_connection_error = probe.get("error") or "Connection test failed"
            message = f"Connection failed: {config.last_connection_error}"
        await self.db.commit()

        return VMSConnectionTestResult(
            success=success,
            connection_status=probe["connection_status"],
            authentication_status=probe["authentication_status"],
            provider=config.provider,
            server_version=server_version or config.server_version,
            api_version=api_version,
            camera_count=probe["camera_count"],
            response_time_ms=probe["response_time_ms"],
            tested_at=tested_at,
            message=message,
            error=probe.get("error"),
            details={"cameras_sample": probe.get("cameras_sample", [])},
        )
    
    # ─── Helper Methods ───────────────────────────────────────────────────────
    
    async def _clear_default(self) -> None:
        """Clear the is_default flag from all configurations."""
        await self.db.execute(
            update(VMSConfiguration).values(is_default=False)
        )
    
    async def _set_first_as_default(self) -> None:
        """Set the first enabled configuration as default."""
        result = await self.db.execute(
            select(VMSConfiguration)
            .where(VMSConfiguration.is_enabled == True)
            .order_by(VMSConfiguration.created_at)
            .limit(1)
        )
        config = result.scalar_one_or_none()
        
        if config:
            config.is_default = True
            await self.db.commit()
    
    def _to_response(self, config: VMSConfiguration) -> VMSConfigurationResponse:
        """Convert model to response schema (without password)."""
        return VMSConfigurationResponse(
            id=config.id,
            name=config.name,
            description=config.description,
            provider=config.provider,
            protocol=config.protocol,
            host=config.host,
            api_port=config.api_port,
            stream_port=config.stream_port,
            streaming_port=config.streaming_port,
            websocket_port=config.websocket_port,
            onvif_port=config.onvif_port,
            base_path=config.base_path,
            api_version=config.api_version,
            username=config.username,
            has_password=bool(config.encrypted_password),
            authentication_type=config.authentication_type,
            client_id=getattr(config, "client_id", None),
            connection_timeout=config.connection_timeout,
            read_timeout=config.read_timeout,
            retry_count=config.retry_count,
            retry_delay=config.retry_delay,
            ssl_verify=config.ssl_verify,
            is_enabled=config.is_enabled,
            is_default=config.is_default,
            created_at=config.created_at,
            updated_at=config.updated_at,
            last_connected_at=config.last_connected_at,
            last_successful_sync_at=config.last_successful_sync_at,
            last_health_check_at=config.last_health_check_at,
            last_connection_error=config.last_connection_error,
            camera_count=config.camera_count,
            server_version=config.server_version,
        )


# ─── Dependency ───────────────────────────────────────────────────────────────

def get_configuration_service(db: AsyncSession) -> VMSConfigurationService:
    """FastAPI dependency for configuration service."""
    return VMSConfigurationService(db)
