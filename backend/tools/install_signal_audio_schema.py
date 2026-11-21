"""Install only the additive recording table; does not run older migrations."""
import asyncio
from app.database import engine
from app.models import SignalAudioRecording


async def main():
    async with engine.begin() as connection:
        await connection.run_sync(lambda sync: SignalAudioRecording.__table__.create(sync, checkfirst=True))
    print("Signal audio recording schema ready")


if __name__ == "__main__":
    asyncio.run(main())
