"""
Unit tests for the NMI codec and message parsers.

Every test asserts against the *exact* byte sequences shown in the spec
examples (00DA0209-001, Rev AH). If any of these fail we've drifted from
the wire protocol.
"""

from __future__ import annotations

from app.modules.pids.protocol import codec, queries
from app.modules.pids.protocol.constants import MessageType
from app.modules.pids.protocol.messages import (
    CommStatusMessage,
    DatabaseVersionMessage,
    DeviceTypeMessage,
    DiagAlarmMessage,
    DiagAlarmsMessage,
    LoopbackMessage,
    NullMessage,
    SensorAlarmMessage,
    SensorAlarmsMessage,
    VersionMessage,
    parse as parse_body,
)


# ── Framing ──────────────────────────────────────────────────────────────────

def test_null_encoding_matches_spec_example():
    # Spec §NM_MT_NULL: E0 31 01 00 00
    frame = queries.null()
    assert frame == bytes.fromhex("E031010000")


def test_loopback_encoding_matches_spec_example():
    # Spec §NM_MT_LOOPBACK client query: E0 31 03 00 01 AA FF
    frame = queries.loopback(0xAA, 0xFF)
    assert frame == bytes.fromhex("E0310300 01 AA FF".replace(" ", ""))


def test_decode_null_frame():
    frame, consumed = codec.try_decode_one(bytes.fromhex("E031010000"))
    assert frame is not None
    assert consumed == 5
    assert frame.msg_type == MessageType.NULL
    assert frame.body == b""


def test_decode_partial_returns_none():
    frame, consumed = codec.try_decode_one(b"\xE0\x31\x03")
    assert frame is None and consumed == 0


def test_decode_multiple_from_stream():
    # NULL then LOOPBACK response back-to-back
    stream = bytes.fromhex("E031010000") + bytes.fromhex("E031030001 5500".replace(" ", ""))
    frame1, c1 = codec.try_decode_one(stream)
    assert frame1 and frame1.msg_type == MessageType.NULL and c1 == 5
    frame2, c2 = codec.try_decode_one(stream[c1:])
    assert frame2 and frame2.msg_type == MessageType.LOOPBACK
    assert frame2.body == bytes.fromhex("5500")
    assert c2 == 7


# ── Message parsers ──────────────────────────────────────────────────────────

def test_parse_loopback_response():
    # Server response body (bytes 6-7 in spec table): 55 00 → inverted of AA FF
    msg = parse_body(MessageType.LOOPBACK, bytes.fromhex("5500"))
    assert isinstance(msg, LoopbackMessage)
    assert (msg.byte1, msg.byte2) == (0x55, 0x00)


def test_parse_version_2_32_build_6():
    # Spec example bytes 6..9: 02 03 02 06
    msg = parse_body(MessageType.VERSION, bytes.fromhex("02030206"))
    assert isinstance(msg, VersionMessage)
    assert (msg.major, msg.minor, msg.revision, msg.build) == (2, 3, 2, 6)
    # Spec text says this decodes to "2.32 build 6"
    assert msg.to_string() == "2.32 build 6"


def test_parse_devc_type_single_device():
    # Full frame from spec: E0 31 0B 00 02 01 00 01 01 03 00 00 01 00 01
    frame, consumed = codec.try_decode_one(
        bytes.fromhex("E0310B00 02 0100 0101 0300 0001 0001".replace(" ", ""))
    )
    assert frame is not None and consumed == 15
    assert frame.msg_type == MessageType.DEVC_TYPE
    msg = parse_body(frame.msg_type, frame.body)
    assert isinstance(msg, DeviceTypeMessage)
    assert len(msg.devices) == 1
    rec = msg.devices[0]
    assert rec.address == 1
    assert rec.device_type == 0x0101       # example uses 0x0101 as a device
    assert rec.diag_alarm_count == 3
    assert rec.sensor_alarm_count == 256
    assert rec.control_point_count == 256


def test_parse_comm_stat_single_device():
    # Spec: E0 31 05 00 03 01 00 01 02
    frame, consumed = codec.try_decode_one(bytes.fromhex("E031050003 0100 01 02".replace(" ", "")))
    assert frame is not None and consumed == 9
    msg = parse_body(frame.msg_type, frame.body)
    assert isinstance(msg, CommStatusMessage)
    rec = msg.devices[0]
    assert rec.address == 1
    assert rec.connected is True
    # Status byte 0x02 → bit 1 set → Side B fault
    assert rec.side_a_fault is False
    assert rec.side_b_fault is True


