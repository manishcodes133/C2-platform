"""Building / floor schemas — shaped for the page's ``GISBuilding`` interface."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import AliasChoices, Field

from .common import CamelModel, SnakeModel

BuildingStatus = Literal["SECURE", "WARNING", "ALARM"]


class FloorRead(CamelModel):
    """Matches the page's ``BuildingFloor``."""

    id: str = Field(description="Floor code, e.g. 'bld-A-gf'")
    label: str
    doors: List[str] = Field(
        default_factory=list,
        description="Door codes on this floor, in display order",
    )
    floor_plan_url: Optional[str] = None


class BuildingRead(CamelModel):
    """Matches the page's ``GISBuilding``."""

    id: str = Field(description="Building code, e.g. 'bld-A'")
    name: str
    code: str = Field(description="Site code shown in the marker popup, e.g. 'BLD-01'")
    lat: float
    lng: float
    status: BuildingStatus = Field(
        description="Rolled up from this building's doors, never stored"
    )
    floors: List[FloorRead] = Field(default_factory=list)
    facechk_office_name: Optional[str] = None
    linked_facechk_device: Optional[str] = Field(default=None, serialization_alias="linkedFaceChkDevice")



class FloorCreate(SnakeModel):
    id: Optional[str] = None
    code: Optional[str] = None
    label: Optional[str] = None
    floor_name: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("floor_name", "floorName", "label", "name"),
    )
    position: int = Field(
        default=0,
        validation_alias=AliasChoices("position", "floor_number", "floorNumber"),
    )
    floor_plan_url: Optional[str] = None
    devices: List[dict] = Field(default_factory=list)


class BuildingCreate(SnakeModel):
    code: Optional[str] = None
    name: str
    site_code: Optional[str] = None
    # Bounded to real-world lat/lng: an out-of-range value (e.g. a lost decimal
    # point turning 77.07 into 7707...) previously reached the Leaflet map
    # unchecked and froze the whole operator page trying to render it.
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    coordinates: Optional[List[List[float]]] = None
    facechk_office_name: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices(
            "facechk_office_name",
            "facechkOfficeName",
            "linkedFaceChkDevice",
            "linked_facechk_device",
            "linkedDevice",
        ),
    )
    position: int = 0
    floors: List[FloorCreate] = Field(default_factory=list)


class BuildingUpdate(SnakeModel):
    name: Optional[str] = None
    site_code: Optional[str] = None
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    coordinates: Optional[List[List[float]]] = None
    facechk_office_name: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices(
            "facechk_office_name",
            "facechkOfficeName",
            "linkedFaceChkDevice",
            "linked_facechk_device",
            "linkedDevice",
        ),
    )
    position: Optional[int] = None
    floors: Optional[List[dict]] = None


# ── Floor & Device Map View Schemas ───────────────────────────────────────────
class DeviceRef(SnakeModel):
    id: Optional[str] = None
    device_id: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("device_id", "deviceId", "id"),
    )
    device_name: Optional[str] = None


class FloorCreateWithDevices(SnakeModel):
    id: Optional[str] = None
    code: Optional[str] = None
    label: Optional[str] = None
    floor_name: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("floor_name", "floorName", "label", "name"),
    )
    floor_number: int = Field(
        default=0,
        validation_alias=AliasChoices("floor_number", "floorNumber", "position"),
    )
    devices: List[dict] = Field(default_factory=list)


class FloorCreateDirect(SnakeModel):
    building_id: str
    floor_name: str
    floor_number: int = 0


class BuildingDeviceRead(SnakeModel):
    id: str
    name: str
    status: Literal["active", "inactive"]
    type: str = "door_access"


class BuildingFloorRead(SnakeModel):
    id: str
    floor_name: str
    floor_number: int
    devices: List[BuildingDeviceRead] = Field(default_factory=list)


class BuildingWithDevices(SnakeModel):
    id: str
    name: str
    coordinates: List[List[float]] = Field(default_factory=list)
    status: Literal["active", "inactive", "mixed"] = "mixed"
    floors: List[BuildingFloorRead] = Field(default_factory=list)


class BuildingsWithDevicesResponse(SnakeModel):
    buildings: List[BuildingWithDevices] = Field(default_factory=list)

