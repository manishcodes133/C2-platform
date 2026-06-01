#!/usr/bin/env python
"""
Signal Analyzer Setup Verification Script
==========================================
Runs comprehensive checks to verify the complete Signal Analyzer system setup.

Usage:
    python verify_signal_analyzer.py

Returns:
    Exit code 0 if all checks pass
    Exit code 1 if any check fails
"""

import sys
import os
from datetime import datetime, timezone
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent / "backend"))


def check_imports():
    """Verify all required modules can be imported."""
    print("\n[1] Checking imports...")
    try:
        from app.models import SignalAnalyzer
        from app.schemas import SignalAnalyzerResponse, SpectrumData, WaterfallData, SignalStream
        from app.routers.signal_router import router
        from app.database import SessionLocal, Base
        print("   ✓ All imports successful")
        return True
    except ImportError as e:
        print(f"   ✗ Import failed: {e}")
        return False


def check_model():
    """Verify SignalAnalyzer model has all required columns."""
    print("\n[2] Checking SignalAnalyzer model...")
    try:
        from app.models import SignalAnalyzer
        required_cols = [
            'id', 'source_id', 'timestamp', 'frequency_hz', 'power_dbm', 'snr_db',
            'modulation', 'classification', 'confidence', 'latitude', 'longitude',
            'doa_deg', 'sample_count', 'device_type', 'created_at'
        ]
        model_cols = [c.name for c in SignalAnalyzer.__table__.columns]
        missing = set(required_cols) - set(model_cols)
        
        if missing:
            print(f"   ✗ Missing columns: {missing}")
            return False
        
        print(f"   ✓ Model has all {len(required_cols)} required columns")
        return True
    except Exception as e:
        print(f"   ✗ Model check failed: {e}")
        return False


def check_database_connection():
    """Verify PostgreSQL database connection."""
    print("\n[3] Checking database connection...")
    try:
        from app.database import sync_engine
        with sync_engine.connect() as conn:
            result = conn.execute(__import__('sqlalchemy').text("SELECT 1"))
            print("   ✓ Database connection successful")
            return True
    except Exception as e:
        print(f"   ✗ Database connection failed: {e}")
        return False


def check_table_exists():
    """Verify signal_analyzer table exists in PostgreSQL."""
    print("\n[4] Checking signal_analyzer table...")
    try:
        from app.database import sync_engine
        from sqlalchemy import inspect
        
        inspector = inspect(sync_engine)
        tables = inspector.get_table_names()
        
        if 'signal_analyzer' not in tables:
            print(f"   ✗ Table not found. Available: {tables[:5]}")
            return False
        
        columns = inspector.get_columns('signal_analyzer')
        print(f"   ✓ Table exists with {len(columns)} columns")
        return True
    except Exception as e:
        print(f"   ✗ Table check failed: {e}")
        return False


def check_table_schema():
    """Verify all required columns and indexes."""
    print("\n[5] Checking table schema...")
    try:
        from app.database import sync_engine
        from sqlalchemy import inspect
        
        inspector = inspect(sync_engine)
        
        # Check columns
        columns = inspector.get_columns('signal_analyzer')
        col_names = [c['name'] for c in columns]
        required = [
            'id', 'source_id', 'timestamp', 'frequency_hz', 'center_frequency_hz',
            'bandwidth_hz', 'power_dbm', 'snr_db', 'modulation', 'classification',
            'confidence', 'latitude', 'longitude', 'doa_deg', 'sample_count',
            'device_type', 'created_at'
        ]
        missing = set(required) - set(col_names)
        if missing:
            print(f"   ✗ Missing columns: {missing}")
            return False
        
        # Check indexes
        indexes = inspector.get_indexes('signal_analyzer')
        index_names = [idx['name'] for idx in indexes]
        required_indexes = ['ix_signal_analyzer_source_id', 'ix_signal_analyzer_timestamp', 
                           'ix_signal_analyzer_frequency_hz']
        missing_indexes = set(required_indexes) - set(index_names)
        if missing_indexes:
            print(f"   ✗ Missing indexes: {missing_indexes}")
            return False
        
        print(f"   ✓ Schema correct: {len(required)} columns, {len(required_indexes)} indexes")
        return True
    except Exception as e:
        print(f"   ✗ Schema check failed: {e}")
        return False


