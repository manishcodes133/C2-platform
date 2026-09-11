# """
# Unit tests for the NMI codec and message parsers.

# Every test asserts against the *exact* byte sequences shown in the spec
# examples (00DA0209-001, Rev AH). If any of these fail we've drifted from
# the wire protocol.
# """

# from __future__ import annotations

# from app.modules.pids.protocol import codec, queries
# from app.modules.pids.protocol.constants import MessageType
# from app.modules.pids.protocol.messages import (
#     CommStatusMessage,
#     DatabaseVersionMessage,
#     DeviceTypeMessage,
#     DiagAlarmMessage,
#     DiagAlarmsMessage,
#     LoopbackMessage,
#     NullMessage,
#     SensorAlarmMessage,
#     SensorAlarmsMessage,
#     VersionMessage,
#     parse as parse_body,
# )


# # ── Framing ──────────────────────────────────────────────────────────────────

# def test_null_encoding_matches_spec_example():
#     # Spec §NM_MT_NULL: E0 31 01 00 00
#     frame = queries.null()
#     assert frame == bytes.fromhex("E031010000")


# def test_loopback_encoding_matches_spec_example():
#     # Spec §NM_MT_LOOPBACK client query: E0 31 03 00 01 AA FF
#     frame = queries.loopback(0xAA, 0xFF)
#     assert frame == bytes.fromhex("E0310300 01 AA FF".replace(" ", ""))


# def test_decode_null_frame():
#     frame, consumed = codec.try_decode_one(bytes.fromhex("E031010000"))
#     assert frame is not None
#     assert consumed == 5
#     assert frame.msg_type == MessageType.NULL
#     assert frame.body == b""


# def test_decode_partial_returns_none():
#     frame, consumed = codec.try_decode_one(b"\xE0\x31\x03")
#     assert frame is None and consumed == 0


# def test_decode_multiple_from_stream():
#     # NULL then LOOPBACK response back-to-back
#     stream = bytes.fromhex("E031010000") + bytes.fromhex("E031030001 5500".replace(" ", ""))
#     frame1, c1 = codec.try_decode_one(stream)
#     assert frame1 and frame1.msg_type == MessageType.NULL and c1 == 5
#     frame2, c2 = codec.try_decode_one(stream[c1:])
#     assert frame2 and frame2.msg_type == MessageType.LOOPBACK
#     assert frame2.body == bytes.fromhex("5500")
#     assert c2 == 7


# # ── Message parsers ──────────────────────────────────────────────────────────

# def test_parse_loopback_response():
#     # Server response body (bytes 6-7 in spec table): 55 00 → inverted of AA FF
#     msg = parse_body(MessageType.LOOPBACK, bytes.fromhex("5500"))
#     assert isinstance(msg, LoopbackMessage)
#     assert (msg.byte1, msg.byte2) == (0x55, 0x00)


# def test_parse_version_2_32_build_6():
#     # Spec example bytes 6..9: 02 03 02 06
#     msg = parse_body(MessageType.VERSION, bytes.fromhex("02030206"))
#     assert isinstance(msg, VersionMessage)
#     assert (msg.major, msg.minor, msg.revision, msg.build) == (2, 3, 2, 6)
#     # Spec text says this decodes to "2.32 build 6"
#     assert msg.to_string() == "2.32 build 6"


# def test_parse_devc_type_single_device():
#     # Full frame from spec: E0 31 0B 00 02 01 00 01 01 03 00 00 01 00 01
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E0310B00 02 0100 0101 0300 0001 0001".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 15
#     assert frame.msg_type == MessageType.DEVC_TYPE
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, DeviceTypeMessage)
#     assert len(msg.devices) == 1
#     rec = msg.devices[0]
#     assert rec.address == 1
#     assert rec.device_type == 0x0101       # example uses 0x0101 as a device
#     assert rec.diag_alarm_count == 3
#     assert rec.sensor_alarm_count == 256
#     assert rec.control_point_count == 256


# def test_parse_devc_type_multiple_devices():
#     body = (
#         bytes.fromhex("0100 0101 0300 0001 0001".replace(" ", "")) +
#         bytes.fromhex("0200 0201 0500 0002 0002".replace(" ", ""))
#     )
#     msg = parse_body(MessageType.DEVC_TYPE, body)
#     assert isinstance(msg, DeviceTypeMessage)
#     assert len(msg.devices) == 2
#     assert msg.devices[1].address == 2
#     assert msg.devices[1].device_type == 0x0102
#     assert msg.devices[1].diag_alarm_count == 5


