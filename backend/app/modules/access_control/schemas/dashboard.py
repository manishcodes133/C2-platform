"""The single payload that renders the whole Access Control page.

The page needs doors, zones, buildings, floor-plan dot positions, the KPI row
and the recent event log. Serving them as one document means one round trip on
mount and one on refresh, and guarantees the KPI counters can never disagree
with the door list they summarise.
"""

from __future__ import annotations

from typing import Dict, List, Optional

from pydantic import Field

from .building import BuildingRead
from .common import CamelModel
from .door import DoorPosition, DoorRead
from .event import EventRead
from .zone import ZoneRead


class AccessKpis(CamelModel):
    """The six KPI cards along the top of the page."""

    total_doors: int = 0
    online_doors: int = 0
    locked_doors: int = 0
    alarm_doors: int = 0
    access_granted_today: int = 0
    access_denied_today: int = 0

    # Denominator for the "82% Active" caption.
    online_pct: int = 0


class AcsConnectionStatus(CamelModel):
    """Drives the 'Live - ACS Connected' pill in the page header."""

    connected: bool = False
    facechk_configured: bool = False
    last_sync_at: Optional[str] = None
    last_sync_error: Optional[str] = None
    events_ingested_last_run: int = 0
    sync_enabled: bool = False


class AccessOverview(CamelModel):
    """Everything the operator page renders, in one response."""

    kpis: AccessKpis
    doors: List[DoorRead] = Field(default_factory=list)
    zones: List[ZoneRead] = Field(default_factory=list)
    buildings: List[BuildingRead] = Field(default_factory=list)
    recent_events: List[EventRead] = Field(default_factory=list)
    floor_door_positions: Dict[str, DoorPosition] = Field(default_factory=dict)
    acs: AcsConnectionStatus
    generated_at: str
