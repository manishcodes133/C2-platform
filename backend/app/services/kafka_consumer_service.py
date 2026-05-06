from app.integrations.kafka.kafka_consumer import consumer
from app.database import AsyncSessionLocal
from app.models import Alert
from geoalchemy2.elements import WKTElement

BATCH_SIZE = 200


async def consume_and_store():
    buffer = []

    async for msg in consumer:
        data = msg.value

        location = None
        if data["latitude"] and data["longitude"]:
            location = WKTElement(
                f"POINT({data['longitude']} {data['latitude']})",
                srid=4326
            )

        record = {
            "alert_name": data["event_type"],
            "alert_type": data["event_type"].upper(),
            "severity": data["severity"],
            "status": "NEW",
            "description": f"{data['event_type']} event",
            "location": location,
        }

        buffer.append(record)

        if len(buffer) >= BATCH_SIZE:
            async with AsyncSessionLocal() as session:
                await session.execute(Alert.__table__.insert(), buffer)
                await session.commit()
            buffer.clear()