# def test_parse_devc_type_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     body = bytes.fromhex("0100 0101 0300 0001") # Only 8 bytes
#     with pytest.raises(MessageParseError, match="DEVC_TYPE: need ≥ 10 bytes"):
#         parse_body(MessageType.DEVC_TYPE, body)


# def test_parse_devc_type_unexpected_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     body = bytes.fromhex("0100 0101 0300 0001 0001 AA") # 11 bytes
#     with pytest.raises(MessageParseError, match="multiple of 10 bytes"):
#         parse_body(MessageType.DEVC_TYPE, body)


# def test_parse_devc_type_unknown_device():
#     from app.modules.pids.protocol.constants import NM_NO_DEVC
#     body = bytes.fromhex("0100 FFFF 0300 0001 0001".replace(" ", ""))
#     msg = parse_body(MessageType.DEVC_TYPE, body)
#     assert isinstance(msg, DeviceTypeMessage)
#     assert msg.devices[0].device_type == NM_NO_DEVC


# def test_parse_db_version_single():
#     # 4 byte payload: addr(u16), version(u16)
#     # E0 31 05 00 1E 01 00 05 00 -> address 1, version 5
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E0310500 1E 0100 0500".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 9
#     assert frame.msg_type == MessageType.DB_VERSION
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, DatabaseVersionMessage)
#     assert len(msg.devices) == 1
#     assert msg.devices[0].device_address == 1
#     assert msg.devices[0].db_version == 5


# def test_parse_db_version_multiple():
#     # Multiple records: addr 1 ver 5, addr 2 ver 0xFFFF
#     body = bytes.fromhex("0100 0500".replace(" ", "")) + bytes.fromhex("0200 FFFF".replace(" ", ""))
#     msg = parse_body(MessageType.DB_VERSION, body)
#     assert isinstance(msg, DatabaseVersionMessage)
#     assert len(msg.devices) == 2
#     assert msg.devices[0].device_address == 1
#     assert msg.devices[0].db_version == 5
#     assert msg.devices[1].device_address == 2
#     assert msg.devices[1].db_version == 0xFFFF


# def test_parse_db_version_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     body = bytes.fromhex("0100 05") # 3 bytes
#     with pytest.raises(MessageParseError, match="DB_VERSION: need ≥ 4 bytes"):
#         parse_body(MessageType.DB_VERSION, body)


# def test_parse_db_version_unexpected_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     body = bytes.fromhex("0100 0500 02") # 5 bytes
#     with pytest.raises(MessageParseError, match="multiple of 4 bytes"):
#         parse_body(MessageType.DB_VERSION, body)


# def test_parse_sensor_inuse_valid_bitmap():
#     # 4 points -> 2 bytes of bitmap
#     # E0 31 06 00 16 01 00 04 00 8B AA -> addr 1, 4 points.
#     # 8B (point 0/1), AA (point 2/3)
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E0310600 16 0100 0400 8BAA".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 10
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, SensorInUseMessage)
#     assert msg.device_address == 1
#     assert msg.point_count == 4
#     assert len(msg.points) == 4
    
#     # 8B -> upper nibble=8 (1000), lower nibble=B (1011)
#     # Point 1 (lower): alarm=1, super=1, pre=0, in_use=1 -> B (11 = 8+2+1)
#     assert msg.points[0].alarm_defined is True
#     assert msg.points[0].supervision_defined is True
#     assert msg.points[0].pre_alarm_defined is False
#     assert msg.points[0].in_use is True
#     # Point 2 (upper): alarm=0, super=0, pre=0, in_use=1 -> 8 (8)
#     assert msg.points[1].alarm_defined is False
#     assert msg.points[1].supervision_defined is False
#     assert msg.points[1].pre_alarm_defined is False
#     assert msg.points[1].in_use is True

# def test_parse_sensor_inuse_empty_bitmap():
#     # 0 points -> 0 bytes of bitmap
#     body = bytes.fromhex("0100 0000")
#     msg = parse_body(MessageType.SENSOR_INUSE, body)
#     assert msg.point_count == 0
#     assert len(msg.points) == 0