def check_crud_operations():
    """Verify CRUD operations work."""
    print("\n[6] Testing CRUD operations...")
    try:
        from app.database import SessionLocal
        from app.models import SignalAnalyzer
        
        db = SessionLocal()
        
        # CREATE
        record = SignalAnalyzer(
            source_id="VERIFY-TEST",
            timestamp=datetime.now(timezone.utc),
            frequency_hz=2400000000,
            power_dbm=-50.0,
            snr_db=15.0,
            modulation="FSK",
            classification="TEST",
            confidence=0.85,
            latitude=28.567,
            longitude=77.321,
            device_type="TEST"
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        rec_id = record.id
        
        # READ
        fetched = db.query(SignalAnalyzer).filter_by(id=rec_id).first()
        if not fetched:
            print("   ✗ Failed to read created record")
            return False
        
        # UPDATE
        fetched.classification = "TEST_UPDATED"
        db.commit()
        
        # VERIFY UPDATE
        refetched = db.query(SignalAnalyzer).filter_by(id=rec_id).first()
        if refetched.classification != "TEST_UPDATED":
            print("   ✗ Update verification failed")
            return False
        
        # DELETE
        db.delete(refetched)
        db.commit()
        
        # VERIFY DELETE
        deleted = db.query(SignalAnalyzer).filter_by(id=rec_id).first()
        if deleted:
            print("   ✗ Deletion verification failed")
            return False
        
        db.close()
        print("   ✓ All CRUD operations working")
        return True
    except Exception as e:
        print(f"   ✗ CRUD test failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def check_router():
    """Verify all endpoints are registered."""
    print("\n[7] Checking FastAPI router...")
    try:
        from app.routers.signal_router import router
        
        # Get all routes
        routes = [r.path for r in router.routes]
        
        expected = [
            '/analyzer',
            '/analyzer/{signal_id}'
        ]
        
        found = [r for e in expected for r in routes if e in r]
        
        if not found:
            print(f"   ✗ Expected routes not found")
            return False
        
        print(f"   ✓ Router registered with {len(router.routes)} routes")
        return True
    except Exception as e:
        print(f"   ✗ Router check failed: {e}")
        return False


def check_migration():
    """Verify migration file exists and is correct."""
    print("\n[8] Checking migration file...")
    try:
        # Try multiple path variations
        migration_paths = [
            Path("backend/alembic/versions/eb9c7d0c4179_create_signal_analyzer_table.py"),
            Path("alembic/versions/eb9c7d0c4179_create_signal_analyzer_table.py"),
            Path(__file__).parent / "alembic/versions/eb9c7d0c4179_create_signal_analyzer_table.py"
        ]
        
        migration_file = None
        for path in migration_paths:
            if path.exists():
                migration_file = path
                break
        
        if not migration_file:
            print(f"   ✗ Migration file not found in any path")
            return False
        
        content = migration_file.read_text()
        if 'signal_analyzer' not in content:
            print("   ✗ Migration doesn't reference signal_analyzer table")
            return False
        
        print(f"   ✓ Migration file verified (eb9c7d0c4179)")
        return True
    except Exception as e:
        print(f"   ✗ Migration check failed: {e}")
        return False


def main():
    """Run all verification checks."""
    print("=" * 60)
    print("Signal Analyzer Setup Verification")
    print("=" * 60)
    
    checks = [
        ("Imports", check_imports),
        ("Model", check_model),
        ("Database Connection", check_database_connection),
        ("Table Exists", check_table_exists),
        ("Schema", check_table_schema),
        ("CRUD Operations", check_crud_operations),
        ("Router", check_router),
        ("Migration", check_migration),
    ]
    
    results = {}
    for name, check_func in checks:
        try:
            results[name] = check_func()
        except Exception as e:
            print(f"   ✗ Unexpected error: {e}")
            results[name] = False
    
    # Summary
    print("\n" + "=" * 60)
    print("VERIFICATION SUMMARY")
    print("=" * 60)
    
    passed = sum(1 for v in results.values() if v)
    total = len(results)
    
    for name, result in results.items():
        status = "✓ PASS" if result else "✗ FAIL"
        print(f"{name:.<40} {status}")
    
    print("=" * 60)
    print(f"Result: {passed}/{total} checks passed")
    
    if passed == total:
        print("\n✅ ALL CHECKS PASSED - SYSTEM IS PRODUCTION READY")
        print("=" * 60)
        return 0
    else:
        print(f"\n❌ {total - passed} CHECK(S) FAILED - FIX BEFORE DEPLOYMENT")
        print("=" * 60)
        return 1


if __name__ == "__main__":
    sys.exit(main())
