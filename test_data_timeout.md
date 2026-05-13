# 🧪 DATA TIMEOUT TEST SCRIPT

## Quick Test: Verify Stale Data Clearing

### Prerequisites
- Backend running: `cd backend && uvicorn app.main:app --reload`
- Frontend running: `cd frontend && npm run dev`
- Browser DevTools open (F12 → Console tab)

---

## Test 1: SIMULATOR Mode - No Simulator

**Duration:** 10 seconds

**Steps:**
1. Open `http://localhost:5173`
2. Click **SIMULATOR** button
3. Open Console (F12)
4. Wait 10 seconds
5. Observe console logs

**Expected Console Output:**
```
[MODE SWITCH] DEMO → SIMULATOR
[MODE SWITCH] Backend mode set to SIMULATOR
[MODE SWITCH] Connecting WebSockets for SIMULATOR mode
[DATA TIMEOUT] Starting timeout monitor for SIMULATOR mode
[DATA TIMEOUT] Reset timestamp on mode switch
[DATA TIMEOUT] Heartbeat: 2.0s since last data
[DATA TIMEOUT] Heartbeat: 4.0s since last data
[DATA TIMEOUT] No data for 5.2s - CLEARING UI
```

**Expected UI:**
- Map: Empty
- Radar: Empty (just sweep line)
- Target list: 0 targets
- Event log: "⚠️ NO DATA SOURCE ACTIVE - Waiting for SIMULATOR data..."

**Result:** ✅ PASS / ❌ FAIL

---

## Test 2: SIMULATOR Mode - Start Then Stop Simulator

**Duration:** 30 seconds

**Steps:**
1. In SIMULATOR mode
2. Open new terminal:
   ```bash
   cd backend/tools
   python external_simulator_test.py
   ```
3. Wait 5 seconds (targets should appear)
4. Stop simulator (Ctrl+C)
5. Wait 10 seconds
6. Observe console logs

**Expected Console Output (Simulator Running):**
```
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA TIMEOUT] Last data received at 14:23:45
[DATA TIMEOUT] Heartbeat: 0.5s since last data
```

**Expected Console Output (After Stopping):**
```
[DATA TIMEOUT] Heartbeat: 2.1s since last data
[DATA TIMEOUT] Heartbeat: 4.2s since last data
[DATA TIMEOUT] No data for 5.3s - CLEARING UI
```

**Expected UI:**
- While running: Targets visible, moving
- After stopping: All targets cleared after 5s
- Event log: "⚠️ NO DATA SOURCE ACTIVE"

**Result:** ✅ PASS / ❌ FAIL

---

## Test 3: LIVE Mode - No Hardware

**Duration:** 10 seconds

**Steps:**
1. Click **LIVE** button
2. Wait 10 seconds (no hardware connected)
3. Observe console logs

**Expected Console Output:**
```
[MODE SWITCH] SIMULATOR → LIVE
[MODE SWITCH] Backend mode set to LIVE
[MODE SWITCH] Connecting WebSockets for LIVE mode
[DATA TIMEOUT] Starting timeout monitor for LIVE mode
[DATA TIMEOUT] Reset timestamp on mode switch
[DATA TIMEOUT] No data for 5.1s - CLEARING UI
```

**Expected UI:**
- Map: Empty
- Radar: Empty
- Target list: 0 targets
- Event log: "⚠️ NO DATA SOURCE ACTIVE - Waiting for LIVE data..."

**Result:** ✅ PASS / ❌ FAIL

---

## Test 4: Mode Switch Resets Timeout

**Duration:** 10 seconds

**Steps:**
1. In SIMULATOR mode (no simulator)
2. Wait 3 seconds
3. Click **LIVE** button
4. Immediately check console
5. Wait 5 more seconds

**Expected Console Output:**
```
[MODE SWITCH] SIMULATOR → LIVE
[DATA TIMEOUT] Reset timestamp on mode switch
[DATA TIMEOUT] Starting timeout monitor for LIVE mode
[DATA TIMEOUT] Heartbeat: 2.0s since last data
[DATA TIMEOUT] Heartbeat: 4.0s since last data
[DATA TIMEOUT] No data for 5.1s - CLEARING UI
```

**Expected Behavior:**
- Timeout counter resets to 0 on mode switch
- Fresh 5-second window in LIVE mode
- No immediate clearing (waits full 5s)

**Result:** ✅ PASS / ❌ FAIL

---

## Test 5: DEMO Mode - No Timeout

**Duration:** 10 seconds

**Steps:**
1. Click **DEMO** button
2. Wait 10 seconds
3. Observe console logs

**Expected Console Output:**
```
[MODE SWITCH] LIVE → DEMO
[MODE SWITCH] Disconnecting all WebSockets for DEMO mode
[INIT] Populating initial DEMO data
```

**Expected Console Output (NOT Present):**
```
❌ [DATA TIMEOUT] Starting timeout monitor
❌ [DATA TIMEOUT] No data for 5.0s - CLEARING UI
```

**Expected UI:**
- Targets: 2 demo drones
- Targets moving continuously
- No timeout warnings

**Result:** ✅ PASS / ❌ FAIL

---

## Test 6: Continuous Data Flow

**Duration:** 30 seconds

**Steps:**
1. In SIMULATOR mode
2. Start simulator: `python backend/tools/external_simulator_test.py`
3. Let run for 30 seconds
4. Observe console logs

**Expected Console Output:**
```
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA TIMEOUT] Last data received at 14:23:45
[DATA TIMEOUT] Heartbeat: 0.5s since last data
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA TIMEOUT] Last data received at 14:23:46
[DATA TIMEOUT] Heartbeat: 0.5s since last data
... continuous ...
```

**Expected Console Output (NOT Present):**
```
❌ [DATA TIMEOUT] No data for 5.0s - CLEARING UI
```

**Expected UI:**
- Targets continuously updating
- No timeout warnings
- Smooth data flow

**Result:** ✅ PASS / ❌ FAIL

---

## Summary Checklist

- [ ] Test 1: SIMULATOR mode with no simulator → UI clears after 5s
- [ ] Test 2: Simulator stops → UI clears after 5s
- [ ] Test 3: LIVE mode with no hardware → UI clears after 5s
- [ ] Test 4: Mode switch resets timeout counter
- [ ] Test 5: DEMO mode has no timeout monitor
- [ ] Test 6: Continuous data flow has no timeouts

---

## Expected Results

**All Tests Pass:** ✅ System working correctly  
**Any Test Fails:** ❌ Review console logs and check implementation

---

## Debugging Tips

### No console logs appearing
- Check browser DevTools is open
- Verify Console tab is selected
- Enable "Preserve log"
- Set log level to "Verbose"

### Timeout not triggering
- Verify mode is LIVE or SIMULATOR (not DEMO)
- Check `lastDataTimestamp.current` is being updated
- Verify `dataTimeoutRef.current` is not null

### UI not clearing
- Check `state.targets.length > 0` before timeout
- Verify `setState` is being called
- Check for React rendering issues

---

## Quick Verification

```bash
# Check implementation
grep -c "DATA TIMEOUT" frontend/src/features/anti-drone/useAntiDroneData.ts

# Expected: 7 (7 occurrences of "DATA TIMEOUT")
```

---

**Test Date:** ___________  
**Tester:** ___________  
**Overall Result:** ✅ PASS / ❌ FAIL  
**Notes:** ___________________________________________
