"""
VMS Provider Factory
====================

Factory function for VMS providers. Reads VMS_PROVIDER from environment
to determine which provider to instantiate.

Supported providers:
- "mock" (default): MockVMSProvider for development/demo
- "i2v": I2VProvider for i2V VMS integration
- "milestone": MilestoneProvider for Milestone XProtect (placeholder)

Configuration:
    Set VMS_PROVIDER environment variable to select provider.
    
    For i2V:
        VMS_PROVIDER=i2v
        I2V_HTTPS_URL=https://203.190.139.10:9090
        I2V_HTTP_URL=http://203.190.139.10:8800
        I2V_RTSP_HOST=203.190.139.10
        I2V_RTSP_PORT=8801
        I2V_USERNAME=admin
        I2V_PASSWORD=secret
        I2V_VERIFY_SSL=false
    
    For Milestone (future):
        VMS_PROVIDER=milestone
        MILESTONE_HOST=milestone-server
        MILESTONE_USERNAME=admin
        MILESTONE_PASSWORD=secret

No frontend changes required when switching providers.

IMPORTANT: MockProvider fallback has been REMOVED.
If i2V is selected and fails to connect, an error will be raised.
This ensures real connection issues are visible, not hidden.
"""

import logging
import os
from typing import Optional

from .provider import VMSProvider
# from .mock_provider import MockVMSProvider
from .i2v_provider import I2VProvider
from .milestone_provider import MilestoneProvider
from .i2v_client import I2VClient, I2VClientError, get_i2v_client, close_i2v_client
from ..config import get_vms_config, clear_vms_config_cache

logger = logging.getLogger(__name__)

# Provider singleton cache
_provider_instance: Optional[VMSProvider] = None
_provider_initialization_error: Optional[str] = None


class VMSProviderError(Exception):
    """Exception raised when VMS provider fails to initialize."""
    pass


def get_vms_provider() -> VMSProvider:
    """
    Factory function for VMS provider.
    
    Returns a singleton provider instance based on VMS_PROVIDER env var.
    
    Returns:
        VMSProvider instance (MockVMSProvider, I2VProvider, or MilestoneProvider)
    
    Raises:
        VMSProviderError: If the selected provider fails to initialize
    """
    global _provider_instance, _provider_initialization_error
    
    if _provider_instance is not None:
        return _provider_instance
    
    if _provider_initialization_error is not None:
        raise VMSProviderError(_provider_initialization_error)
    
    config = get_vms_config()
    provider_type = config.provider
    
    logger.info("═══════════════════════════════════════════════════════════════")
    logger.info("  VMS PROVIDER INITIALIZATION")
    logger.info("═══════════════════════════════════════════════════════════════")
    logger.info(f"  VMS_PROVIDER from config: {provider_type}")
    logger.info(f"  VMS_PROVIDER env var raw: {os.getenv('VMS_PROVIDER', '<NOT SET>')}")
    
    try:
        if provider_type == "i2v":
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info("  INITIALIZING I2V PROVIDER")
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info(f"  Base URL: {config.i2v.base_url}")
            logger.info(f"  HTTPS URL: {config.i2v.https_url}")
            logger.info(f"  HTTP URL: {config.i2v.http_url}")
            logger.info(f"  RTSP: {config.i2v.rtsp_host}:{config.i2v.rtsp_port}")
            logger.info(f"  Username: {config.i2v.username}")
            logger.info(f"  Password: {'***' if config.i2v.password else '<EMPTY>'}")
            logger.info(f"  SSL Verify: {config.i2v.verify_ssl}")
            logger.info(f"  Timeout: {config.i2v.timeout}s")
            
            _provider_instance = I2VProvider(config=config.i2v)
            
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info("  ✅ I2V PROVIDER INITIALIZED SUCCESSFULLY")
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info(f"  Active VMS Provider: i2v")
            logger.info(f"  Provider Name: {_provider_instance.provider_name}")
        
        elif provider_type == "milestone":
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info("  INITIALIZING MILESTONE PROVIDER")
            logger.info("═══════════════════════════════════════════════════════════════")
            logger.info(f"  Host: {config.milestone.host}")
            
            _provider_instance = MilestoneProvider(
                host=config.milestone.host,
                username=config.milestone.username,
                password=config.milestone.password,
            )
            
            logger.info("  ✅ MILESTONE PROVIDER INITIALIZED")
            logger.info(f"  Active VMS Provider: milestone")
        
        # elif provider_type == "mock":
        #     logger.info("═══════════════════════════════════════════════════════════════")
        #     logger.warning("  INITIALIZING MOCK PROVIDER (development mode)")
        #     logger.info("═══════════════════════════════════════════════════════════════")
        #     logger.warning("  ⚠️  Set VMS_PROVIDER=i2v in .env for production")
            
        #     _provider_instance = MockVMSProvider()
        #     logger.info(f"  Active VMS Provider: mock")
        
        else:
            # Unknown provider - fail explicitly
            error_msg = f"Unknown VMS provider: '{provider_type}'. Valid options: mock, i2v, milestone"
            logger.error(f"  ❌ {error_msg}")
            _provider_initialization_error = error_msg
            raise VMSProviderError(error_msg)
        
        return _provider_instance
        
    except VMSProviderError:
        raise
    except Exception as e:
        error_msg = f"Failed to initialize {provider_type} provider: {str(e)}"
        logger.error("═══════════════════════════════════════════════════════════════")
        logger.error(f"  ❌ VMS PROVIDER INITIALIZATION FAILED")
        logger.error("═══════════════════════════════════════════════════════════════")
        logger.error(f"  Provider: {provider_type}")
        logger.error(f"  Error: {str(e)}")
        logger.exception("  Full traceback:")
        
        # Store the error so subsequent calls also fail
        _provider_initialization_error = error_msg
        raise VMSProviderError(error_msg) from e