# def test_parse_sensor_inuse_all_points_enabled():
#     # 2 points -> 1 byte of bitmap (FF)
#     body = bytes.fromhex("0100 0200 FF")
#     msg = parse_body(MessageType.SENSOR_INUSE, body)
#     assert msg.point_count == 2
#     for p in msg.points:
#         assert p.alarm_defined is True
#         assert p.supervision_defined is True
#         assert p.pre_alarm_defined is True
#         assert p.in_use is True

# def test_parse_sensor_inuse_alternating_bits():
#     # 2 points -> 1 byte of bitmap (5A)
#     # 5 (0101) -> upper (point 2): alarm=1, super=0, pre=1, in_use=0
#     # A (1010) -> lower (point 1): alarm=0, super=1, pre=0, in_use=1
#     body = bytes.fromhex("0100 0200 5A")
#     msg = parse_body(MessageType.SENSOR_INUSE, body)
    
#     # Point 1 (lower)
#     assert msg.points[0].alarm_defined is False
#     assert msg.points[0].supervision_defined is True
#     assert msg.points[0].pre_alarm_defined is False
#     assert msg.points[0].in_use is True
    
#     # Point 2 (upper)
#     assert msg.points[1].alarm_defined is True
#     assert msg.points[1].supervision_defined is False
#     assert msg.points[1].pre_alarm_defined is True
#     assert msg.points[1].in_use is False

# def test_parse_sensor_inuse_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     # Missing point count
#     with pytest.raises(MessageParseError, match="SENSOR_INUSE: need ≥ 4 bytes"):
#         parse_body(MessageType.SENSOR_INUSE, bytes.fromhex("0100"))

# def test_parse_sensor_inuse_truncated_bitmap():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     # 4 points need 2 bytes of bitmap, but only 1 byte provided
#     with pytest.raises(MessageParseError):
#         parse_body(MessageType.SENSOR_INUSE, bytes.fromhex("0100 0400 8B"))

# def test_parse_sensor_inuse_payload_length_mismatch():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     # 4 points need exactly 2 bytes of bitmap (4 bytes total = 8)
#     # Give 3 bytes of bitmap (9 bytes total)
#     with pytest.raises(MessageParseError, match="expects 6 bytes"):
#         parse_body(MessageType.SENSOR_INUSE, bytes.fromhex("0100 0400 8BAA BB"))


# def test_parse_control_inuse_valid_bitmap():
#     # 10 points -> 2 bytes of bitmap
#     # E0 31 06 00 19 01 00 0A 00 0F 03 -> addr 1, 10 points.
#     # 0F (points 1-8), 03 (points 9-10)
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E0310600 19 0100 0A00 0F03".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 10
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, ControlInUseMessage)
#     assert msg.device_address == 1
#     assert msg.point_count == 10
#     assert len(msg.points) == 10
    
#     # 0F = 0000 1111 (Points 1-4 in use, 5-8 not)
#     for i in range(4):
#         assert msg.points[i].in_use is True
#     for i in range(4, 8):
#         assert msg.points[i].in_use is False
        
#     # 03 = 0000 0011 (Points 9-10 in use)
#     assert msg.points[8].in_use is True
#     assert msg.points[9].in_use is True

# def test_parse_control_inuse_empty_bitmap():
#     body = bytes.fromhex("0100 0000")
#     msg = parse_body(MessageType.CONTROL_INUSE, body)
#     assert msg.point_count == 0
#     assert len(msg.points) == 0

# def test_parse_control_inuse_all_enabled():
#     # 8 points -> 1 byte of bitmap (FF)
#     body = bytes.fromhex("0100 0800 FF")
#     msg = parse_body(MessageType.CONTROL_INUSE, body)
#     assert msg.point_count == 8
#     for p in msg.points:
#         assert p.in_use is True
#         assert p.alarm_defined is False
#         assert p.supervision_defined is False
#         assert p.pre_alarm_defined is False

# def test_parse_control_inuse_alternating_bits():
#     # 8 points -> 1 byte of bitmap (5A)
#     # 5A = 0101 1010
#     # Bits: 0=0, 1=1, 2=0, 3=1, 4=1, 5=0, 6=1, 7=0
#     # Point 1 (bit 0): False
#     # Point 2 (bit 1): True
#     # Point 3 (bit 2): False
#     # Point 4 (bit 3): True
#     # Point 5 (bit 4): True
#     # Point 6 (bit 5): False
#     # Point 7 (bit 6): True
#     # Point 8 (bit 7): False
#     body = bytes.fromhex("0100 0800 5A")
#     msg = parse_body(MessageType.CONTROL_INUSE, body)
    
