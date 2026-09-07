import asyncio

from sqlalchemy.ext.asyncio import create_async_engine

from microservices.trackfit.core.config import settings


async def main():
    engine = create_async_engine(settings.TRACKFIT_DATABASE_URL)

    try:
        async with engine.connect():
            print("DATABASE CONNECTION OK")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
