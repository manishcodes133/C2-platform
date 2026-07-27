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


async def _poll_one(profile: ElectricFenceProfile, db) -> dict | None:
    import random
    is_mock = (
        not profile.ip_address
        or profile.ip_address.lower().startswith("mock")
        or "localhost" in profile.ip_address.lower()
        or "127.0.0.1" in profile.ip_address.lower()
    )

    root = None
    if not is_mock:
        url = f"http://{profile.ip_address}/ftstatus.xml"
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                response = await client.get(url)
                response.raise_for_status()
                root = ET.fromstring(response.text)
        except Exception as exc:
            logger.warning("[electric_fence_poller] Failed to poll %s: %s. Using simulated fallback.", url, exc)

    if root is not None:
        values = {}
        for xml_tag, column in FIELD_MAP.items():
            node = root.find(xml_tag)
            if node is not None and node.text is not None:
                try:
                    values[column] = float(node.text) if column == "temp" else int(node.text)
                except ValueError:
                    pass
        return values

    # Mock / Simulator fallback logic
    existing = await db.get(ElectricFenceStatus, profile.asset_id)
    
    # Initialize defaults if nothing exists
    fence_state = getattr(existing, "fence", 0) if existing is not None and getattr(existing, "fence", 0) is not None else 0
    mains_state = getattr(existing, "mains", 1) if existing is not None and getattr(existing, "mains", 1) is not None else 1
    sync_state = getattr(existing, "sync", 1) if existing is not None and getattr(existing, "sync", 1) is not None else 1
    intr_state = getattr(existing, "intr", 0) if existing is not None and getattr(existing, "intr", 0) is not None else 0
    enc_state = getattr(existing, "enc", 0) if existing is not None and getattr(existing, "enc", 0) is not None else 0
    lid_state = getattr(existing, "lid", 0) if existing is not None and getattr(existing, "lid", 0) is not None else 0
    gd1_state = getattr(existing, "gd1", 0) if existing is not None and getattr(existing, "gd1", 0) is not None else 0
    gd2_state = getattr(existing, "gd2", 0) if existing is not None and getattr(existing, "gd2", 0) is not None else 0
    
    sen1_state = getattr(existing, "sen1", 0) if existing is not None and getattr(existing, "sen1", 0) is not None else 0
    sen2_state = getattr(existing, "sen2", 0) if existing is not None and getattr(existing, "sen2", 0) is not None else 0
    sen3_state = getattr(existing, "sen3", 0) if existing is not None and getattr(existing, "sen3", 0) is not None else 0
    sen4_state = getattr(existing, "sen4", 0) if existing is not None and getattr(existing, "sen4", 0) is not None else 0

    btv_val = getattr(existing, "btv", 142) if existing is not None and getattr(existing, "btv", 142) is not None else 142
    temp_val = getattr(existing, "temp", 27.5) if existing is not None and getattr(existing, "temp", 27.5) is not None else 27.5
    sv_val = getattr(existing, "sv", 2200) if existing is not None and getattr(existing, "sv", 2200) is not None else 2200

    # Fluctuate BTV (Battery Voltage)
    if mains_state == 1:
        btv_val = min(145, max(140, btv_val + random.choice([-1, 0, 1])))
    else:
        btv_val = max(105, btv_val - 1)

    # Fluctuate Temp
    temp_val = round(min(35.0, max(20.0, temp_val + random.uniform(-0.2, 0.2))), 1)

    # Fluctuate voltages based on fence state (HV)
    if fence_state == 1:
        vout_val = 8200 + random.randint(-150, 150)
        vret_val = 7800 + random.randint(-150, 150)
        sv_val = min(3000, max(2300, sv_val + random.randint(-30, 30)))
        
        # 1.5% chance to trigger a mock intrusion alarm if not already active
        if intr_state == 0 and random.random() < 0.015:
            intr_state = 1
            zone = random.choice(["sen1", "sen2", "sen3", "sen4"])
            if zone == "sen1": sen1_state = 1
            elif zone == "sen2": sen2_state = 1
            elif zone == "sen3": sen3_state = 1
            elif zone == "sen4": sen4_state = 1
    else:
        vout_val = 0
        vret_val = 0
        sv_val = min(2250, max(1950, sv_val + random.randint(-20, 20)))

    return {
        "mains": mains_state,
        "fence": fence_state,
        "sync": sync_state,
        "intr": intr_state,
        "enc": enc_state,
        "lid": lid_state,
        "gd1": gd1_state,
        "gd2": gd2_state,
        "sen1": sen1_state,
        "sen2": sen2_state,
        "sen3": sen3_state,
        "sen4": sen4_state,
        "btv": btv_val,
        "temp": temp_val,
        "sv": sv_val,
        "vout": vout_val,
        "vret": vret_val,
    }


async def poll_all_fences_once() -> None:
    async with AsyncSessionLocal() as db:
        profiles = (await db.execute(select(ElectricFenceProfile))).scalars().all()
        for profile in profiles:
            values = await _poll_one(profile, db)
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


async def poll_all_fences_once() -> None:
    async with AsyncSessionLocal() as db:
        profiles = (await db.execute(select(ElectricFenceProfile))).scalars().all()
        for profile in profiles:
            values = await _poll_one(profile, db)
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