import sys
import os

# Add the backend root to the Python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../")))

from app.modules.pids.protocol.messages import parse
from app.modules.pids.protocol.constants import MessageType

def test_comm_stat():
    print("Testing COMM_STAT with sample packet: 03 01 00 00 00")
    # Body excludes the message type (03)
    body = bytes.fromhex("01 00 00 00")
    
    result = parse(MessageType.COMM_STAT, body)
    
    if result.error:
        print(f"FAILED: {result.error}")
        return
        
    msg = result.message
    print(f"Parsed Message: {msg}")
    
    assert len(msg.devices) == 1
    assert msg.devices[0].address == 1
    assert msg.devices[0].connected is False
    assert msg.devices[0].side_a_fault is False
    assert msg.devices[0].side_b_fault is False
    print("SUCCESS: COMM_STAT matched spec.\n")

def test_devc_smry():
    print("Testing DEVC_SMRY with sample packet: 13 01 00 08 (Warning Diagnostic)")
    # Body excludes the message type (13)
    body = bytes.fromhex("01 00 08")
    result = parse(MessageType.DEVC_SMRY, body)
    if result.error:
        print(f"FAILED: {result.error}")
        return
        
    msg = result.message
    print(f"Parsed Message: {msg}")
    
    assert msg.device_address == 1
    assert msg.comm_fail is False
    assert msg.comm_side_fault is False
    assert msg.critical_diagnostic is False
    assert msg.warning_diagnostic is True
    assert msg.enclosure_tamper is False
    print("SUCCESS: DEVC_SMRY matched spec.\n")

def test_devc_smry_bits():
    print("Testing DEVC_SMRY bit permutations")
    
    cases = [
        (0x00, False, False, False, False, False),
        (0x01, True,  False, False, False, False),
        (0x02, False, True,  False, False, False),
        (0x04, False, False, True,  False, False),
        (0x08, False, False, False, True,  False),
        (0x10, False, False, False, False, True),
        (0x1F, True,  True,  True,  True,  True),
    ]
    
    for val, c_fail, c_side, c_crit, c_warn, c_tamp in cases:
        body = bytes([0x01, 0x00, val])
        result = parse(MessageType.DEVC_SMRY, body)
        msg = result.message
        assert msg.comm_fail == c_fail
        assert msg.comm_side_fault == c_side
        assert msg.critical_diagnostic == c_crit
        assert msg.warning_diagnostic == c_warn
        assert msg.enclosure_tamper == c_tamp
    print("SUCCESS: All DEVC_SMRY bit permutations passed.\n")

def test_malformed_packets():
    print("Testing malformed packets")
    
    # 1. Truncated packet (DEVC_SMRY expects 3 bytes, given 2)
    res = parse(MessageType.DEVC_SMRY, bytes.fromhex("01 00"))
    assert res.error is not None
    assert "need ≥ 3 bytes" in res.error
    
    # 2. Missing bytes / empty body
    res = parse(MessageType.DEVC_SMRY, b"")
    assert res.error is not None
    
    # 3. Invalid opcode
    res = parse(0xFF, bytes.fromhex("01 00 00"))
    assert res.error is not None
    assert "Unknown opcode: 0xFF" in res.error
    
    print("SUCCESS: Malformed packets correctly returned ParseResult.error without crashing.\n")

def test_sensor_trbl():
    print("Testing SENSOR_TRBL (0x14)")
    
    # 1. Healthy: 16 points (2 bytes of bitmask), all 0
    # Address: 01 00, Points: 10 00 (16), Bits: 00 00
    body = bytes.fromhex("01 00 10 00 00 00")
    res = parse(MessageType.SENSOR_TRBL, body)
    assert res.error is None
    msg = res.message
    assert msg.device_address == 1
    assert msg.total_points == 16
    assert len(msg.compromised_points) == 0
    
    # 2. Compromised: 8 points (1 byte), points 1, 3, 5 are compromised.
    # 1-indexed: 1, 3, 5 means bit 0, 2, 4 are set -> 00010101 = 0x15
    body = bytes.fromhex("02 00 08 00 15")
    res = parse(MessageType.SENSOR_TRBL, body)
    assert res.error is None
    msg = res.message
    assert msg.device_address == 2
    assert msg.total_points == 8
    assert msg.compromised_points == (1, 3, 5)
    
    # 3. Truncated Bitmask
    body = bytes.fromhex("01 00 10 00 00") # needs 2 bytes of bitmask, gave 1
    res = parse(MessageType.SENSOR_TRBL, body)
    assert res.error is not None
    assert "need ≥ 6 bytes" in res.error
    
    print("SUCCESS: SENSOR_TRBL matched spec.\n")

