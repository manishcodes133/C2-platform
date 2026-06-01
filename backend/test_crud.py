from datetime import datetime, timezone
from app.database import SessionLocal
from app.models import SignalAnalyzer

db = SessionLocal()
try:
    # CREATE
    print("[1] CREATE: Inserting new signal analyzer record...")
    record = SignalAnalyzer(
        source_id="RADAR-001",
        timestamp=datetime.now(timezone.utc),
        frequency_hz=2400000000,
        center_frequency_hz=2400000000,
        bandwidth_hz=40000000.0,
        power_dbm=-45.5,
        snr_db=18.2,
        modulation="QPSK",
        classification="COMMUNICATIONS",
        confidence=0.92,
        latitude=28.567,
        longitude=77.321,
        doa_deg=45.5,
        sample_count=1024,
        device_type="SDR-N210"
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    record_id = record.id
    print(f"? Created: ID={record_id}")
    
    # READ
    print("\n[2] READ: Fetching all records...")
    all_records = db.query(SignalAnalyzer).all()
    print(f"? Found {len(all_records)} record(s)")
    
    # READ by ID
    print(f"\n[3] READ by ID: Fetching record ID={record_id}...")
    fetched = db.query(SignalAnalyzer).filter(SignalAnalyzer.id == record_id).first()
    if fetched:
        print(f"? Fetched: source_id={fetched.source_id}, freq={fetched.frequency_hz}Hz, power={fetched.power_dbm}dBm")
    
    # UPDATE
    print(f"\n[4] UPDATE: Modifying record {record_id}...")
    fetched.classification = "JAMMER_ACTIVITY"
    fetched.confidence = 0.88
    db.commit()
    print(f"? Updated: classification={fetched.classification}, confidence={fetched.confidence}")
    
    # DELETE
    print(f"\n[5] DELETE: Removing record {record_id}...")
    db.delete(fetched)
    db.commit()
    print(f"? Deleted")
    
    # Verify deletion
    remaining = db.query(SignalAnalyzer).filter(SignalAnalyzer.id == record_id).first()
    if not remaining:
        print(f"? Verified: Record {record_id} no longer exists")
    
    print("\n??? ALL CRUD OPERATIONS SUCCESSFUL ???")
    
except Exception as e:
    print(f"? Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    db.close()
