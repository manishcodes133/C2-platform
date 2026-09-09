"""SQLAlchemy models for the Access Control module.

Importing this package registers every table on ``app.database.Base.metadata``
so Alembic autogenerate and the platform's bootstrap can see them.
"""

from .building import AccessBuilding, AccessFloor
from .command import (
    AccessCommandLog,
    CMD_GRANT,
    CMD_LOCK,
    CMD_UNLOCK,
    CMD_ZONE_LOCK,
    CMD_ZONE_UNLOCK,
    RESULT_ACCEPTED,
    RESULT_REJECTED,
)
from .door import (
    AccessDoor,
    STATUS_ALARM,
    STATUS_LOCKED,
    STATUS_OFFLINE,
    STATUS_OPEN,
    STATUS_UNLOCKED,
)
from .employee import AccessEmployee
from .event import (
    AccessEvent,
    RESULT_DENIED,
    RESULT_FORCED,
    RESULT_GRANTED,
    RESULT_TAILGATE,
    RESULT_UNREGISTERED,
    SOURCE_FACECHK,
    SOURCE_FACECHK_INTRUDER,
    SOURCE_OPERATOR,
    SOURCE_SYSTEM,
)
from .zone import AccessZone

__all__ = [
    "AccessBuilding",
    "AccessFloor",
    "AccessZone",
    "AccessDoor",
    "AccessEvent",
    "AccessEmployee",
    "AccessCommandLog",
    # door status vocabulary
    "STATUS_LOCKED",
    "STATUS_UNLOCKED",
    "STATUS_OPEN",
    "STATUS_ALARM",
    "STATUS_OFFLINE",
    # event vocabulary
    "RESULT_GRANTED",
    "RESULT_DENIED",
    "RESULT_FORCED",
    "RESULT_TAILGATE",
    "RESULT_UNREGISTERED",
    "SOURCE_FACECHK",
    "SOURCE_FACECHK_INTRUDER",
    "SOURCE_OPERATOR",
    "SOURCE_SYSTEM",
    # command vocabulary
    "CMD_LOCK",
    "CMD_UNLOCK",
    "CMD_GRANT",
    "CMD_ZONE_LOCK",
    "CMD_ZONE_UNLOCK",
    "RESULT_ACCEPTED",
    "RESULT_REJECTED",
]
