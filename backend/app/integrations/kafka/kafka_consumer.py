# from kafka import KafkaConsumer
# import json
# from sqlalchemy.orm import sessionmaker
# from datetime import datetime
# from app.database_sync import SessionLocal, engine
# # from app.database import sync_engine as engine
# from app.models import DfReadings, DirectionFinderProfile

# from aiokafka import AIOKafkaConsumer
# from app.core.websocket_manager import manager

# print("engine is",engine)

# # SessionLocal = sessionmaker(bind=engine)

# consumer = KafkaConsumer(
#     "tcp_events",
#     # bootstrap_servers="localhost:9092",
#     bootstrap_servers="localhost:29092",
#     auto_offset_reset='latest', 
#     value_deserializer=lambda m: json.loads(m.decode("utf-8")),
# )

# def get_profile(session, system_id):
#     return session.query(DirectionFinderProfile)\
#         .filter_by(network_node_id = system_id)\
#         .first()

# for msg in consumer:

#     data = msg.value
#     print("🔥 Kafka Data:", data)

#     session = SessionLocal()

#     try:
#         profile = get_profile(session, data["system_id"])

#         if not profile:
#             print(" no matching profile")
#             continue

#         reading = DfReadings(
#             df_profile_id=profile.id,
#             system_id=data["system_id"],
#             external_id=data["id"],
#             status=data["status"],
#             timestamp=datetime.fromisoformat(data["timestamp"]),
#             frequency_mhz=data["freq"],
#             bandwidth_khz=data["bw"],
#             power_dbm=data["power"],
#             snr_db=data["snr"],
#             doa_deg=data["doa"],
#             latitude=data["latitude"],
#             longitude=data["longitude"],
#             raw_payload=data
#         )

#         session.add(reading)
#         session.commit()

#         print("inserted into DB")

#     except Exception as e:
#         session.rollback()
#         print("DB error",e)

#     finally:
#         session.close()


import json
import asyncio
from datetime import datetime

from aiokafka import AIOKafkaConsumer
from sqlalchemy.orm import Session

from app.database_sync import SessionLocal
from app.models import DfReadings, DirectionFinderProfile
from app.core.websocket_manager import manager


KAFKA_BOOTSTRAP = "localhost:29092"
TOPIC = "tcp_events"


# -------------------------------
# DB Helper
# -------------------------------
def get_profile(session: Session, system_id: str):
    return (
        session.query(DirectionFinderProfile)
        .filter_by(network_node_id=system_id)
        .first()
    )


def save_to_db(data: dict):
    """
    Run this in threadpool (since SQLAlchemy sync)
    """
    session = SessionLocal()

    try:
        profile = get_profile(session, data["system_id"])

        if not profile:
            print("❌ No matching profile for:", data["system_id"])
            return None

        reading = DfReadings(
            df_profile_id=profile.id,
            system_id=data["system_id"],
            external_id=data["id"],
            status=data["status"],
            timestamp=datetime.fromisoformat(data["timestamp"]),
            frequency_mhz=data["freq"],
            bandwidth_khz=data["bw"],
            power_dbm=data["power"],
            snr_db=data["snr"],
            doa_deg=data["doa"],
            latitude=data["latitude"],
            longitude=data["longitude"],
            raw_payload=data,
        )

        session.add(reading)
        session.commit()

        print("✅ Inserted into DB")

        return {
            "id": str(reading.external_id),
            "system_id": reading.system_id,
            "lat": reading.latitude,
            "lon": reading.longitude,
            "doa": reading.doa_deg,
            "power": reading.power_dbm,
            "timestamp": reading.timestamp.isoformat(),
            "freq" :reading.frequency_mhz,
            "power": reading.power_dbm,
            "snr" : reading.snr_db
        }

    except Exception as e:
        session.rollback()
        print("❌ DB error:", e)
        return None

    finally:
        session.close()


# -------------------------------
# Kafka Listener (ASYNC)
# -------------------------------
async def kafka_listener():
    consumer = AIOKafkaConsumer(
        TOPIC,
        bootstrap_servers=KAFKA_BOOTSTRAP,
        value_deserializer=lambda m: json.loads(m.decode("utf-8")),
        auto_offset_reset="latest",
    )

    await consumer.start()
    print("🚀 Kafka consumer started...")

    loop = asyncio.get_running_loop()

    try:
        async for msg in consumer:
            data = msg.value
            print("🔥 Kafka Data:", data)

            # 👉 Run DB operation in thread (non-blocking)
            result = await loop.run_in_executor(None, save_to_db, data)

            # 👉 Broadcast to WebSocket clients
            if result:
                await manager.broadcast({
                    "type": "df_reading",
                    "data": result
                })

    except Exception as e:
        print("❌ Kafka error:", e)

    finally:
        await consumer.stop()
        print("🛑 Kafka consumer stopped")