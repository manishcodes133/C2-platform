import json
import asyncio
from datetime import datetime

from aiokafka import AIOKafkaConsumer
from sqlalchemy.orm import Session

from app.database_sync import SessionLocal
from app.models import DfReadings, DirectionFinderProfile, Asset
from app.core.websocket_manager import manager


from app.services.triangulation_service import (
    update_station,
    triangulate,
)

from app.services.alert_service import (
    create_triangulation_alert
)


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
        

        asset = session.query(Asset).filter(
            Asset.id == profile.asset_id
        ).first()

        if asset:
            asset.status = "ACTIVE"
        else:
            asset.status = "DEACTIVE"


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

        print("rr: ", reading.df_profile_id)

        session.add(reading)
        session.commit()

        print("✅ Inserted into DB")

        return {
            "id": str(reading.external_id),
            "system_id": reading.system_id,
            "lat": reading.latitude,
            "lon": reading.longitude,
            "DOA": reading.doa_deg,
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
    """Kafka consumer — silently skips if Kafka is not available."""
    try:
        consumer = AIOKafkaConsumer(
            TOPIC,
            bootstrap_servers=KAFKA_BOOTSTRAP,
            value_deserializer=lambda m: json.loads(m.decode("utf-8")),
            auto_offset_reset="latest",
            request_timeout_ms=5000,
            connections_max_idle_ms=10000,
        )
        await consumer.start()
    except Exception as exc:
        print(f"[KAFKA] Not available ({exc}) — skipping Kafka consumer")
        return

    print("🚀 Kafka consumer started...")
    loop = asyncio.get_running_loop()

    try:
        async for msg in consumer:
            data = msg.value
            print("🔥 Kafka Data:", data)

            result = await loop.run_in_executor(None, save_to_db, data)

            if result:
                await manager.broadcast({
                    "type": "df_reading",
                    "data": result
                })

            # print("reeee", result)

            update_station(result)
            triangulation_result = triangulate()
            print("TRIANGULATION RESULT:", triangulation_result)

            if triangulation_result:
                await manager.broadcast({
                    "type": "triangulation",
                    "data": triangulation_result
                })
                print("🎯 TRIANGULATION SENT:", triangulation_result)
                create_triangulation_alert(triangulation_result)

    except Exception as e:
        print(f"[KAFKA] Consumer error: {e}")
    finally:
        try:
            await consumer.stop()
        except Exception:
            pass
        print("🛑 Kafka consumer stopped")