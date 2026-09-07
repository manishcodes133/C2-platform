"""
First-run inventory seed.

The Access Control page shipped with its buildings, zones and doors hardcoded
in the component. Those exact records are reproduced here so that, on first
start, the page renders identically once it is reading from the API — same
codes, same coordinates, same floor-plan dot positions.

The seed is idempotent and conservative: it does nothing at all if
``access_doors`` already has rows, so it can never overwrite a real
inventory an operator has since configured.

Run manually with::

    python -m app.modules.access_control.seed
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal

from .models import AccessBuilding, AccessDoor, AccessFloor, AccessZone

logger = logging.getLogger(__name__)

DASH = "–"  # en dash, matching the labels the page already renders

ZONES: list[dict[str, Any]] = [
    {"code": "z-1", "name": "Main Entrance",   "color": "#10b981", "level": 1},
    {"code": "z-2", "name": "Server Room",     "color": "#f59e0b", "level": 3},
    {"code": "z-3", "name": "Operations Wing", "color": "#10b981", "level": 2},
    {"code": "z-4", "name": "Perimeter Gates", "color": "#ef4444", "level": 1},
    {"code": "z-5", "name": "Storage Area",    "color": "#10b981", "level": 2},
    {"code": "z-6", "name": "Control Room",    "color": "#10b981", "level": 3},
]

BUILDINGS: list[dict[str, Any]] = [
    {
        "code": "bld-A", "name": f"Block A {DASH} Main HQ", "site_code": "BLD-01",
        "lat": 29.9032, "lng": 73.8784,
        "floors": [
            {"code": "bld-A-gf", "label": "Ground Floor"},
            {"code": "bld-A-1f", "label": "First Floor"},
        ],
    },
    {
        "code": "bld-B", "name": f"Block B {DASH} Operations", "site_code": "BLD-02",
        "lat": 29.9150, "lng": 73.9102,
        "floors": [
            {"code": "bld-B-gf", "label": "Ground Floor"},
            {"code": "bld-B-1f", "label": "First Floor"},
        ],
    },
    {
        "code": "bld-C", "name": f"Block C {DASH} Server & Control", "site_code": "BLD-03",
        "lat": 29.8705, "lng": 73.8401,
        "floors": [
            {"code": "bld-C-gf", "label": "Ground Floor"},
            {"code": "bld-C-1f", "label": "First Floor"},
        ],
    },
    {
        "code": "bld-D", "name": f"Block D {DASH} Perimeter Post", "site_code": "BLD-04",
        "lat": 29.8502, "lng": 73.9504,
        "floors": [
            {"code": "bld-D-gf", "label": "Ground Floor"},
            {"code": "bld-D-1f", "label": "Storage Deck"},
        ],
    },
]

# Mirrors SAMPLE_DOORS + FLOOR_DOOR_POSITIONS from the page.
DOORS: list[dict[str, Any]] = [
    {"code": "ac-001", "name": "Main Gate A",       "building": "bld-A", "floor": "bld-A-gf", "zone": "z-1", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 98, "tamper": False, "camera": True,  "ip": "192.168.1.10", "fw": "v3.1.2", "hw": "ACS-DR-100", "auto": 5,  "hold": 10, "level": 1, "method": "FACE",      "x": 20, "y": 70},
    {"code": "ac-002", "name": "Main Gate B",       "building": "bld-A", "floor": "bld-A-gf", "zone": "z-1", "lock": "UNLOCKED", "sensor": "CLOSED", "online": True,  "battery": 85, "tamper": False, "camera": True,  "ip": "192.168.1.11", "fw": "v3.1.2", "hw": "ACS-DR-101", "auto": 5,  "hold": 10, "level": 1, "method": "CARD",      "x": 50, "y": 72},
    {"code": "ac-003", "name": "Reception Door",    "building": "bld-A", "floor": "bld-A-gf", "zone": "z-1", "lock": "UNLOCKED", "sensor": "OPEN",   "online": True,  "battery": 72, "tamper": False, "camera": False, "ip": "192.168.1.12", "fw": "v3.0.8", "hw": "ACS-DR-102", "auto": 3,  "hold": 8,  "level": 1, "method": "BIOMETRIC", "x": 80, "y": 68},
    {"code": "ac-004", "name": "Server Room Entry", "building": "bld-C", "floor": "bld-C-gf", "zone": "z-2", "lock": "UNLOCKED", "sensor": "OPEN",   "online": True,  "battery": 61, "tamper": True,  "camera": True,  "ip": "192.168.1.20", "fw": "v3.1.2", "hw": "ACS-DR-200", "auto": 3,  "hold": 5,  "level": 3, "method": "PIN",       "x": 30, "y": 65},
    {"code": "ac-005", "name": "Server Room Exit",  "building": "bld-C", "floor": "bld-C-gf", "zone": "z-2", "lock": "LOCKED",   "sensor": "CLOSED", "online": False, "battery": 12, "tamper": False, "camera": False, "ip": "192.168.1.21", "fw": "v2.9.5", "hw": "ACS-DR-201", "auto": 5,  "hold": 8,  "level": 3, "method": "CARD",      "x": 68, "y": 65},
    {"code": "ac-006", "name": "Ops Wing North",    "building": "bld-A", "floor": "bld-A-1f", "zone": "z-3", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 90, "tamper": False, "camera": True,  "ip": "192.168.1.30", "fw": "v3.1.2", "hw": "ACS-DR-300", "auto": 5,  "hold": 10, "level": 2, "method": "FACE",      "x": 40, "y": 50},
    {"code": "ac-007", "name": "Ops Wing South",    "building": "bld-B", "floor": "bld-B-gf", "zone": "z-3", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 78, "tamper": False, "camera": False, "ip": "192.168.1.31", "fw": "v3.1.2", "hw": "ACS-DR-301", "auto": 5,  "hold": 10, "level": 2, "method": "CARD",      "x": 55, "y": 55},
    {"code": "ac-008", "name": "Perimeter Gate 1",  "building": "bld-D", "floor": "bld-D-gf", "zone": "z-4", "lock": "LOCKED",   "sensor": "CLOSED", "online": False, "battery": 0,  "tamper": False, "camera": False, "ip": None,           "fw": None,     "hw": None,         "auto": 5,  "hold": 15, "level": 1, "method": "CARD",      "x": 28, "y": 70},
    {"code": "ac-009", "name": "Perimeter Gate 2",  "building": "bld-D", "floor": "bld-D-gf", "zone": "z-4", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 44, "tamper": False, "camera": True,  "ip": "192.168.1.40", "fw": "v3.0.8", "hw": "ACS-DR-400", "auto": 10, "hold": 20, "level": 1, "method": "REMOTE",    "x": 68, "y": 70},
    {"code": "ac-010", "name": "Storage Entry",     "building": "bld-D", "floor": "bld-D-1f", "zone": "z-5", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 55, "tamper": False, "camera": False, "ip": "192.168.1.50", "fw": "v3.1.0", "hw": "ACS-DR-500", "auto": 5,  "hold": 10, "level": 2, "method": "PIN",       "x": 50, "y": 68},
    {"code": "ac-011", "name": "Control Room Door", "building": "bld-C", "floor": "bld-C-1f", "zone": "z-6", "lock": "LOCKED",   "sensor": "CLOSED", "online": True,  "battery": 99, "tamper": False, "camera": True,  "ip": "192.168.1.60", "fw": "v3.1.2", "hw": "ACS-DR-600", "auto": 3,  "hold": 5,  "level": 3, "method": "BIOMETRIC", "x": 50, "y": 55},
]


async def seed_access_control(session: AsyncSession, *, force: bool = False) -> bool:
    """Populate the inventory if it is empty. Returns True when rows were written."""
    existing = (
        await session.execute(select(func.count()).select_from(AccessDoor))
    ).scalar_one()
    if existing and not force:
        return False

    zones: dict[str, AccessZone] = {}
    for index, spec in enumerate(ZONES):
        zone = AccessZone(
            code=spec["code"],
            name=spec["name"],
            display_name=f"Zone {index + 1} {DASH} {spec['name']}",
            color=spec["color"],
            required_access_level=spec["level"],
            position=index,
        )
        session.add(zone)
        zones[spec["code"]] = zone

    floors: dict[str, AccessFloor] = {}
    buildings: dict[str, AccessBuilding] = {}
    for index, spec in enumerate(BUILDINGS):
        building = AccessBuilding(
            code=spec["code"],
            name=spec["name"],
            site_code=spec["site_code"],
            latitude=spec["lat"],
            longitude=spec["lng"],
            position=index,
        )
        session.add(building)
        buildings[spec["code"]] = building

        for floor_index, floor_spec in enumerate(spec["floors"]):
            floor = AccessFloor(
                code=floor_spec["code"],
                label=floor_spec["label"],
                building=building,
                position=floor_index,
            )
            session.add(floor)
            floors[floor_spec["code"]] = floor

    # Flush so the FK targets have ids before doors reference them.
    await session.flush()

    for spec in DOORS:
        session.add(
            AccessDoor(
                code=spec["code"],
                name=spec["name"],
                building_id=buildings[spec["building"]].id,
                floor_id=floors[spec["floor"]].id,
                zone_id=zones[spec["zone"]].id,
                floor_x=spec["x"],
                floor_y=spec["y"],
                # Left NULL on purpose: bind each door to its real FaceChk
                # device_name once the device list is known, and punches will
                # start resolving to it automatically.
                facechk_device_name=None,
                lock_state=spec["lock"],
                door_sensor=spec["sensor"],
                tamper=spec["tamper"],
                online=spec["online"],
                battery_pct=spec["battery"],
                camera=spec["camera"],
                ip_address=spec["ip"],
                firmware=spec["fw"],
                hardware_id=spec["hw"],
                auto_lock_sec=spec["auto"],
                hold_open_sec=spec["hold"],
                access_level=spec["level"],
                last_auth_method=spec["method"],
                extra_data={"default_auth_method": spec["method"]},
            )
        )

    await session.commit()
    logger.info(
        "access_control.seed.complete zones=%d buildings=%d doors=%d",
        len(ZONES), len(BUILDINGS), len(DOORS),
    )
    return True


async def _main() -> None:                              # pragma: no cover
    logging.basicConfig(level=logging.INFO)
    async with AsyncSessionLocal() as session:
        wrote = await seed_access_control(session)
        print("seeded" if wrote else "already populated — nothing written")


if __name__ == "__main__":                              # pragma: no cover
    import asyncio

    asyncio.run(_main())
