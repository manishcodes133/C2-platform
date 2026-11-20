# from kafka import KafkaProducer
# import json

# # producer = KafkaProducer(
# #     bootstrap_servers="host.docker.internal:9092",
# #     value_serializer=lambda v: json.dumps(v).encode("utf-8"),
# # )

# producer =None


# TOPIC = "tcp_events"

# RADAR_TOPIC = "radar_events"

# def get_producer():
#     global producer
#     if producer is None:
#         producer = KafkaProducer(
#             # bootstrap_servers="localhost:9092",
#             bootstrap_servers="localhost:29092",
#             value_serializer=lambda v: json.dumps(v).encode("utf-8"),
#         )
#     return producer



# def send_to_kafka(data: dict):
#     try:
#         producer = get_producer()
#         print("🚀 Sending to Kafka:", data)  
#         producer.send(TOPIC, value=data)
#     except Exception as e:
#         print("[KAFKA ERROR]", e)


# def send_radar_data(data: dict):
#     try:
#         producer = get_producer()
#         print("📡 Sending Radar data:", data)
#         producer.send(RADAR_TOPIC, value=data)
#         producer.flush()
#     except Exception as e:
#         print("[RADAR KAFKA ERROR]", e)


from kafka import KafkaProducer
import json
import os
import time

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
            # Inside Docker use KAFKA_BOOTSTRAP_SERVERS=kafka:9092; "localhost" is the container itself.
            bootstrap_servers=os.getenv("KAFKA_BOOTSTRAP_SERVERS", "localhost:29092"),
            value_serializer=lambda v: json.dumps(v).encode("utf-8"),
            # Fail fast when the broker is unreachable so a packet is never held up for long.
            max_block_ms=1000,
        )
    return producer



_kafka_down_until = 0.0


def send_to_kafka(data: dict) -> bool:
    """Returns True if the message was handed to Kafka, False if Kafka is unavailable."""
    global _kafka_down_until
    if time.monotonic() < _kafka_down_until:
        return False
    try:
        producer = get_producer()
        producer.send(TOPIC, value=data)
        return True
    except Exception as e:
        print("[KAFKA ERROR]", e)
        # Avoid blocking every packet on broker connection timeouts.
        _kafka_down_until = time.monotonic() + 15
        return False


def send_radar_data(data: dict):
    try:
        producer = get_producer()
        print("📡 Sending Radar data:", data)
        producer.send(RADAR_TOPIC, value=data)
        producer.flush()
    except Exception as e:
        print("[RADAR KAFKA ERROR]", e)
