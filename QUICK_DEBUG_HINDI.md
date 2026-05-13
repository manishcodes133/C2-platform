# ⚡ Quick Debug - Abhi Test Karo

## 🎯 Aapka Issue

**"Simulator ON nahi kiya hai, phir bhi LIVE/SIMULATOR mode mein data dikh raha hai"**

---

## 🔍 Step 1: Browser Console Check (2 minutes)

### Kya Karna Hai:
```
1. Browser open karo: http://localhost:5173
2. F12 press karo (DevTools)
3. Console tab select karo
4. Yeh command paste karo:
```

```javascript
// Copy-paste this in browser console:
console.clear();
console.log("🔍 Current System Status:");
console.log("Mode:", document.querySelector('[data-mode]')?.dataset?.mode || "Unknown");
console.log("Waiting for logs...");
console.log("Watch for: [MODE SWITCH], [DATA TIMEOUT], [WS DATA]");
```

---

## 🔍 Step 2: Mode Switch Test (30 seconds)

### Test SIMULATOR Mode:
```
1. SIMULATOR button click karo
2. Console mein dekho (10 seconds)
```

### Kya Dikhna Chahiye:
```
✅ [MODE SWITCH] DEMO → SIMULATOR
✅ [MODE SWITCH] Backend mode set to SIMULATOR
✅ [DATA TIMEOUT] Starting timeout monitor for SIMULATOR mode
✅ [DATA TIMEOUT] No data for 5.2s - CLEARING UI
```

### Agar Yeh NAHI Dikha:
```
❌ Problem hai - screenshot bhejo
```

---

## 🔍 Step 3: UI Check

### SIMULATOR Mode (Simulator OFF):

**Kya Dikhna Chahiye:**
- ✅ Map: EMPTY (koi marker nahi)
- ✅ Targets: 0
- ✅ Radar: Empty (sirf sweep line)
- ✅ Event Log: "⚠️ NO DATA SOURCE ACTIVE"

**Agar Targets Dikh Rahe Hain:**
- ❌ Kitne targets? _____
- ❌ Move ho rahe hain? Yes / No
- ❌ IDs kya hain? (DRONE_01, DRONE_02, etc.)

---

## 🔍 Step 4: Backend Check (1 minute)

### Terminal mein run karo:

```bash
# Check 1: Backend mode
curl http://localhost:8000/mode/status

# Expected: {"mode": "SIMULATOR"}
```

```bash
# Check 2: Simulator connection
curl http://localhost:8000/system/sim-client

# Expected: {"connected": false, ...}
```

---

## 🚨 Common Problems & Quick Fix

### Problem 1: Console mein [DATA TIMEOUT] logs nahi aa rahe

**Quick Fix:**
```bash
# Frontend restart karo
cd frontend
npm run dev
```

---

### Problem 2: Targets clear nahi ho rahe

**Quick Fix:**
```javascript
// Browser console mein:
localStorage.clear();
location.reload();
```

---

### Problem 3: Mode switch nahi ho raha

**Quick Fix:**
```bash
# Backend restart karo
cd backend
uvicorn app.main:app --reload
```

---

## 📸 Mujhe Yeh Bhejo (Agar Problem Hai)

### 1. Console Screenshot:
```
F12 → Console tab → Screenshot
```

### 2. UI Screenshot:
```
Full page screenshot
```

### 3. Console Logs (Copy-Paste):
```
Console se last 20 lines copy karo
```

### 4. Backend Response:
```bash
curl http://localhost:8000/mode/status
curl http://localhost:8000/system/sim-client
```

---

## ✅ Expected vs Actual

### Fill This:

**Current Mode:** _____________ (DEMO/LIVE/SIMULATOR)

**Simulator Running:** _____________ (Yes/No)

**Targets Visible:** _____________ (Count)

**Console Logs:** 
```
[Paste here]
```

**Problem Description:**
```
[Describe in Hindi/English]
```

---

## 🎯 Quick Decision Tree

```
Targets dikh rahe hain?
├─ Yes
│  ├─ Mode = DEMO? → ✅ Normal (demo data hona chahiye)
│  ├─ Mode = LIVE? → ❌ Problem (hardware nahi hai toh empty hona chahiye)
│  └─ Mode = SIMULATOR? → ❌ Problem (simulator OFF hai toh empty hona chahiye)
└─ No
   ├─ Mode = DEMO? → ❌ Problem (demo data hona chahiye)
   ├─ Mode = LIVE? → ✅ Normal (hardware nahi hai)
   └─ Mode = SIMULATOR? → ✅ Normal (simulator OFF hai)
```

---

## 🔧 Emergency Reset

**Agar kuch bhi kaam nahi kar raha:**

```bash
# 1. Stop everything
# Ctrl+C in all terminals

# 2. Clear everything
cd frontend
rm -rf node_modules/.vite
npm run dev

# 3. Restart backend
cd backend
uvicorn app.main:app --reload

# 4. Browser
# Ctrl+Shift+Delete → Clear cache
# Ctrl+F5 → Hard refresh
```

---

**Abhi test karo aur mujhe batao kya dikh raha hai!** 🚀
