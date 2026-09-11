"""
Flood Light module — Pydantic schemas.
"""

from .gateway import (
    GatewayCreate,
    GatewayUpdate,
    GatewayRead,
    GatewayListResponse,
    GatewayStatusRead,
    ReportingConfig,
    ReportingConfigUpdate,
)
from .light import (
    AutoOffConfig,
    FencingConfig,
    LightCommandRequest,
    FloodLightCreate,
    FloodLightRead,
    FloodLightListResponse,
    FloodLightUpdate,
)
from .group import (
    GroupCreate,
    GroupUpdate,
    GroupCommandRequest,
    GroupRead,
    GroupListResponse,
    FenceMappingCreate,
    FenceMappingRead,
)
from .command import (
    CommandRead,
    CommandIssued,
)

__all__ = [
    # Gateway
    "GatewayCreate",
    "GatewayUpdate",
    "GatewayRead",
    "GatewayListResponse",
    "GatewayStatusRead",
    "ReportingConfig",
    "ReportingConfigUpdate",
    # Light
    "AutoOffConfig",
    "FencingConfig",
    "LightCommandRequest",
    "FloodLightCreate",
    "FloodLightRead",
    "FloodLightListResponse",
    "FloodLightUpdate",
    # Group
    "GroupCreate",
    "GroupUpdate",
    "GroupCommandRequest",
    "GroupRead",
    "GroupListResponse",
    "FenceMappingCreate",
    "FenceMappingRead",
    # Command
    "CommandRead",
    "CommandIssued",
]