def test_sensor_alarm():
    import math
    print("Testing SENSOR_ALARM (0x06)")
    
    # 1. No locations (Location Disabled)
    # 06 01 00 01 00 01 00 00
    body_no_loc = bytes.fromhex("01 00 01 00 01 00 00")
    res = parse(MessageType.SENSOR_ALARM, body_no_loc)
    assert res.error is None
    msg = res.message
    assert msg.device_address == 1
    assert msg.point == 1
    assert msg.alarm is True
    assert msg.tamper is False
    assert len(msg.locations) == 0
    
    # 2. One location (FiberPatrol)
    # 06 01 00 01 00 01 01 00 01 00 80 89 43 A0 9A E5 41 75 33 9A 42 00 00 00 00
    body_one_loc = bytes.fromhex("01 00 01 00 01 01 00 01 00 80 89 43 A0 9A E5 41 75 33 9A 42 00 00 00 00")
    res = parse(MessageType.SENSOR_ALARM, body_one_loc)
    assert res.error is None
    msg = res.message
    assert len(msg.locations) == 1
    loc = msg.locations[0]
    assert loc.active is True
    assert loc.tamper is False
    assert math.isclose(loc.distance, 275.0, rel_tol=1e-5)
    assert math.isclose(loc.latitude, 28.70050048828125, rel_tol=1e-5)
    assert math.isclose(loc.longitude, 77.10050201416016, rel_tol=1e-5)
    assert math.isclose(loc.altitude, 0.0, rel_tol=1e-5)
    
    # 3. Multiple locations synthetic
    # We'll just duplicate the location block
    loc_block = "01 00 80 89 43 A0 9A E5 41 75 33 9A 42 00 00 00 00"
    body_multi = bytes.fromhex("01 00 01 00 01 02 00 " + loc_block + loc_block)
    res = parse(MessageType.SENSOR_ALARM, body_multi)
    assert res.error is None
    assert len(res.message.locations) == 2
    
    # 4. Legacy format (OmniTrax) - 2 bytes per location
    body_legacy = bytes.fromhex("01 00 01 00 01 01 00 FF 80") # distance 128 (0x80), active True (0xFF)
    res = parse(MessageType.SENSOR_ALARM, body_legacy)
    assert res.error is None
    assert len(res.message.locations) == 1
    assert res.message.locations[0].active is True
    assert math.isclose(res.message.locations[0].distance, 128.0, rel_tol=1e-5)
    
    # 5. Malformed/truncated float
    body_trunc = bytes.fromhex("01 00 01 00 01 01 00 01 00 80 89") # missing rest of float
    res = parse(MessageType.SENSOR_ALARM, body_trunc)
    assert res.error is not None
    assert "truncated" in res.error or "expected" in res.error
    
    # 6. Invalid location count (says 2, gave 0)
    body_invalid_count = bytes.fromhex("01 00 01 00 01 02 00")
    res = parse(MessageType.SENSOR_ALARM, body_invalid_count)
    assert res.error is not None
    assert "truncated" in res.error or "expected" in res.error
    
    print("SUCCESS: SENSOR_ALARM matched spec and backwards compatibility.\n")

if __name__ == "__main__":
    test_comm_stat()
    test_devc_smry()
    test_devc_smry_bits()
    test_malformed_packets()
    test_sensor_trbl()
    test_sensor_alarm()
