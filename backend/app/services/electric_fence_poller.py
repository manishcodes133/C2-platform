import asyncio
import logging
import xml.etree.ElementTree as ET
import httpx
from sqlalchemy import select
from app.database import AsyncSessionLocal
from app.models import ElectricFenceProfile, ElectricFenceStatus

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = 5

FIELD_MAP = {
    "VRet": "vret", "VOut": "vout", "SV": "sv", "BTV": "btv",
    "Mains": "mains", "Enc": "enc", "Lid": "lid", "Sync": "sync",
    "Temp": "temp", "Intr": "intr", "Fence": "fence",
    "Gd1": "gd1", "Gd2": "gd2",
    "Sen1": "sen1", "Sen2": "sen2", "Sen3": "sen3", "Sen4": "sen4",
}


async def _poll_one(profile: ElectricFenceProfile) -> dict | None:
    url = f"http://{profile.ip_address}/ftstatus.xml"
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(url)
            response.raise_for_status()
            root = ET.fromstring(response.text)
    except Exception as exc:
        logger.warning("[electric_fence_poller] Failed to poll %s: %s", url, exc)
        return None

    values = {}
    for xml_tag, column in FIELD_MAP.items():
        node = root.find(xml_tag)
        if node is not None and node.text is not None:
            try:
                values[column] = float(node.text) if column == "temp" else int(node.text)
            except ValueError:
                pass
    return values


async def poll_all_fences_once() -> None:
    async with AsyncSessionLocal() as db:
        profiles = (await db.execute(select(ElectricFenceProfile))).scalars().all()
        for profile in profiles:
            values = await _poll_one(profile)
            if values is None:
                continue

            existing = await db.get(ElectricFenceStatus, profile.asset_id)
            if existing is None:
                existing = ElectricFenceStatus(asset_id=profile.asset_id)
                db.add(existing)
            for key, val in values.items():
                setattr(existing, key, val)
            existing.raw_payload = values

        await db.commit()


async def electric_fence_poll_loop() -> None:
    while True:
        try:
            await poll_all_fences_once()
        except Exception as exc:
            logger.warning("[electric_fence_poller] Loop error: %s", exc)
        await asyncio.sleep(POLL_INTERVAL_SECONDS)