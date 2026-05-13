# ⚡ FINAL TEST GUIDE - Source Validation

## 🎯 Quick Test (2 minutes)

### Test 1: SIMULATOR Mode - No Simulator

```bash
# 1. Start backend
cd backend && uvicorn app.main:app --reload

# 2. Start frontend
cd frontend && npm run dev

# 3. Open browser
http://localhost:5173

# 4. Open Console (F12)

# 5. Click SIMULATOR button

# 6. Wait 5 seconds
```

**Expected Console Output:**
```
[MODE SWITCH] DEMO → SIMULATOR
[MODE SWITCH] Backend mode set to SIMULATOR
[DATA TIMEOUT] Starting timeout monitor for SIMULATOR mode
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA UPDATE] 0 valid targets from SIMULATOR mode
[DATA TIMEOUT] No data for 3.2s - CLEARING UI
```

**Expected UI:**
- Targets: **0** ✅
- Map: **Empty** ✅
- Event log: **"⚠️ NO DATA SOURCE ACTIVE"** ✅

---

### Test 2: Start Simulator

```bash
# In new terminal
cd backend/tools
python external_simulator_test.py
```

**Expected Console Output:**
```
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA TIMEOUT] Last data received at 14:23:45
[DATA UPDATE] 2 valid targets from SIMULATOR mode
```

**Expected UI:**
- Targets: **2+** ✅
- Map: **Markers moving** ✅
- Event log: **Detections** ✅

---

### Test 3: Stop Simulator

```bash
# In simulator terminal
Ctrl+C
```

**Expected Console Output:**
```
[DATA TIMEOUT] Heartbeat: 2.1s since last data
[DATA TIMEOUT] No data for 3.2s - CLEARING UI
```

**Expected UI:**
- Targets: **0** (cleared after 3s) ✅
- Map: **Empty** ✅
- Event log: **"⚠️ NO DATA SOURCE ACTIVE"** ✅

---

## 🔍 Validation Checks

### Check 1: Source Tagging (Backend)

```bash
# Check backend logs
# Should see:
[FUSION] Broadcasting with source: simulator, mode: SIMULATOR
```

### Check 2: Source Filtering (Frontend)

```javascript
// In browser console, watch for:
[SOURCE FILTER] ❌ BLOCKED: Message source 'LIVE' != current mode 'SIMULATOR'
```

### Check 3: Data Validation

```javascript
// Watch for:
[DATA VALIDATION] ❌ BLOCKED: Invalid track
[DATA VALIDATION] Filtered 1 invalid tracks
```

---

## ✅ Success Criteria

- [ ] SIMULATOR mode with no simulator → Empty UI after 3s
- [ ] Simulator starts → Data appears immediately
- [ ] Simulator stops → UI clears after 3s
- [ ] Console shows source validation logs
- [ ] Console shows data validation logs
- [ ] No cross-source data leakage

---

## 🚨 If Test Fails

### Problem: Data still showing after 3 seconds

**Check:**
```javascript
// Browser console
// Look for [DATA TIMEOUT] logs
// If missing, frontend not updated
```

**Fix:**
```bash
cd frontend
npm run dev
# Hard refresh: Ctrl+F5
```

---

### Problem: Source filter not working

**Check:**
```javascript
// Browser console
// Look for [SOURCE FILTER] logs
// If missing, check backend source tagging
```

**Fix:**
```bash
cd backend
uvicorn app.main:app --reload
```

---

### Problem: Invalid data not blocked

**Check:**
```javascript
// Browser console
// Look for [DATA VALIDATION] logs
```

**Fix:**
- Check backend data format
- Ensure tracks have id, lat, lon

---

## 📊 Expected Timeline

```
Time 0s:   Switch to SIMULATOR mode
           Console: [MODE SWITCH]
           
Time 0.5s: Backend broadcasts empty tracks
           Console: [WS DATA] fusion_state
           Console: [DATA UPDATE] 0 valid targets
           
Time 2s:   Timeout checker runs
           Console: [DATA TIMEOUT] Heartbeat: 2.0s
           
Time 3s:   Timeout triggered
           Console: [DATA TIMEOUT] No data for 3.2s - CLEARING UI
           UI: All targets cleared
           Event log: "⚠️ NO DATA SOURCE ACTIVE"
```

---

## 🎯 Final Verification

```bash
# Run all checks
grep -c "SOURCE FILTER" frontend/src/features/anti-drone/useAntiDroneData.ts
# Expected: 2

grep -c "DATA VALIDATION" frontend/src/features/anti-drone/useAntiDroneData.ts
# Expected: 6

grep -c "source.*current_mode" backend/app/services/fusion_service.py
# Expected: 1
```

---

**Status:** Ready for testing  
**Timeout:** 3 seconds  
**Validation:** Triple-layer  
**Expected Result:** ZERO stale data
