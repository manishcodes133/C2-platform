from kafka import KafkaProducer
import json

# producer = KafkaProducer(
#     bootstrap_servers="host.docker.internal:9092",
#     value_serializer=lambda v: json.dumps(v).encode("utf-8"),
# )

producer =None


TOPIC = "tcp_events"

RADAR_TOPIC = "radar_events"

def get_producer():
    global producer
    if producer is None:
        producer = KafkaProducer(
            # bootstrap_servers="localhost:9092",
            bootstrap_servers="localhost:29092",
            value_serializer=lambda v: json.dumps(v).encode("utf-8"),
        )
    return producer



def send_to_kafka(data: dict):
    try:
        producer = get_producer()
        print("🚀 Sending to Kafka:", data)  
        producer.send(TOPIC, value=data)
    except Exception as e:
        print("[KAFKA ERROR]", e)


def send_radar_data(data: dict):
    try:
        producer = get_producer()
        print("📡 Sending Radar data:", data)
        producer.send(RADAR_TOPIC, value=data)
        producer.flush()
    except Exception as e:
        print("[RADAR KAFKA ERROR]", e)
