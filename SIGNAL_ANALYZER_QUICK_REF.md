# Signal Analyzer - Quick Reference

## ✅ Setup Complete

**Status:** Production Ready  
**Migration:** eb9c7d0c4179  
**Table:** signal_analyzer (17 columns, 3 indexes)  
**Database:** PostgreSQL ✓ Connected  
**FastAPI:** 5 endpoints registered  
**CRUD:** All operations verified ✓  

---

## 🚀 Quick Start Commands

```bash
# Start services
cd c:\Users\Admin\Desktop\c2-platform
docker compose up -d

# Install dependencies (first time only)
cd backend
pip install -r requirements.txt

# Apply migrations
alembic upgrade head

# Run FastAPI
uvicorn app.main:app --reload --port 8000
```

Then visit: http://127.0.0.1:8000/docs

---

## 📡 API Endpoints

| Method | Endpoint | Purpose | Perm |
|--------|----------|---------|------|
| POST | `/signal/analyzer` | Create record | write |
| GET | `/signal/analyzer` | List records | read |
| GET | `/signal/analyzer/{id}` | Get record | read |
| PATCH | `/signal/analyzer/{id}` | Update record | write |
| DELETE | `/signal/analyzer/{id}` | Delete record | write |

---

## 📊 Database Table

**signal_analyzer**
- `id` (PK, BIGINT, auto-increment)
- `source_id` (VARCHAR, indexed)
- `timestamp` (TIMESTAMP, indexed)
- `frequency_hz` (BIGINT, indexed)
- `power_dbm`, `snr_db` (FLOAT)
- `modulation`, `classification` (VARCHAR)
- `confidence` (FLOAT)
- `latitude`, `longitude`, `doa_deg` (FLOAT)
- `sample_count` (BIGINT)
- `device_type` (VARCHAR)
- `created_at` (TIMESTAMP, auto-set)

---

## 📝 Example Request

```bash
curl -X POST http://127.0.0.1:8000/signal/analyzer \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{
    "source_id": "RADAR-001",
    "timestamp": "2026-05-15T15:48:00Z",
    "frequency_hz": 2400000000,
    "power_dbm": -45.5,
    "snr_db": 18.2,
    "modulation": "QPSK",
    "classification": "COMMUNICATIONS",
    "confidence": 0.92,
    "latitude": 28.567,
    "longitude": 77.321,
    "doa_deg": 45.5,
    "device_type": "SDR-N210"
  }'
```

---

## 🔑 Required Permissions

- `spectrum:read` - List, Get operations
- `spectrum:write` - Create, Update, Delete operations

Assign to user roles via the RBAC system.

---

## 📂 Files Modified

- `backend/app/models.py` - Added SignalAnalyzer model (line 357)
- `backend/app/schemas.py` - Added 4 schemas for Signal Analyzer
- `backend/app/routers/signal_router.py` - Added 5 CRUD endpoints
- `backend/alembic/versions/eb9c7d0c4179_create_signal_analyzer_table.py` - Migration

---

## 🧪 Test CRUD

```python
cd c:\Users\Admin\Desktop\c2-platform\backend

python << 'EOF'
from datetime import datetime, timezone
from app.database import SessionLocal
from app.models import SignalAnalyzer

db = SessionLocal()

# Create
rec = SignalAnalyzer(source_id="TEST", timestamp=datetime.now(timezone.utc), 
                     frequency_hz=2400000000, power_dbm=-50.0, snr_db=15.0)
db.add(rec)
db.commit()
print(f"Created: {rec.id}")

# Read
rows = db.query(SignalAnalyzer).all()
print(f"Found: {len(rows)} records")

# Update
rec.classification = "TEST"
db.commit()
print(f"Updated: {rec.classification}")

# Delete
db.delete(rec)
db.commit()
print("Deleted")

db.close()
EOF
```

---

## 🔧 Troubleshooting

| Issue | Solution |
|-------|----------|
| DB not connecting | `docker compose ps` → check PostgreSQL running |
| Migration not found | `alembic history --indicate-current` |
| Port 8000 in use | `uvicorn app.main:app --port 9000` |
| Import error | `pip install -r requirements.txt` |
| Table not created | `alembic upgrade head` |

---

## 📖 Full Documentation

See: `SIGNAL_ANALYZER_SETUP.md` for complete setup guide, troubleshooting, and production deployment instructions.

---

**Status:** ✅ Production Ready  
**Last Update:** May 15, 2026
