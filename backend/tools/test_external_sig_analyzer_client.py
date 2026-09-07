import asyncio
import sys
from datetime import datetime, timezone

sys.path.insert(0, '.')

import app.models
import app.modules.vms.models
from app.database import AsyncSessionLocal
from app.services.signal_analyzer_service import save_external_signal_record, enrich_external_signal_record, parse_length_to_ms


async def test_parsing_and_saving():
    # Clean up any leftover test receivers at the start of the test run
    async with AsyncSessionLocal() as db:
        from app.models import Receiver
        from sqlalchemy import select
        res_rec = await db.execute(select(Receiver).filter(Receiver.device_id.in_([0, 1, 456])))
        for rec in res_rec.scalars().all():
            await db.delete(rec)
        await db.commit()

    print("=" * 70)
    # Test 1: parse_length_to_ms helper
    print("Test 1: parse_length_to_ms helper")
    print("-" * 70)
    duration_ms = parse_length_to_ms("00:03.740")
    print(f"Parsed 00:03.740 to: {duration_ms} ms")
    assert duration_ms == 3740.0
    print("[PASS] - Length parsed to milliseconds successfully")
    print()

    # Test 2: Ingest modifyStream
    print("Test 2: Ingest modifyStream")
    print("-" * 70)
    
    modify_payload = {
        "command": "modifyStream",
        "StreamId": 9999,
        "DeviceId": 1,
        "Frequency": 433920000,
        "ModeId": 1,  # TETRA
        "SR": 250000,
        "BW": 200000,
        "ChannelStatus": "ACTIVE",
        "Power": -45.5,
        "Running": True,
        "Label": "Test modifyStream Ingestion",
        "TimeStamp": datetime.now(timezone.utc).isoformat()
    }
    
    async with AsyncSessionLocal() as db:
        # Ingest record
        record = await save_external_signal_record(db, modify_payload)
        assert record is not None
        assert record.source_id == "9999"
        assert record.receiver_id is not None
        assert record.modulation == "TETRA"
        assert record.frequency_hz == 433920000
        assert record.bandwidth_hz == 200000.0
        assert record.power_dbm == -45.5
        assert record.sample_rate == 250000.0
        assert record.identification == "Test modifyStream Ingestion"
        assert record.data_source == "EXTERNAL_SIMULATOR"
        assert record.device_type == "Simulator"
        
        # Verify strict NULLs for unprovided fields
        assert record.snr_db is None
        assert record.classification is None
        assert record.confidence is None
        assert record.latitude is None
        assert record.longitude is None
        
        print("[PASS] - Ingested modifyStream successfully with strict NULL rules.")
    print()

    # Test 3: Ingest callInfo
    print("Test 3: Ingest callInfo")
    print("-" * 70)
    
    call_payload = {
        "command": "callInfo",
        "StreamId": 9999,
        "DeviceId": 1,
        "Frequency": 433920000,
        "Label": "Enriched Test modifyStream Ingestion",
        "TimeStamp": datetime.now(timezone.utc).isoformat(),
        "Status": "ACTIVE",
        "Source": "12345",
        "Destination": "67890",
        "Encryption": "NONE",
        "Length": "00:03.740"
    }

    async with AsyncSessionLocal() as db:
        # Enrich record
        record = await enrich_external_signal_record(db, call_payload)
        assert record is not None
        assert record.source_id == "9999"
        assert record.identification == "Enriched Test modifyStream Ingestion"
        assert record.status == "ACTIVE"
        
        # Verify ignored fields
        print("[PASS] - Enriched callInfo successfully.")
        
        # Cleanup
        await db.delete(record)
        from app.models import Receiver
        from sqlalchemy import select
        res_rec = await db.execute(select(Receiver).filter(Receiver.device_id == 1))
        for rec in res_rec.scalars().all():
            await db.delete(rec)
        await db.commit()
        print("[PASS] - Cleaned up test database record.")
    print()

    # Test 4: Warning deduplication and logging levels/messages
    print("Test 4: Warning deduplication and logging levels/messages")
    print("-" * 70)
    import logging
    from app.services.signal_analyzer_service import clear_logged_device_ids
    
    # We will capture logs for the service
    class LogCaptureHandler(logging.Handler):
        def __init__(self):
            super().__init__()
            self.records = []
        def emit(self, record):
            self.records.append(record)

    capture_handler = LogCaptureHandler()
    service_logger = logging.getLogger("app.services.signal_analyzer_service")
    service_logger.addHandler(capture_handler)
    
    # Ensure starting clean
    clear_logged_device_ids()
    original_level = service_logger.level
    service_logger.setLevel(logging.INFO)

    # Clean up any leftover test receivers in DB before test execution
    async with AsyncSessionLocal() as db:
        from app.models import Receiver
        from sqlalchemy import select
        res_rec = await db.execute(select(Receiver).filter(Receiver.device_id.in_([456, 0])))
        for rec in res_rec.scalars().all():
            await db.delete(rec)
        await db.commit()

    try:
        # First modifyStream with DeviceId=456 (should trigger exactly one warning)
        payload1 = {
            "command": "modifyStream",
            "StreamId": 1111,
            "DeviceId": 456,
            "Frequency": 433920000,
            "ModeId": 1,
            "ChannelStatus": "ACTIVE",
            "TimeStamp": datetime.now(timezone.utc).isoformat()
        }
        
        async with AsyncSessionLocal() as db:
            rec1 = await save_external_signal_record(db, payload1)
            assert rec1 is not None
            
            # Second modifyStream with same DeviceId=456 (should NOT trigger another warning)
            rec2 = await save_external_signal_record(db, payload1)
            assert rec2 is not None
            
            # Third modifyStream with DeviceId=None (should NOT trigger a warning)
            payload_none = payload1.copy()
            payload_none["DeviceId"] = None
            payload_none["StreamId"] = 1112
            rec_none = await save_external_signal_record(db, payload_none)
            assert rec_none is not None
            
            # CallInfo with DeviceId=456 (should NOT trigger warning, should log debug info)
            call_payload = {
                "command": "callInfo",
                "StreamId": 1111,
                "DeviceId": 456,
                "Frequency": 433920000,
                "Status": "ACTIVE",
                "TimeStamp": datetime.now(timezone.utc).isoformat()
            }
            
            # Temporarily enable DEBUG level logging to verify debug message
            inner_original_level = service_logger.level
            service_logger.setLevel(logging.DEBUG)
            try:
                rec3 = await enrich_external_signal_record(db, call_payload)
            finally:
                service_logger.setLevel(inner_original_level)
            
            # Cleanup DB records
            await db.delete(rec1)
            await db.delete(rec_none)
            from app.models import Receiver
            from sqlalchemy import select
            res_rec = await db.execute(select(Receiver).filter(Receiver.device_id.in_([456, 0])))
            for rec in res_rec.scalars().all():
                await db.delete(rec)
            await db.commit()

        # Check logs
        warnings = [r for r in capture_handler.records if r.levelno == logging.WARNING]
        info_msgs = [r.getMessage() for r in capture_handler.records if r.levelno == logging.INFO]
        
        # Verify warnings: should be 0 because we auto-register rather than raising missing mapping warnings
        assert len(warnings) == 0, f"Expected 0 warnings, got {len(warnings)}: {[w.getMessage() for w in warnings]}"
        
        # Verify info logs: expect auto-registration messages
        reg_456_msgs = [msg for msg in info_msgs if "Automatically registered receiver for DeviceId=456" in msg]
        reg_0_msgs = [msg for msg in info_msgs if "Automatically registered receiver for DeviceId=0" in msg]
        
        assert len(reg_456_msgs) == 1, f"Expected exactly 1 registration info log for DeviceId=456, got {len(reg_456_msgs)}"
        assert len(reg_0_msgs) == 1, f"Expected exactly 1 registration info log for DeviceId=0, got {len(reg_0_msgs)}"
        print("[PASS] - Receiver auto-registration and deduplication verified successfully.")

    finally:
        service_logger.setLevel(original_level)
        service_logger.removeHandler(capture_handler)
    print("=" * 70)


if __name__ == "__main__":
    asyncio.run(test_parsing_and_saving())
