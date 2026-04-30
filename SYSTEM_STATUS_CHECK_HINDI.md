# 🔍 System Status Check - Hindi Guide

## Aapka Sawal

**"Live aur simulator kese kaam kar raha hai simulator to abhi mene on bhi nahi kiya hai system per"**

Yeh bilkul valid concern hai. Agar simulator ON nahi hai, toh SIMULATOR mode mein koi data NAHI dikhna chahiye.

---

## 🎯 Expected Behavior (Sahi Behavior)

### DEMO Mode
- **Data Source:** UI-generated fake data
- **Kya Dikhega:** 2 demo drones (DRONE_01, DRONE_02)
- **Kab:** Hamesha (simulator ON/OFF se farak nahi padta)

### LIVE Mode  
- **Data Source:** Real radar hardware (TCP port 5000)
- **Kya Dikhega:** 
  - ✅ Agar hardware connected hai → Real data
  - ❌ Agar hardware nahi hai → **EMPTY (kuch nahi)**
- **Simulator:** Koi effect nahi

### SIMULATOR Mode
- **Data Source:** External simulator (TCP port 9100)
- **Kya Dikhega:**
  - ✅ Agar simulator ON hai → Simulator data
  - ❌ Agar simulator OFF hai → **EMPTY (kuch nahi)**
- **Hardware:** Koi effect nahi

---

## 🚨 Agar Aapko Yeh Dikh Raha Hai (PROBLEM)

### Problem 1: SIMULATOR mode mein data dikh raha hai (simulator OFF hai)
**Reason:** 
- Purana cached data
- Backend se stale data broadcast ho raha hai
- Frontend timeout kaam nahi kar raha

**Solution:** 
1. Browser refresh karo (Ctrl+F5)
2. Backend restart karo
3. Console logs check karo

---

### Problem 2: LIVE mode mein data dikh raha hai (hardware nahi hai)
**Reason:**
- Demo generator abhi bhi chal raha hai
- WebSocket filtering kaam nahi kar raha
- Purana data clear nahi hua

**Solution:**
1. Browser console check karo
2. Mode switch karo: DEMO → LIVE
3. 5 seconds wait karo (auto clear hona chahiye)

---

## ✅ Quick Test Kaise Karein

### Test 1: SIMULATOR Mode (Simulator OFF)

**Steps:**
```
1. Browser open karo: http://localhost:5173
2. SIMULATOR button click karo
3. Browser console open karo (F12)
4. 10 seconds wait karo
```

**Expected Result:**
```
Console mein dikhna chahiye:
[MODE SWITCH] DEMO → SIMULATOR
[DATA TIMEOUT] Starting timeout monitor for SIMULATOR mode
[DATA TIMEOUT] No data for 5.2s - CLEARING UI

UI mein:
- Map: EMPTY (koi marker nahi)
- Targets: 0
- Event log: "⚠️ NO DATA SOURCE ACTIVE - Waiting for SIMULATOR data..."
```

**Agar yeh nahi dikh raha:**
- ❌ Problem hai
- Browser console screenshot bhejo
- Kya data dikh raha hai batao

---

### Test 2: Simulator Start Karo

**Steps:**
```
1. SIMULATOR mode mein raho
2. Naya terminal kholo
3. Command run karo:
   cd backend/tools
   python external_simulator_test.py
4. 5 seconds wait karo
```

**Expected Result:**
```
Console mein:
[WS DATA] fusion: fusion_state (mode: SIMULATOR)
[DATA TIMEOUT] Last data received at 14:23:45

UI mein:
- Targets dikhengi (moving)
- Map pe markers
- Event log mein detections
```

---

### Test 3: Simulator Stop Karo

**Steps:**
```
1. Simulator terminal mein Ctrl+C press karo
2. 10 seconds wait karo
```

**Expected Result:**
```
Console mein:
[DATA TIMEOUT] No data for 5.3s - CLEARING UI

UI mein:
- Sab targets clear ho jayenge
- Map empty
- Event log: "⚠️ NO DATA SOURCE ACTIVE"
```

---

## 🔍 Debugging Steps

### Step 1: Check Current Mode
```
Browser console mein dekho:
- Kaunsa mode active hai? (DEMO/LIVE/SIMULATOR)
- Mode selector mein kaunsa button highlighted hai?
```

