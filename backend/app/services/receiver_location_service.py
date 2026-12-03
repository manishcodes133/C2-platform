import math
import uuid
from typing import List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models import Receiver

# Positions the old startup seed gave its demo "DF receiver stations". A seeded row is only treated as a demo
# while it still has exactly this position; once an operator stores a real position it is shown like any receiver.
_SEEDED_DEMO_POSITIONS = {
    uuid.UUID("00000000-0000-0000-0000-000000000001"): (27.0848, 93.6050),
    uuid.UUID("00000000-0000-0000-0000-000000000002"): (28.0000, 95.0000),
    uuid.UUID("00000000-0000-0000-0000-000000000003"): (27.9167, 96.1667),
    uuid.UUID("00000000-0000-0000-0000-000000000004"): (27.9000, 96.1833),
    uuid.UUID("00000000-0000-0000-0000-000000000005"): (27.6000, 95.0000),
}


def _same(a: float, b: float) -> bool:
    return abs(a - b) < 1e-6


def has_genuine_location(receiver: Receiver) -> bool:
    """Whether a receiver's stored position is a real one that may be shown on the receiver-location cards.

    Excluded: no or invalid position, the unchanged demo stations of the old seed, and the placeholder position
    that auto-registration used to compute from the device id (27.0848/93.6050 + device_id * 0.01). Those
    receivers stay stored (they may carry real traffic); they are just not presented as located.
    """
    lat, lon = receiver.latitude, receiver.longitude
    if lat is None or lon is None:
        return False
    try:
        lat, lon = float(lat), float(lon)
    except (TypeError, ValueError):
        return False
    if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
        return False
    seeded = _SEEDED_DEMO_POSITIONS.get(receiver.id)
    if seeded is not None and _same(lat, seeded[0]) and _same(lon, seeded[1]):
        return False
    if receiver.device_id is not None and _same(lat, 27.0848 + receiver.device_id * 0.01) and _same(lon, 93.6050 + receiver.device_id * 0.01):
        return False
    return True


async def list_receiver_locations(db: AsyncSession) -> List[Receiver]:
    """Return the receivers that have a genuine stored location.

    Queries the 'receivers' table in PostgreSQL. Coordinates and status are returned exactly as stored;
    nothing is invented, and receivers without a genuine position are left out (see has_genuine_location).
    """
    result = await db.execute(select(Receiver).order_by(Receiver.name))
    return [receiver for receiver in result.scalars().all() if has_genuine_location(receiver)]