#     assert msg.points[0].in_use is False
#     assert msg.points[1].in_use is True
#     assert msg.points[2].in_use is False
#     assert msg.points[3].in_use is True
#     assert msg.points[4].in_use is True
#     assert msg.points[5].in_use is False
#     assert msg.points[6].in_use is True
#     assert msg.points[7].in_use is False

# def test_parse_control_inuse_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="CONTROL_INUSE: need ≥ 4 bytes"):
#         parse_body(MessageType.CONTROL_INUSE, bytes.fromhex("0100"))

# def test_parse_control_inuse_truncated_bitmap():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     # 10 points need 2 bytes of bitmap, but only 1 byte provided
#     with pytest.raises(MessageParseError):
#         parse_body(MessageType.CONTROL_INUSE, bytes.fromhex("0100 0A00 0F"))

# def test_parse_control_inuse_payload_length_mismatch():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     # 10 points need exactly 2 bytes of bitmap (6 bytes total)
#     # Give 3 bytes of bitmap (7 bytes total)
#     with pytest.raises(MessageParseError, match="expects 6 bytes"):
#         parse_body(MessageType.CONTROL_INUSE, bytes.fromhex("0100 0A00 0F03 BB"))


# def test_parse_smry_inuse_valid_bitmap():
#     # 3 bytes total (addr:2, bitmap:1)
#     # E0 31 03 00 17 01 00 15 -> addr 1, bitmap 15 (0001 0101)
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E0310300 17 0100 15".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 8
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, SmryInUseMessage)
#     assert msg.device_address == 1
#     assert msg.point_count == 5
#     assert len(msg.points) == 5
    
#     # 15 = 0001 0101
#     # bit 0=1, bit 1=0, bit 2=1, bit 3=0, bit 4=1
#     assert msg.points[0].in_use is True
#     assert msg.points[1].in_use is False
#     assert msg.points[2].in_use is True
#     assert msg.points[3].in_use is False
#     assert msg.points[4].in_use is True

# def test_parse_smry_inuse_empty_bitmap():
#     body = bytes.fromhex("0100 00")
#     msg = parse_body(MessageType.SMRY_INUSE, body)
#     for p in msg.points:
#         assert p.in_use is False

# def test_parse_smry_inuse_all_enabled():
#     body = bytes.fromhex("0100 1F") # 1F = 0001 1111 (5 bits)
#     msg = parse_body(MessageType.SMRY_INUSE, body)
#     for p in msg.points:
#         assert p.in_use is True

# def test_parse_smry_inuse_alternating_bits():
#     body = bytes.fromhex("0100 0A") # 0A = 0000 1010
#     msg = parse_body(MessageType.SMRY_INUSE, body)
#     assert msg.points[0].in_use is False
#     assert msg.points[1].in_use is True
#     assert msg.points[2].in_use is False
#     assert msg.points[3].in_use is True
#     assert msg.points[4].in_use is False

# def test_parse_smry_inuse_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="SMRY_INUSE expects exactly 3 bytes"):
#         parse_body(MessageType.SMRY_INUSE, bytes.fromhex("0100"))

# def test_parse_smry_inuse_payload_length_mismatch():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="SMRY_INUSE expects exactly 3 bytes"):
#         parse_body(MessageType.SMRY_INUSE, bytes.fromhex("0100 1F 00"))


# def test_parse_desc_normal():
#     # 5 byte struct + UTF-16LE "Zone 1" (6 chars = 12 bytes) + 2 null bytes = 19 bytes
#     # nAddress(1) nPoint(2) bType(0x23: 3=Sensor, user_desc=1) -> 0100 0200 23
#     desc_bytes = "Zone 1\x00".encode("utf-16-le")
#     body = bytes.fromhex("0100 0200 23") + desc_bytes
    
#     msg = parse_body(MessageType.DESC, body)
#     assert isinstance(msg, DescMessage)
#     assert msg.device_address == 1
#     assert msg.point_index == 2
#     assert msg.desc_type == 3
#     assert msg.is_user_desc is True
#     assert msg.description == "Zone 1"