### Step 2: Check Console Logs
```
F12 press karo → Console tab

Yeh logs dhundo:
✅ [MODE SWITCH] - Mode change hua ya nahi
✅ [DATA TIMEOUT] - Timeout monitor chal raha hai ya nahi
✅ [WS DATA] - WebSocket data aa raha hai ya nahi
✅ [INIT] - Demo data initialize hua ya nahi
```

### Step 3: Check Backend
```
Backend terminal mein dekho:
- Koi errors?
- WebSocket connections?
- Mode status?
```

### Step 4: Check Network Tab
```
Browser DevTools → Network tab → WS (WebSocket)

Dekho:
- WebSocket connected hai?
- Messages aa rahe hain?
- Kaunse messages?
```

---

## 🛠️ Common Issues & Solutions

### Issue 1: "SIMULATOR mode mein demo data dikh raha hai"

**Check:**
```javascript
// Console mein type karo:
localStorage.clear()
// Phir page refresh karo (Ctrl+F5)
```

**Reason:** Browser cache mein purana data

---

### Issue 2: "Mode switch karne pe data clear nahi ho raha"

**Check Console:**
```
[MODE SWITCH] log dikha?
[DATA TIMEOUT] Reset timestamp log dikha?
```

**Solution:**
```bash
# Backend restart karo
cd backend
uvicorn app.main:app --reload

# Frontend restart karo  
cd frontend
npm run dev
```

---

### Issue 3: "5 seconds ke baad bhi data clear nahi hua"

**Check:**
```
Console mein [DATA TIMEOUT] logs aa rahe hain?
```

**Possible Reasons:**
1. Timeout monitor start nahi hua
2. Mode DEMO hai (timeout DEMO mein disabled hai)
3. WebSocket se continuously data aa raha hai

---

## 📊 System Architecture (Simple)

```
DEMO Mode:
  UI Demo Generator → State → UI Display
  (Koi backend connection nahi)

LIVE Mode:
  Real Hardware (port 5000) → Backend → WebSocket → UI
  (Agar hardware nahi → Empty UI)

SIMULATOR Mode:
  External Simulator (port 9100) → Backend → WebSocket → UI
  (Agar simulator nahi → Empty UI)
```

---

## 🎯 Aapke Liye Action Items

### Immediate Check:
1. **Browser console kholo** (F12)
2. **SIMULATOR mode select karo**
3. **10 seconds wait karo**
4. **Console logs screenshot lo**
5. **UI screenshot lo**

### Mujhe Batao:
- Kya console mein `[DATA TIMEOUT]` logs dikh rahe hain?
- UI mein kitne targets dikh rahe hain?
- Event log mein kya messages hain?
- Kaunsa mode active hai?

---

## 📞 Quick Commands

### Backend Status Check:
```bash
# Backend running hai?
curl http://localhost:8000/mode/status

# Expected response:
# {"mode": "DEMO"} ya {"mode": "LIVE"} ya {"mode": "SIMULATOR"}
```

### Simulator Status Check:
```bash
# Simulator running hai?
curl http://localhost:8000/system/sim-client

# Expected response:
# {"connected": false} agar OFF hai
# {"connected": true} agar ON hai
```

---

## ✅ Correct Behavior Summary

| Mode | Simulator Status | Expected UI |
|------|-----------------|-------------|
| DEMO | OFF | 2 demo drones (fake data) ✅ |
| DEMO | ON | 2 demo drones (simulator ignore) ✅ |
| LIVE | OFF | EMPTY (no hardware) ✅ |
| LIVE | ON | EMPTY (simulator ignore) ✅ |
| SIMULATOR | OFF | EMPTY (no simulator) ✅ |
| SIMULATOR | ON | Simulator data ✅ |

---

## 🚨 Agar Abhi Bhi Problem Hai

**Mujhe yeh information do:**

1. **Current Mode:** DEMO / LIVE / SIMULATOR?
2. **Simulator Status:** ON / OFF?
3. **UI mein kya dikh raha hai:** Targets count? Moving hai?
4. **Console logs:** Screenshot ya copy-paste
5. **Backend logs:** Koi errors?

**Main fix kar dunga!**

---

**Last Updated:** 2026-04-26  
**Language:** Hindi + English (Technical terms)  
**Status:** Ready for debugging
