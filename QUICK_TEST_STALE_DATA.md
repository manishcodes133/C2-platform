# ⚡ QUICK TEST: Stale Data Elimination

## 30-Second Test

### Setup
```bash
# Terminal 1: Backend
cd backend && uvicorn app.main:app --reload

# Terminal 2: Frontend  
cd frontend && npm run dev

# Browser: http://localhost:5173
# Open DevTools: F12 → Console
```

---

## Test: Simulator OFF

**Steps:**
1. Click **SIMULATOR** button
2. Wait 10 seconds
3. Check console

**Expected:**
```
[DATA TIMEOUT] Starting timeout monitor for SIMULATOR mode
[DATA TIMEOUT] No data for 5.2s - CLEARING UI
```

**UI:**
- Map: Empty ✅
- Targets: 0 ✅
- Event log: "⚠️ NO DATA SOURCE ACTIVE" ✅

---

## Test: Simulator ON → OFF

**Steps:**
1. In SIMULATOR mode
2. Run: `python backend/tools/external_simulator_test.py`
3. Wait 5s (targets appear)
4. Stop simulator (Ctrl+C)
5. Wait 10s

**Expected:**
- Targets appear ✅
- After stop: Targets clear in 5s ✅
- Console: `[DATA TIMEOUT] No data for 5.3s - CLEARING UI` ✅

---

## Console Logs to Watch

| Log | Status |
|-----|--------|
| `[DATA TIMEOUT] Starting timeout monitor` | ✅ Monitor active |
| `[DATA TIMEOUT] Last data received` | ✅ Data flowing |
| `[DATA TIMEOUT] Heartbeat: 2.1s` | ✅ Normal |
| `[DATA TIMEOUT] No data for 5.2s - CLEARING UI` | ✅ Timeout triggered |

---

## Quick Verification

```bash
grep -c "DATA TIMEOUT" frontend/src/features/anti-drone/useAntiDroneData.ts
# Expected: 7
```

---

## Success Criteria

- [ ] Timeout monitor starts in SIMULATOR mode
- [ ] UI clears after 5 seconds without data
- [ ] Console logs appear
- [ ] Event log shows "NO DATA SOURCE ACTIVE"
- [ ] Targets = 0 after timeout

**Result:** ✅ PASS / ❌ FAIL

---

**Status:** Ready for deployment  
**Timeout:** 5 seconds  
**Modes:** LIVE + SIMULATOR only