def test_parse_diag_alarm():
    # Spec: E0 31 06 00 04 03 00 01 00 01
    frame, consumed = codec.try_decode_one(bytes.fromhex("E031060004 0300 0100 01".replace(" ", "")))
    assert frame is not None and consumed == 10
    msg = parse_body(frame.msg_type, frame.body)
    assert isinstance(msg, DiagAlarmMessage)
    assert msg.device_address == 3
    assert msg.point == 1
    assert msg.active is True


def test_parse_sensor_alarm_with_flexzone_location():
    # Spec §NM_MT_SENSOR_ALARM server response:
    # E0 31 08 00 06 01 00 05 01 01 00 00
    # Note: this example shows the shared header and *no* location bytes
    # (locn_count = 0). We synthesise a variant with one location using the
    # FlexZone bytes 13-14 = 0A C0 (active, side B, 10 m).
    body = (
        bytes.fromhex("0100")   # device 1
        + bytes.fromhex("0500") # point 5
        + bytes([0x01])         # status: alarm=1, tamper=0
        + bytes.fromhex("0100") # locn_count = 1
        + bytes.fromhex("0AC0") # active + side B + 10 m
    )
    msg = parse_body(MessageType.SENSOR_ALARM, body)
    assert isinstance(msg, SensorAlarmMessage)
    assert msg.device_address == 1
    assert msg.point == 5
    assert msg.alarm is True and msg.tamper is False
    assert len(msg.locations) == 1
    loc = msg.locations[0]
    assert loc.distance_m == 10
    assert loc.side_b is True
    assert loc.active is True


def test_parse_sensor_alarms_bitmap_six_points():
    # Spec: E0 31 07 00 07 03 00 06 00 AA 01
    # 6 alarms → 12 bits → 2 bytes payload = AA 01
    # AA = 10101010 → alarm/tamper interleaved starting at bit 0:
    #   bit0=alarm p1 (0 = clear), bit1=tamper p1 (1 = tamper)
    # Interpretation per spec text: "Sensor alarm points 1-4 are in tamper;
    # sensor alarm point 5 is in alarm."
    frame, consumed = codec.try_decode_one(
        bytes.fromhex("E031070007 0300 0600 AA 01".replace(" ", ""))
    )
    assert frame is not None and consumed == 11
    msg = parse_body(frame.msg_type, frame.body)
    assert isinstance(msg, SensorAlarmsMessage)
    assert msg.device_address == 3
    assert msg.point_count == 6
    # Expected: pts 1-4 tamper, pt 5 alarm, pt 6 clear
    expected = [
        (False, True),   # p1
        (False, True),   # p2
        (False, True),   # p3
        (False, True),   # p4
        (True, False),   # p5
        (False, False),  # p6
    ]
    assert list(msg.states) == expected


def test_parse_diag_alarms_bitmap():
    # Synthetic: device 1, 5 points, status byte 0x0B = 00001011b
    # → points 1,2,4 active; points 3,5 inactive.
    body = bytes.fromhex("0100 0500 0B".replace(" ", ""))
    msg = parse_body(MessageType.DIAG_ALARMS, body)
    assert isinstance(msg, DiagAlarmsMessage)
    assert msg.device_address == 1 and msg.point_count == 5
    assert list(msg.states) == [True, True, False, True, False]


def test_parse_db_version():
    # Spec response: E0 31 01 00 1E 01 00 0A 01
    #   The spec-listed length byte is wrong (would truncate the body); the
    #   valid interpretation is a 4-byte body (device 1, version 266 = 0x010A).
    body = bytes.fromhex("0100 0A01".replace(" ", ""))
    msg = parse_body(MessageType.DB_VERSION, body)
    assert isinstance(msg, DatabaseVersionMessage)
    assert msg.device_address == 1
    assert msg.db_version == 0x010A         # 266


def test_null_parser_returns_null_message():
    msg = parse_body(MessageType.NULL, b"")
    assert isinstance(msg, NullMessage)


def test_unhandled_message_type_returns_none():
    # 0x2A is not implemented in this build (NM_MT_TEMP_CONFIG etc.)
    assert parse_body(0x2A, b"\x01\x02") is None


# ── Client query builders ────────────────────────────────────────────────────

def test_devc_type_all_devices_uses_ffff():
    # Spec: -1 as u16 → FF FF for "all devices"
    frame = queries.request_devc_type(None)
    assert frame == bytes.fromhex("E031 0300 02 FFFF".replace(" ", ""))


def test_devc_type_specific_device():
    # Spec: E0 31 03 00 02 01 00 (device 1)
    frame = queries.request_devc_type(1)
    assert frame == bytes.fromhex("E031 0300 02 0100".replace(" ", ""))


def test_version_query_encoding():
    # Spec: E0 31 01 00 18
    frame = queries.request_version()
    assert frame == bytes.fromhex("E031010018")
