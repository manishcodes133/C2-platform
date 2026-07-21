import sys
import os

sys.path.append(os.path.abspath("E:/Documents/c2-platform/backend"))
from app.modules.pids.protocol.messages import parse_sensor_alarm, parse
from app.modules.pids.protocol.constants import MessageType

body = bytes([0x01, 0x00, 0x03, 0x00, 0x01, 0x01, 0x00, 0x20, 0x80])
try:
    print("Testing parse_sensor_alarm with 9-byte body:")
    msg = parse(MessageType.SENSOR_ALARM, body)
    print("Result Error:", msg.error)
    print("Result Message:", msg.message)
except Exception as e:
    import traceback
    traceback.print_exc()
