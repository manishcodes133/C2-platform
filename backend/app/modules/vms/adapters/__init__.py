"""
VMS Adapters Package
====================
Adapter layer for VMS integration. The provider-agnostic call chain is:

    Frontend → API Router → VMSService → VMSConfigurationService
                                                    ↓
                                            VMSProviderFactory.create(config)
                                                    ↓
                                                Provider Adapter (I2VProvider, …)

This package exports only:
    - The abstract base :class:`VMSProvider`.
    - The pure factory :class:`VMSProviderFactory` and its
      :class:`VMSProviderError`.
    - The HTTP-client exception types (used in error handling).

It does NOT export ``get_vms_provider``, ``get_vms_provider_sync``,
``reset_provider``, or any env-based helper. Callers must go through
:class:`VMSService`.
"""

from .factory import VMSProviderError, VMSProviderFactory
from .i2v_client import I2VAPIError, I2VAuthError, I2VClientError, I2VConnectionError
from .provider import VMSProvider

# __all__ = [
#     "VMSProvider",
#     "VMSProviderError",
#     "VMSProviderFactory",
#     "I2VClientError",
#     "I2VConnectionError",
#     "I2VAuthError",
#     "I2VAPIError",
# ]


import logging
import os
from typing import Optional

from .provider import VMSProvider
# from .mock_provider import MockVMSProvider
from .i2v_provider import I2VProvider
from .milestone_provider import MilestoneProvider
from .i2v_client import I2VClient, I2VClientError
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
    # "get_i2v_client",
    # "close_i2v_client",
    "reset_provider",
]
