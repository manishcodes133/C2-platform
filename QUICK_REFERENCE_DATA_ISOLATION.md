# 🚀 QUICK REFERENCE: DATA SOURCE ISOLATION

## 🎯 One-Page Overview

### System Behavior

| Mode | Demo Generator | WebSockets | Data Source | Initial State |
|------|---------------|------------|-------------|---------------|
| **DEMO** | ✅ RUNNING | ❌ DISCONNECTED | UI-generated | 2 demo drones |
| **LIVE** | ❌ STOPPED | ✅ CONNECTED | Real hardware (port 5000) | Empty |
| **SIMULATOR** | ❌ STOPPED | ✅ CONNECTED | External sim (port 9100) | Empty |

---

## 🔥 Key Implementation Points

### 1. Demo Generator Control
```typescript
// Line 388: frontend/src/features/anti-drone/useAntiDroneData.ts
if (prev.mode !== "DEMO") return prev;  // ONLY run in DEMO mode
```

### 2. WebSocket Filtering
```typescript
// Lines 269-283
if (modeRef.current !== "LIVE" && modeRef.current !== "SIMULATOR") {
  console.warn(`[WS FILTER] Blocked ${channel} message`);
  return;
}
```

### 3. State Reset
```typescript
// Line 502
setState((prev) => ({
  ...prev,
  mode,
  targets: [],      // Clear all
  logs: [],         // Clear all
  history: [],      // Clear all
  // ... reset everything
}));
```

---

## 🧪 Quick Test

```bash
# 1. Start services
cd backend && uvicorn app.main:app --reload &
cd frontend && npm run dev

# 2. Open browser
# http://localhost:5173

# 3. Open DevTools Console (F12)

# 4. Test mode switching
# Click: DEMO → LIVE → SIMULATOR → DEMO

# 5. Verify console logs
# [MODE SWITCH] DEMO → LIVE
# [MODE SWITCH] LIVE → SIMULATOR
# [MODE SWITCH] SIMULATOR → DEMO
```

---

## ✅ Verification

```bash
# Run verification script
bash verify_frontend_isolation.sh  # Linux/Mac
verify_frontend_isolation.bat      # Windows
```

**Expected:** All 6 checks pass ✅

---

## 🔍 Console Logs to Watch

| Log | Meaning |
|-----|---------|
| `[INIT] Populating initial DEMO data` | Demo mode initialized |
| `[MODE SWITCH] DEMO → LIVE` | Mode changed |
| `[MODE SWITCH] Connecting WebSockets` | WebSockets starting |
| `[WS FILTER] Blocked fusion message` | Message filtered |
| `[WS DATA] fusion: fusion_state` | Data received |

---

## 🚨 Troubleshooting

| Problem | Solution |
|---------|----------|
| Demo data in LIVE mode | Check line 388: `if (prev.mode !== "DEMO")` |
| Old targets persist | Check line 502: `targets: []` |
| No console logs | Open DevTools, check "Preserve log" |
| WebSocket errors | Check backend is running on port 8000 |

---

## 📁 Key Files

1. `frontend/src/features/anti-drone/useAntiDroneData.ts` - Main data hook
2. `END_TO_END_DATA_ISOLATION.md` - Full documentation
3. `TESTING_GUIDE_DATA_ISOLATION.md` - Testing guide
4. `verify_frontend_isolation.sh` - Verification script

---

## 🎯 Success Criteria

✅ DEMO mode: Shows fake data  
✅ LIVE mode: Empty (no hardware)  
✅ SIMULATOR mode: Empty (no simulator)  
✅ No data leakage between modes  
✅ Clean state on mode switch  
✅ Console logs visible  

---

## 📞 Quick Commands

```bash
# Verify implementation
bash verify_frontend_isolation.sh

# Start backend
cd backend && uvicorn app.main:app --reload

# Start frontend
cd frontend && npm run dev

# Start external simulator
cd backend/tools && python external_simulator_test.py

# Check backend mode
curl http://localhost:8000/mode/status

# Set backend mode
curl -X POST http://localhost:8000/mode/set \
  -H "Content-Type: application/json" \
  -d '{"mode": "SIMULATOR"}'
```

---

**Status:** ✅ COMPLETE  
**Date:** 2026-04-26  
**System:** Military-Grade Anti-Drone Command System