# def test_parse_desc_empty():
#     # Empty description string, just the null terminator
#     desc_bytes = "\x00".encode("utf-16-le")
#     body = bytes.fromhex("0100 0200 04") + desc_bytes # desc_type=4 (Control), user_desc=0
    
#     msg = parse_body(MessageType.DESC, body)
#     assert msg.desc_type == 4
#     assert msg.is_user_desc is False
#     assert msg.description == ""

# def test_parse_desc_maximum_length():
#     # The SDK usually caps descriptions at some length, we just test parser boundary
#     max_desc = "A" * 255
#     desc_bytes = (max_desc + "\x00").encode("utf-16-le")
#     body = bytes.fromhex("0100 0200 05") + desc_bytes
    
#     msg = parse_body(MessageType.DESC, body)
#     assert msg.description == max_desc

# def test_parse_desc_unicode():
#     # Test extended unicode
#     unicode_str = "Front Gate 🚀"
#     desc_bytes = (unicode_str + "\x00").encode("utf-16-le")
#     body = bytes.fromhex("0100 0200 03") + desc_bytes
    
#     msg = parse_body(MessageType.DESC, body)
#     assert msg.description == unicode_str

# def test_parse_desc_short_packet():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="DESC: need ≥ 5 bytes"):
#         parse_body(MessageType.DESC, bytes.fromhex("0100 0200"))

# def test_parse_desc_truncated_payload():
#     # Struct is present, but string payload is corrupt/truncated UTF-16
#     body = bytes.fromhex("0100 0200 03 41")
#     # Will fallback to ascii or ignore
#     msg = parse_body(MessageType.DESC, body)
#     assert msg.description == "A"


# def test_parse_comm_stat_online():
#     # E0 31 05 00 03 01 00 01 00 -> address=1, connected=1, flags=0
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050003 0100 01 00".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
    
#     assert isinstance(msg, CommStatusMessage)
#     assert len(msg.records) == 1
#     assert msg.records[0].address == 1
#     assert msg.records[0].connected is True
#     assert msg.records[0].side_a_fault is False
#     assert msg.records[0].side_b_fault is False

# def test_parse_comm_stat_offline():
#     # E0 31 05 00 03 01 00 00 00 -> address=1, connected=0, flags=0
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050003 0100 00 00".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.records[0].connected is False

# def test_parse_comm_stat_side_a_fault():
#     # flags=1 (Side A)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050003 0100 01 01".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.records[0].side_a_fault is True
#     assert msg.records[0].side_b_fault is False

# def test_parse_comm_stat_side_b_fault():
#     # flags=2 (Side B)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050003 0100 01 02".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.records[0].side_a_fault is False
#     assert msg.records[0].side_b_fault is True

# def test_parse_comm_stat_multiple_devices():
#     # 8 bytes body = 2 devices
#     # Dev 1 (0100) conn=1 flags=0 -> 0100 01 00
#     # Dev 2 (0200) conn=0 flags=3 -> 0200 00 03 (both faults)
#     body = bytes.fromhex("0100 01 00 0200 00 03")
#     msg = parse_body(MessageType.COMM_STAT, body)
#     assert len(msg.records) == 2
    
#     assert msg.records[0].address == 1
#     assert msg.records[0].connected is True
    
#     assert msg.records[1].address == 2
#     assert msg.records[1].connected is False
#     assert msg.records[1].side_a_fault is True
#     assert msg.records[1].side_b_fault is True

# def test_parse_comm_stat_invalid_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="COMM_STAT body must be a multiple of 4 bytes"):
#         parse_body(MessageType.COMM_STAT, bytes.fromhex("0100 01 00 0200 00"))

# def test_parse_comm_stat_short_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="COMM_STAT: need ≥ 4 bytes"):
#         parse_body(MessageType.COMM_STAT, bytes.fromhex("0100 01"))
# def test_parse_devc_smry_normal():
#     # address=1, comm_fail=1, side_fault=0, crit=0, warn=0, tamper=0 (flags=0x01)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031040013 0100 01".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
    
#     assert isinstance(msg, DeviceSummaryMessage)
#     assert msg.device_address == 1
#     assert msg.comm_fail is True
#     assert msg.comm_side_fault is False
#     assert msg.critical_diagnostic is False
#     assert msg.warning_diagnostic is False
#     assert msg.enclosure_tamper is False

