from kafka import KafkaConsumer
import json
from sqlalchemy.orm import sessionmaker
from datetime import datetime
from app.database_sync import SessionLocal, engine
# from app.database import sync_engine as engine
from app.models import DfReadings, DirectionFinderProfile

print("engine is",engine)

# SessionLocal = sessionmaker(bind=engine)

consumer = KafkaConsumer(
    "tcp_events",
    # bootstrap_servers="localhost:9092",
    bootstrap_servers="localhost:29092",
    auto_offset_reset='latest', 
    value_deserializer=lambda m: json.loads(m.decode("utf-8")),
)

def get_profile(session, system_id):
    return session.query(DirectionFinderProfile)\
        .filter_by(network_node_id = system_id)\
        .first()

for msg in consumer:

    data = msg.value
    print("🔥 Kafka Data:", data)

    session = SessionLocal()

    try:
        profile = get_profile(session, data["system_id"])

        if not profile:
            print(" no matching profile")
            continue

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
            raw_payload=data
        )

        session.add(reading)
        session.commit()

        print("inserted into DB")

    except Exception as e:
        session.rollback()
        print("DB error",e)

    finally:
        session.close()