"""
PIDS SQLAlchemy models.

All models share the platform's global :class:`Base` from :mod:`app.database`
so they participate in the single MetaData instance (see the top-level
`app.models` module).
"""

from .device import PIDSDevice
from .zone import PIDSZone
from .alarm import PIDSAlarm, PIDSAlarmHistory
from .health import PIDSSensorHealth
from .comm_log import PIDSCommunicationLog
from .point import PIDSPoint, PIDSPointState
from .device_summary import PIDSDeviceSummary
from .state_event import PIDSStateEvent
from .map_config import PIDSZoneUploadMeta, PIDSMapZone, PIDSMapPoint, PIDSMapPath, PIDSPendingZoneUpload

__all__ = [
    "PIDSDevice",
    "PIDSZone",
    "PIDSAlarm",
    "PIDSAlarmHistory",
    "PIDSSensorHealth",
    "PIDSCommunicationLog",
    "PIDSPoint",
    "PIDSPointState",
    "PIDSDeviceSummary",
    "PIDSStateEvent",
    "PIDSZoneUploadMeta",
    "PIDSMapZone",
    "PIDSMapPoint",
    "PIDSMapPath",
    "PIDSPendingZoneUpload",
]
