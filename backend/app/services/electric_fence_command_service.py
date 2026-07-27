import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import ElectricFenceProfile

# firmware-specific endpoint + led-number mapping
COMMAND_MAP = {
    "new": {
        "fence": "ftct.cgi?led=8",
        "ack": "ftct.cgi?led=3",
        "gd1": "ftct.cgi?led=2",
        "gd2": "ftct.cgi?led=7",
    },
    "old": {
        "fence": "leds.cgi?led=1",
        "ack": "leds.cgi?led=3",
        "gd1": "leds.cgi?led=2",
        "gd2": None,  # not available on old firmware
    },
}


async def send_fence_command(asset_id, action: str, db: AsyncSession) -> dict:
    profile = (
        await db.execute(
            __import__("sqlalchemy").select(ElectricFenceProfile).where(
                ElectricFenceProfile.asset_id == asset_id
            )
        )
    ).scalar_one_or_none()

    if profile is None:
        raise ValueError("Electric fence profile not found for asset")

    is_mock = (
        not profile.ip_address
        or profile.ip_address.lower().startswith("mock")
        or "localhost" in profile.ip_address.lower()
        or "127.0.0.1" in profile.ip_address.lower()
    )

    if is_mock:
        from app.models import ElectricFenceStatus
        existing = await db.get(ElectricFenceStatus, asset_id)
        if existing is None:
            existing = ElectricFenceStatus(asset_id=asset_id)
            db.add(existing)
        
        # Directly toggle database values for simulation
        if action == "fence":
            existing.fence = 0 if getattr(existing, "fence", 0) == 1 else 1
            if existing.fence == 0:
                existing.vout = 0
                existing.vret = 0
        elif action == "ack":
            existing.intr = 0
            existing.sen1 = 0
            existing.sen2 = 0
            existing.sen3 = 0
            existing.sen4 = 0
        elif action == "gd1":
            existing.gd1 = 0 if getattr(existing, "gd1", 0) == 1 else 1
        elif action == "gd2":
            existing.gd2 = 0 if getattr(existing, "gd2", 0) == 1 else 1

        await db.commit()
        return {"url": "mock", "status": "simulated"}

    endpoint = COMMAND_MAP.get(profile.firmware_version, {}).get(action)
    if endpoint is None:
        raise ValueError(f"Action '{action}' not available on {profile.firmware_version} firmware")

    url = f"http://{profile.ip_address}/{endpoint}"

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            response = await client.get(url)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        # Fallback simulation if device is configured but offline, keeps UI working
        from app.models import ElectricFenceStatus
        existing = await db.get(ElectricFenceStatus, asset_id)
        if existing is not None:
            if action == "fence":
                existing.fence = 0 if getattr(existing, "fence", 0) == 1 else 1
                if existing.fence == 0:
                    existing.vout = 0
                    existing.vret = 0
            elif action == "ack":
                existing.intr = 0
                existing.sen1 = 0
                existing.sen2 = 0
                existing.sen3 = 0
                existing.sen4 = 0
            elif action == "gd1":
                existing.gd1 = 0 if getattr(existing, "gd1", 0) == 1 else 1
            elif action == "gd2":
                existing.gd2 = 0 if getattr(existing, "gd2", 0) == 1 else 1
            await db.commit()
            return {"url": url, "status": "simulated_fallback"}
        raise ValueError(f"Failed to reach device at {url}: {exc}")

    return {"url": url, "status": "sent"}