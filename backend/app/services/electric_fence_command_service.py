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

    endpoint = COMMAND_MAP.get(profile.firmware_version, {}).get(action)
    if endpoint is None:
        raise ValueError(f"Action '{action}' not available on {profile.firmware_version} firmware")

    url = f"http://{profile.ip_address}/{endpoint}"

    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            response = await client.get(url)
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise ValueError(f"Failed to reach device at {url}: {exc}")

    return {"url": url, "status": "sent"}