# def test_parse_devc_smry_critical_diag():
#     # flags=0x04 (bit 2)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031040013 0100 04".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.critical_diagnostic is True

# def test_parse_devc_smry_warning_diag():
#     # flags=0x08 (bit 3)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031040013 0100 08".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.warning_diagnostic is True

# def test_parse_devc_smry_enclosure_tamper():
#     # flags=0x10 (bit 4)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031040013 0100 10".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.enclosure_tamper is True

# def test_parse_devc_smry_all_flags():
#     # flags=0x1F (bits 0-4)
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031040013 0100 1F".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.comm_fail is True
#     assert msg.comm_side_fault is True
#     assert msg.critical_diagnostic is True
#     assert msg.warning_diagnostic is True
#     assert msg.enclosure_tamper is True

# def test_parse_devc_smry_invalid_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="DEVC_SMRY expects exactly 3 bytes"):
#         parse_body(MessageType.DEVC_SMRY, bytes.fromhex("0100"))

# def test_parse_devc_smry_long_payload():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="DEVC_SMRY expects exactly 3 bytes"):
#         parse_body(MessageType.DEVC_SMRY, bytes.fromhex("0100 01 02"))


# def test_parse_sensor_trbl_none():
#     # E0 31 06 00 14 01 00 05 00 00 -> dev 1, 5 pts, mask 0
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050014 0100 0500 00".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert isinstance(msg, SensorTroubleMessage)
#     assert msg.device_address == 1
#     assert msg.total_points == 5
#     assert len(msg.compromised_points) == 0

# def test_parse_sensor_trbl_one_pt():
#     # bit 2 (pt 3) is set -> mask 04
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031050014 0100 0500 04".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert len(msg.compromised_points) == 1
#     assert msg.compromised_points[0] == 3

# def test_parse_sensor_trbl_multiple_pts():
#     # 10 pts, mask needs 2 bytes. bits 0 (pt 1) and 9 (pt 10) -> 0x01 0x02
#     frame, _ = codec.try_decode_one(bytes.fromhex("E031060014 0100 0A00 0102".replace(" ", "")))
#     msg = parse_body(frame.message_type, frame.body)
#     assert msg.total_points == 10
#     assert len(msg.compromised_points) == 2
#     assert msg.compromised_points[0] == 1
#     assert msg.compromised_points[1] == 10

# def test_parse_sensor_trbl_invalid_length():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="SENSOR_TRBL header: need ≥ 4 bytes"):
#         parse_body(MessageType.SENSOR_TRBL, bytes.fromhex("0100 0A"))

# def test_parse_sensor_trbl_truncated_bitmask():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="SENSOR_TRBL bitmask: need ≥ 6 bytes"):
#         # says 10 pts (needs 2 bytes mask) but only gives 1 byte mask
#         parse_body(MessageType.SENSOR_TRBL, bytes.fromhex("0100 0A00 01"))

# def test_parse_diag_alarm():
#     # Spec: E0 31 06 00 04 03 00 01 00 01
#     frame, consumed = codec.try_decode_one(bytes.fromhex("E031060004 0300 0100 01".replace(" ", "")))
#     assert frame is not None and consumed == 10
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, DiagAlarmMessage)
#     assert msg.device_address == 3
#     assert msg.point == 1
#     assert msg.active is True


# def test_parse_sensor_alarm_no_locations():
#     # header only, locn_count = 0
#     # dev=1, pt=5, status=01 (alarm=1, tamper=0), locn_count=0
#     body = bytes.fromhex("0100 0500 01 0000")
#     msg = parse_body(MessageType.SENSOR_ALARM, body)
#     assert msg.device_address == 1
#     assert msg.point == 5
#     assert msg.alarm is True
#     assert msg.tamper is False
#     assert len(msg.locations) == 0