def get_provider_status() -> dict:
    """
    Get current provider status without initializing.
    
    Returns detailed status about the VMS provider configuration
    and initialization state.
    """
    global _provider_instance, _provider_initialization_error
    
    config = get_vms_config()
    
    status = {
        "configured_provider": config.provider,
        "env_var_raw": os.getenv("VMS_PROVIDER", "<NOT SET>"),
        "initialized": _provider_instance is not None,
        "initialization_error": _provider_initialization_error,
        "active_provider": None,
        "provider_details": {},
    }
    
    if _provider_instance is not None:
        status["active_provider"] = getattr(_provider_instance, 'provider_name', 'unknown')
        status["provider_class"] = _provider_instance.__class__.__name__
        
        # Add provider-specific details
        if config.provider == "i2v":
            status["provider_details"] = {
                "base_url": config.i2v.base_url,
                "https_url": config.i2v.https_url,
                "http_url": config.i2v.http_url,
                "rtsp_host": config.i2v.rtsp_host,
                "rtsp_port": config.i2v.rtsp_port,
                "username": config.i2v.username,
                "ssl_verify": config.i2v.verify_ssl,
            }
        elif config.provider == "mock":
            status["provider_details"] = {
                "mode": "development/demo",
                "cameras": "mock data",
            }
    
    return status


def reset_provider() -> None:
    """
    Reset the provider instance.
    
    Useful for testing or when configuration changes.
    Also clears the config cache so new values are loaded.
    """
    global _provider_instance, _provider_initialization_error
    _provider_instance = None
    _provider_initialization_error = None
    clear_vms_config_cache()
    logger.info("[VMS] Provider reset - will reinitialize on next access")


__all__ = [
    "VMSProvider",
    # "MockVMSProvider",
    "I2VProvider",
    "MilestoneProvider",
    "I2VClient",
    "I2VClientError",
    "VMSProviderError",
    "get_vms_provider",
    "get_provider_status",
    "get_i2v_client",
    "close_i2v_client",
    "reset_provider",
]
