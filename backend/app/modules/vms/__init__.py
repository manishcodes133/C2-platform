"""
VMS Module — provider-agnostic Video Management System integration.

Public entry points:
    - :class:`VMSProvider` — adapter interface.
    - :class:`VMSService` — orchestration façade used by the router.
    - :class:`VMSConfigurationService` — owns the ``vms_configurations`` table.
    - :class:`VMSProviderFactory` — builds an adapter from a configuration row.
    - ``vms_router`` — the FastAPI router mounted at ``/api/vms``.
    - :func:`get_mediamtx_config` — MediaMTX server settings (infrastructure).
"""

from .adapters import VMSProvider, VMSProviderError, VMSProviderFactory
# from .api.router import router as vms_router
from .config import get_mediamtx_config
from .services import VMSConfigurationService, VMSService

__all__ = [
    "VMSProvider",
    "VMSProviderError",
    "VMSProviderFactory",
    "VMSService",
    "VMSConfigurationService",
    # "vms_router",
    "get_mediamtx_config",
]
