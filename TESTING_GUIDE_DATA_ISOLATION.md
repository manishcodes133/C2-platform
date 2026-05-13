# 🧪 TESTING GUIDE: END-TO-END DATA SOURCE ISOLATION

## Quick Start

1. **Start Backend:**
   ```bash
   cd backend
   uvicorn app.main:app --reload --port 8000
   ```

2. **Start Frontend:**
   ```bash
   cd frontend
   npm run dev
   ```

3. **Open Browser:**
   - Navigate to: `http://localhost:5173`
   - Open DevTools: `F12` or `Ctrl+Shift+I`
   - Go to Console tab

---

## 🎯 Test Scenarios

### Test 1: Initial DEMO Mode

**Expected Behavior:**
- ✔ UI shows 2 initial drones (DRONE_01, DRONE_02)
- ✔ Drones move and update every 600ms
- ✔ New drones appear periodically
- ✔ Event log shows detections
- ✔ Radar scope shows targets

**Console Output:**
```
[INIT] Populating initial DEMO data
```

**Verification:**
- Map should show 2 moving targets
- Radar scope should show 2 blips
- Event log should have detection entries
- Target list should show 2 drones

---

### Test 2: Switch to LIVE Mode

**Steps:**
1. Click the **LIVE** button in the mode selector

**Expected Behavior:**
- ✔ All targets disappear immediately
- ✔ Map clears
- ✔ Radar scope clears
- ✔ Event log clears (except mode switch message)
- ✔ UI shows empty state
- ✔ No demo data appears
- ✔ WebSockets attempt to connect

**Console Output:**
```
[MODE SWITCH] DEMO → LIVE
[MODE SWITCH] Backend mode set to LIVE
[MODE SWITCH] Connecting WebSockets for LIVE mode
```

**Verification:**
- Target count: 0
- Map: empty
- Radar scope: empty (just sweep line)
- Event log: only "Mode switched to LIVE"
- No new targets appear (demo generator stopped)

---

### Test 3: Switch to SIMULATOR Mode

**Steps:**
1. Click the **SIMULATOR** button

**Expected Behavior:**
- ✔ All targets disappear immediately
- ✔ Complete state reset
- ✔ UI shows empty state
- ✔ WebSockets reconnect
- ✔ Simulator panel shows "DISCONNECTED" (if simulator not running)

**Console Output:**
```
[MODE SWITCH] LIVE → SIMULATOR
[MODE SWITCH] Backend mode set to SIMULATOR
[MODE SWITCH] Connecting WebSockets for SIMULATOR mode
```

**Verification:**
- Target count: 0
- Simulator panel: shows connection status
- No demo data appears
- Event log: only mode switch message

---

### Test 4: Start External Simulator

**Steps:**
1. In SIMULATOR mode
2. Open new terminal:
   ```bash
   cd backend/tools
   python external_simulator_test.py
   ```

**Expected Behavior:**
- ✔ Simulator panel shows "CONNECTED"
- ✔ Targets appear from simulator
- ✔ Targets update in real-time
- ✔ Event log shows detections from simulator

**Console Output:**
```
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
```

**Verification:**
- Simulator panel: "CONNECTED" (green)
- Packet rate: > 0
- Targets appear on map
- Radar scope shows targets
- Event log shows detections

---

### Test 5: Switch Back to DEMO

**Steps:**
1. Click the **DEMO** button

**Expected Behavior:**
- ✔ WebSockets disconnect
- ✔ Simulator data clears
- ✔ Demo data populates after 1-2 seconds
- ✔ Demo generator resumes

**Console Output:**
```
[MODE SWITCH] SIMULATOR → DEMO
[MODE SWITCH] Backend mode set to DEMO
[MODE SWITCH] Disconnecting all WebSockets for DEMO mode
[INIT] Populating initial DEMO data
```

**Verification:**
- WebSockets: all offline
- Demo targets appear
- Targets start moving
- Demo generator running

---

### Test 6: WebSocket Filtering (Advanced)

**Scenario:** WebSocket message arrives in wrong mode

**Expected Behavior:**
- ✔ Message blocked
- ✔ Console warning logged
- ✔ UI not updated

**Console Output:**
```
[WS FILTER] Blocked fusion message in DEMO mode
```

OR

```
[WS FILTER] Blocked message from source 'live' (current mode: SIMULATOR)
```

---

## 🔍 Verification Checklist