# def test_parse_sensor_alarm_fiberpatrol():
#     # dev=1, pt=5, status=03 (alarm+tamper), locn_count=1
#     # location: flags=01, dist=10.0, lat=45.0, lng=-75.0, alt=100.0
#     import struct
#     body = bytes.fromhex("0100 0500 03 0100")
#     loc_flags = bytes([0x01])
#     loc_floats = struct.pack("<ffff", 10.0, 45.0, -75.0, 100.0)
#     msg = parse_body(MessageType.SENSOR_ALARM, body + loc_flags + loc_floats)
#     assert msg.alarm is True
#     assert msg.tamper is True
#     assert len(msg.locations) == 1
#     loc = msg.locations[0]
#     assert loc.active is True
#     assert loc.tamper is False
#     assert loc.distance == 10.0
#     assert loc.latitude == 45.0
#     assert loc.longitude == -75.0
#     assert loc.altitude == 100.0

# def test_parse_sensor_alarm_truncated():
#     import pytest
#     from app.modules.pids.protocol.binary import MessageParseError
#     with pytest.raises(MessageParseError, match="SENSOR_ALARM locations"):
#         parse_body(MessageType.SENSOR_ALARM, bytes.fromhex("0100 0500 01 0100"))
# def test_parse_sensor_alarms_bitmap_six_points():
#     # Spec: E0 31 07 00 07 03 00 06 00 AA 01
#     # 6 alarms → 12 bits → 2 bytes payload = AA 01
#     # AA = 10101010 → alarm/tamper interleaved starting at bit 0:
#     #   bit0=alarm p1 (0 = clear), bit1=tamper p1 (1 = tamper)
#     # Interpretation per spec text: "Sensor alarm points 1-4 are in tamper;
#     # sensor alarm point 5 is in alarm."
#     frame, consumed = codec.try_decode_one(
#         bytes.fromhex("E031070007 0300 0600 AA 01".replace(" ", ""))
#     )
#     assert frame is not None and consumed == 11
#     msg = parse_body(frame.msg_type, frame.body)
#     assert isinstance(msg, SensorAlarmsMessage)
#     assert msg.device_address == 3
#     assert msg.point_count == 6
#     # Expected: pts 1-4 tamper, pt 5 alarm, pt 6 clear
#     expected = [
#         (False, True),   # p1
#         (False, True),   # p2
#         (False, True),   # p3
#         (False, True),   # p4
#         (True, False),   # p5
#         (False, False),  # p6
#     ]
#     assert list(msg.states) == expected


# def test_parse_diag_alarms_bitmap():
#     # Synthetic: device 1, 5 points, status byte 0x0B = 00001011b
#     # → points 1,2,4 active; points 3,5 inactive.
#     body = bytes.fromhex("0100 0500 0B".replace(" ", ""))
#     msg = parse_body(MessageType.DIAG_ALARMS, body)
#     assert isinstance(msg, DiagAlarmsMessage)
#     assert msg.device_address == 1 and msg.point_count == 5
#     assert list(msg.states) == [True, True, False, True, False]


# def test_parse_db_version():
#     # Spec response: E0 31 01 00 1E 01 00 0A 01
#     #   The spec-listed length byte is wrong (would truncate the body); the
#     #   valid interpretation is a 4-byte body (device 1, version 266 = 0x010A).
#     body = bytes.fromhex("0100 0A01".replace(" ", ""))
#     msg = parse_body(MessageType.DB_VERSION, body)
#     assert isinstance(msg, DatabaseVersionMessage)
#     assert msg.device_address == 1
#     assert msg.db_version == 0x010A         # 266


# def test_null_parser_returns_null_message():
#     msg = parse_body(MessageType.NULL, b"")
#     assert isinstance(msg, NullMessage)


# def test_unhandled_message_type_returns_none():
#     # 0x2A is not implemented in this build (NM_MT_TEMP_CONFIG etc.)
#     assert parse_body(0x2A, b"\x01\x02") is None


# # ── Client query builders ────────────────────────────────────────────────────

# def test_devc_type_all_devices_uses_ffff():
#     # Spec: -1 as u16 → FF FF for "all devices"
#     frame = queries.request_devc_type(None)
#     assert frame == bytes.fromhex("E031 0300 02 FFFF".replace(" ", ""))


# def test_devc_type_specific_device():
#     # Spec: E0 31 03 00 02 01 00 (device 1)
#     frame = queries.request_devc_type(1)
#     assert frame == bytes.fromhex("E031 0300 02 0100".replace(" ", ""))


# def test_version_query_encoding():
#     # Spec: E0 31 01 00 18
#     frame = queries.request_version()
#     assert frame == bytes.fromhex("E031010018")
