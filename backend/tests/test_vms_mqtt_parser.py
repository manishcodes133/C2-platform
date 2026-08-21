import json
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
from app.modules.vms.mqtt.parser import MQTTMessageParser
from app.modules.vms.mqtt.schemas import MQTTMessageMetadata

def test_vms_mqtt_parser_generic():
    parser = MQTTMessageParser()

    # 1. ANPR structure (testing PascalCase properties, boolean parsing, nested properties)
    anpr_payload = {
        "cameraId": "camera-uuid-1",
        "cameraName": "ANPR Cam 1",
        "eventName": "ANPR",
        "alertType": "ANPR_ALERT",
        "severity": "HIGH",
        "alertTime": "2026-08-21T12:00:00Z",
        "PlateNumber": "DL1LQ1975",
        "VehicleColor": "White",
        "Speed": "87",
        "NoHelmet": "True",
        "SpeedViolated": "true",
        "RedLightViolated": "False",
        "properties": {
            "CustomProp1": "value1",
            "SpeedViolated": "true"
        }
    }
    
    parsed_anpr = parser.parse("client1/alerts", json.dumps(anpr_payload))
    assert parsed_anpr.camera_id == "camera-uuid-1"
    assert parsed_anpr.camera_name == "ANPR Cam 1"
    assert parsed_anpr.event_name == "ANPR"
    assert parsed_anpr.alert_type == "ANPR_ALERT"
    assert parsed_anpr.severity == "HIGH"
    # Metadata assertions
    assert parsed_anpr.i2v_metadata["PlateNumber"] == "DL1LQ1975"
    assert parsed_anpr.i2v_metadata["VehicleColor"] == "White"
    assert parsed_anpr.i2v_metadata["Speed"] == "87"
    # Boolean normalization
    assert parsed_anpr.i2v_metadata["NoHelmet"] is True
    assert parsed_anpr.i2v_metadata["SpeedViolated"] is True
    assert parsed_anpr.i2v_metadata["RedLightViolated"] is False
    assert parsed_anpr.i2v_metadata["CustomProp1"] == "value1"
    # Raw payload preservation
    assert parsed_anpr.raw_payload_data["PlateNumber"] == "DL1LQ1975"

    # 2. Face Detection structure (testing snake_case envelope, dynamic face attributes)
    face_payload = {
        "camera_id": "camera-uuid-2",
        "camera_name": "Front Entrance Cam",
        "event_name": "FACE_DETECTED",
        "alert_type": "face_alert",
        "severity": "medium",
        "alert_time": "2026-08-21T12:05:00Z",
        "faceId": "face-12345",
        "confidence": "0.95",
        "age": "28",
        "gender": "Male"
    }

    parsed_face = parser.parse("client1/alerts", json.dumps(face_payload))
    assert parsed_face.camera_id == "camera-uuid-2"
    assert parsed_face.camera_name == "Front Entrance Cam"
    assert parsed_face.event_name == "FACE_DETECTED"
    assert parsed_face.alert_type == "face_alert"
    assert parsed_face.severity == "MEDIUM"
    assert parsed_face.i2v_metadata["faceId"] == "face-12345"
    assert parsed_face.i2v_metadata["confidence"] == "0.95"
    assert parsed_face.i2v_metadata["age"] == "28"
    assert parsed_face.i2v_metadata["gender"] == "Male"

    # 3. Intrusion Detection structure (testing short keys, level to severity, zone/duration fields)
    intrusion_payload = {
        "cam_id": "camera-uuid-3",
        "cam_name": "Perimeter Cam 4",
        "event": "INTRUSION",
        "type": "intrusion_alert",
        "level": "critical",
        "time": "2026-08-21T12:10:00Z",
        "zone": "Zone A",
        "objectType": "Person",
        "duration": "12",
        "properties": {
            "Intruded": "True"
        }
    }

    parsed_intrusion = parser.parse("client1/alerts", json.dumps(intrusion_payload))
    assert parsed_intrusion.camera_id == "camera-uuid-3"
    assert parsed_intrusion.camera_name == "Perimeter Cam 4"
    assert parsed_intrusion.event_name == "INTRUSION"
    assert parsed_intrusion.alert_type == "intrusion_alert"
    assert parsed_intrusion.severity == "CRITICAL"
    assert parsed_intrusion.zone_id == "Zone A"
    assert parsed_intrusion.i2v_metadata["objectType"] == "Person"
    assert parsed_intrusion.i2v_metadata["duration"] == "12"
    assert parsed_intrusion.i2v_metadata["Intruded"] is True

if __name__ == "__main__":
    import sys
    try:
        test_vms_mqtt_parser_generic()
        print("ALL TESTS PASSED SUCCESSFULLY!")
        sys.exit(0)
    except Exception as e:
        print("TEST FAILED:", e)
        sys.exit(1)