### DEMO Mode
- [ ] Initial state: 2 drones
- [ ] Drones move continuously
- [ ] New drones appear every ~9 seconds
- [ ] Drones disappear every ~13 seconds
- [ ] Event log updates
- [ ] No WebSocket connections
- [ ] Console: `[INIT] Populating initial DEMO data`

### LIVE Mode
- [ ] All targets cleared on switch
- [ ] UI shows empty state
- [ ] No demo data appears
- [ ] WebSockets connect
- [ ] Console: `[MODE SWITCH] Connecting WebSockets for LIVE mode`
- [ ] If hardware connected: real data appears
- [ ] If no hardware: UI stays empty

### SIMULATOR Mode
- [ ] All targets cleared on switch
- [ ] UI shows empty state
- [ ] No demo data appears
- [ ] WebSockets connect
- [ ] Simulator panel visible
- [ ] Console: `[MODE SWITCH] Connecting WebSockets for SIMULATOR mode`
- [ ] If simulator running: simulator data appears
- [ ] If no simulator: UI stays empty

---

## 🚨 Common Issues

### Issue 1: Demo data appears in LIVE mode
**Cause:** Demo generator not properly stopped  
**Fix:** Check line 388 in `useAntiDroneData.ts`:
```typescript
if (prev.mode !== "DEMO") return prev;
```

### Issue 2: Old targets persist after mode switch
**Cause:** State not cleared  
**Fix:** Check `setMode` function (line 502) has:
```typescript
targets: [],           // Clear all targets
```

### Issue 3: WebSocket messages in DEMO mode
**Cause:** WebSocket filtering not working  
**Fix:** Check line 279 has:
```typescript
if (modeRef.current !== "LIVE" && modeRef.current !== "SIMULATOR") {
  console.warn(`[WS FILTER] Blocked ${channel} message in ${modeRef.current} mode`);
  return;
}
```

### Issue 4: No console logs
**Cause:** Browser console not open or logs cleared  
**Fix:** 
- Open DevTools (F12)
- Go to Console tab
- Ensure "Preserve log" is checked

---

## 📊 Performance Metrics

### DEMO Mode
- Update interval: 600ms
- Targets: 0-4 (dynamic)
- CPU usage: Low
- Memory: Stable

### LIVE Mode
- Update interval: Real-time (WebSocket)
- Targets: Depends on hardware
- CPU usage: Low
- Memory: Stable

### SIMULATOR Mode
- Update interval: Real-time (WebSocket)
- Targets: Depends on simulator
- CPU usage: Low
- Memory: Stable

---

## 🎯 Success Criteria

✅ **DEMO mode:**
- Demo data visible
- Continuous updates
- No WebSocket connections

✅ **LIVE mode:**
- Empty state (no hardware)
- No demo data
- WebSocket connections active
- Real data appears when hardware connects

✅ **SIMULATOR mode:**
- Empty state (no simulator)
- No demo data
- WebSocket connections active
- Simulator data appears when simulator connects

✅ **Mode switching:**
- Instant state clear
- No data leakage
- Console logs visible
- Smooth transitions

---

## 📝 Test Report Template

```
Date: ___________
Tester: ___________

DEMO Mode:
[ ] Initial data loads
[ ] Targets move
[ ] No WebSocket connections
[ ] Console logs correct

LIVE Mode:
[ ] State clears on switch
[ ] No demo data
[ ] WebSockets connect
[ ] Empty state shown
[ ] Console logs correct

SIMULATOR Mode:
[ ] State clears on switch
[ ] No demo data
[ ] WebSockets connect
[ ] Simulator panel visible
[ ] Console logs correct

Mode Switching:
[ ] DEMO → LIVE: clean
[ ] LIVE → SIMULATOR: clean
[ ] SIMULATOR → DEMO: clean
[ ] No data leakage observed

Issues Found:
___________________________________________
___________________________________________

Overall Status: [ ] PASS  [ ] FAIL
```

---

## 🔗 Related Documentation

- `END_TO_END_DATA_ISOLATION.md` - Implementation details
- `STRICT_MODE_ISOLATION.md` - Backend isolation
- `MODE_ISOLATION_COMPLETE.md` - Complete system overview
- `SIMULATOR_QUICKSTART.md` - Simulator setup guide

---

**Last Updated:** 2026-04-26  
**System:** Military-Grade Anti-Drone Command System  
**Status:** ✅ READY FOR TESTING
