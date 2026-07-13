import os
import sys
from datetime import datetime

os.environ["PIDS_PROTOCOL_TRACE"] = "true"

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../")))

from app.modules.pids.protocol.messages import parse, MessageType
from app.modules.pids.protocol.mapper import ProtocolEventMapper
from app.modules.pids.protocol.tracer import trace_packet

def run_trace(name, msg_type, body_hex):
    print(f"\n--- {name} ---\n")
    body = bytes.fromhex(body_hex)
    result = parse(msg_type, body)
    
    if result.error:
        print("PARSE ERROR:", result.error)
        return
        
    events = list(ProtocolEventMapper.map_message(result.message, datetime.now()))
    trace_packet(result, events)

run_trace("COMM_STAT", MessageType.COMM_STAT, "01 00 00 00")
run_trace("DEVC_SMRY", MessageType.DEVC_SMRY, "01 00 08")
run_trace("SENSOR_TRBL", MessageType.SENSOR_TRBL, "01 00 10 03 01 00 03 00 05 00")
# 06 (msg type), 01 00 (dev 1), 01 00 (pt 1), 01 (alarm bit 0), 01 (loc count), 01 (active), 00 80 89 43 (dist 275.0), A0 9A E5 41 (lat 28.7005), 75 33 9A 42 (lon 77.1005), 00 00 00 00 (alt 0.0)
run_trace("SENSOR_ALARM", MessageType.SENSOR_ALARM, "01 00 01 00 01 01 01 00 80 89 43 A0 9A E5 41 75 33 9A 42 00 00 00 00")
