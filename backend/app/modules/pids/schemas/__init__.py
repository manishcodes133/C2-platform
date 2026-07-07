"""PIDS API schemas (Pydantic v2 models)."""

from .common import PageMeta, HealthStatus
from .device import (
    DeviceListItem,
    DeviceDetail,
    DeviceListResponse,
    DeviceUpdate,
)
from .zone import ZoneRead, ZoneWrite
from .alarm import (
    AlarmListItem,
    AlarmDetail,
    AlarmListResponse,
    AlarmAcknowledge,
    AlarmEventRead,
)
from .dashboard import DashboardSummary, KPIStat
from .topology import TopologyNode
from .events import EventListItem, EventListResponse
from .health import (
    ModuleHealth,
    ConnectionHealth,
    DeviceHealthSample,
)
from .configuration import (
    ConnectionConfig,
    ConnectionConfigUpdate,
)

__all__ = [
    "PageMeta",
    "HealthStatus",
    "DeviceListItem",
    "DeviceDetail",
    "DeviceListResponse",
    "DeviceUpdate",
    "ZoneRead",
    "ZoneWrite",
    "AlarmListItem",
    "AlarmDetail",
    "AlarmListResponse",
    "AlarmAcknowledge",
    "AlarmEventRead",
    "DashboardSummary",
    "KPIStat",
    "TopologyNode",
    "EventListItem",
    "EventListResponse",
    "ModuleHealth",
    "ConnectionHealth",
    "DeviceHealthSample",
    "ConnectionConfig",
    "ConnectionConfigUpdate",
]
