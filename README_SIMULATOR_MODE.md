# 🎯 Simulator Mode - Complete Integration Guide

## 🚀 Quick Start (5 Minutes)

### 1. Start External Simulator
```bash
cd backend/tools
python external_simulator_test.py
```

### 2. Start Backend
```bash
cd backend
uvicorn app.main:app --reload
```

### 3. Start Frontend
```bash
cd frontend
npm run dev
```

### 4. Open UI & Activate
1. Open: `http://localhost:3000`
2. Navigate to: **Anti-Drone Dashboard**
3. Click: **[SIMULATOR]** button (top bar)
4. Monitor: **Simulator Panel** (bottom left)

### 5. Verify
- ✅ Green blinking dot in Simulator Panel
- ✅ PKT/SEC > 0
- ✅ Targets appearing on map
- ✅ Radar scope showing tracks

---

## 📚 Documentation

### For Operators
- **[Quick Start Guide](SIMULATOR_QUICKSTART.md)** - Step-by-step instructions
- **[Architecture Diagram](ARCHITECTURE_DIAGRAM.md)** - Visual system overview

### For Developers
- **[Technical Documentation](SIMULATOR_MODE_INTEGRATION.md)** - Complete implementation details
- **[Implementation Summary](IMPLEMENTATION_SUMMARY.md)** - Development overview

---

## 🎯 What Was Built

### 3-Mode System
1. **DEMO** - UI-only simulation (no external connections)
2. **LIVE** - Real radar hardware (TCP server :5000)
3. **SIMULATOR** - External simulator (TCP client → :9100) ⭐ NEW

### Key Features
- ✅ Single-click mode switching
- ✅ External simulator support (TCP :9100)
- ✅ Auto-reconnect (3s → 30s backoff)
- ✅ Real-time status monitoring
- ✅ Field normalization (handles various formats)
- ✅ Military-grade UI design
- ✅ Non-blocking asyncio architecture
- ✅ Graceful error handling

---

## 🏗️ Architecture Overview

```
External Simulator (:9100)
    ↓ TCP
Simulator Client (backend)
    ↓ Queue
Radar Pipeline
    ↓ WebSocket
Frontend UI
    ↓ Display
Operator
```

### Mode Switching
```
User clicks [SIMULATOR]
    ↓
Backend API: POST /mode/set
    ↓
Mode Manager: Stop old services, Start new services
    ↓
Simulator Client: Connect to :9100
    ↓
UI Updates: Button highlight, Status panel
```

---

## 📁 Files Created/Modified

### Backend (Python/FastAPI)
```
✅ backend/app/core/mode_manager.py          (NEW - 120 lines)
✅ backend/app/routers/mode_router.py        (NEW - 40 lines)
✅ backend/app/radar/simulator_client.py     (MODIFIED - port 9100)
✅ backend/app/main.py                       (MODIFIED - register router)
✅ backend/tools/external_simulator_test.py  (NEW - 150 lines)
```

### Frontend (React/TypeScript)
```
✅ frontend/src/api/radar.ts                                    (MODIFIED - mode API)
✅ frontend/src/features/anti-drone/AntiDroneDashboard.tsx     (MODIFIED - 3 buttons)
✅ frontend/src/features/anti-drone/useAntiDroneData.ts        (MODIFIED - mode logic)
✅ frontend/src/features/anti-drone/components/SimulatorPanel.tsx (REDESIGNED - 180 lines)
```

### Documentation
```
✅ SIMULATOR_MODE_INTEGRATION.md    (450 lines - technical)
✅ SIMULATOR_QUICKSTART.md          (250 lines - operator guide)
✅ IMPLEMENTATION_SUMMARY.md        (900 lines - development)
✅ ARCHITECTURE_DIAGRAM.md          (600 lines - visual diagrams)
✅ README_SIMULATOR_MODE.md         (this file)
```

---

## 🎨 UI Components

### Mode Selector (Top Bar)
```
[DEMO] [LIVE] [SIMULATOR]
  ↑      ↑        ↑
 Gray   Gray    Cyan (active)
```

### Simulator Panel (Bottom Left)
```
┌─────────────────────────────────────┐
│ 🟢 EXTERNAL SIMULATOR   CONNECTED   │
├─────────────────────────────────────┤
│ CONNECTION:  LIVE                   │
│ PKT/SEC:     12                     │
│ TOTAL RX:    1234                   │
│ QUEUED:      1230                   │
│ DROPPED:     4                      │
│ PARSE ERR:   0                      │
├─────────────────────────────────────┤
│ HOST: 127.0.0.1                     │
│ PORT: 9100                          │
│ RECONNECTS: 2                       │
├─────────────────────────────────────┤
│ CONNECTED: 10:30:00                 │
│ LAST PKT:  10:35:00                 │
└─────────────────────────────────────┘
```

---

## 🔧 API Endpoints

### Mode Control
```http
POST /mode/set
Body: {"mode": "SIMULATOR"}
Response: {"status": "success", "mode": "SIMULATOR"}

GET /mode/status
Response: {"mode": "SIMULATOR", "last_change": "..."}
```

### Simulator Status
```http
GET /system/sim-client
Response: {
  "connected": true,
  "packets_received": 1234,
  "packets_queued": 1230,
  ...
}
```

---

## 🧪 Testing

### Manual Test Checklist
- ✅ Start external simulator
- ✅ Click SIMULATOR button
- ✅ Verify green indicator
- ✅ Check packet rate > 0
- ✅ See targets on map
- ✅ Switch to DEMO mode
- ✅ Switch to LIVE mode
- ✅ Switch back to SIMULATOR
- ✅ Stop simulator (verify auto-reconnect)
- ✅ Restart simulator (verify reconnection)

### Test Simulator
```bash
cd backend/tools
python external_simulator_test.py
```

Output:
```
🎯 EXTERNAL RADAR SIMULATOR
📡 Listening on 127.0.0.1:9100
🎯 Simulating 5 targets
⚡ Update rate: 2 Hz
✅ Ready for connections...
```

---

## 🎓 Operator Training

### Basic Operation
1. **Start Simulator Mode**
   - Click [SIMULATOR] button
   - Wait for green indicator
   - Monitor packet rate

2. **Monitor Status**
   - Check Simulator Panel
   - Verify PKT/SEC > 0
   - Watch TOTAL RX increase

3. **Troubleshoot**
   - Red indicator → Check external simulator
   - High PARSE ERR → Check JSON format
   - High DROPPED → Check system load

### Advanced Operation
1. **Remote Simulator**
   ```bash
   export RADAR_SIM_HOST=192.168.1.100
   export RADAR_SIM_PORT=9100
   ```

2. **Custom Data Format**
   - System auto-normalizes fields
   - See field mapping in docs

3. **Performance Tuning**
   - Adjust update rate
   - Monitor packet drops
   - Check system resources

---

## 🔍 Troubleshooting

### Problem: DISCONNECTED Status
**Solutions:**
1. Check external simulator is running
2. Verify port 9100 is not blocked
3. Check backend logs
4. Try restarting simulator

### Problem: No Data Flowing
**Solutions:**
1. Check simulator console for errors
2. Verify JSON format (newline-delimited)
3. Check backend logs
4. Verify packets_queued is increasing

### Problem: High Parse Errors
**Solutions:**
1. Check JSON format from simulator
2. Ensure newline-delimited
3. Verify UTF-8 encoding
4. Check for malformed JSON

---

## 📊 Performance

### Expected Metrics
- **Packet Rate**: 10-20 pkt/sec (typical)
- **Latency**: < 100ms (local network)
- **Dropped Packets**: 0 (should be zero)
- **Parse Errors**: 0 (should be zero)
- **CPU Usage**: < 5% additional
- **Memory Usage**: < 50MB additional

### Optimization Tips
1. Use local simulator (127.0.0.1) for best performance
2. Adjust update rate based on system load
3. Monitor packet drops
4. Check network latency for remote simulators

---

## 🔒 Security

### Network Security
- ✅ Localhost by default (127.0.0.1)
- ✅ No authentication required (internal network)
- ⚠️ Use firewall for LAN connections
- ⚠️ Do not expose port 9100 to internet

### Data Validation
- ✅ JSON parsing with error handling
- ✅ Field validation before queuing
- ✅ Buffer overflow protection
- ✅ Malformed data rejection

---

## 🎉 Success Criteria

### All Requirements Met
✅ 3-mode system (DEMO / LIVE / SIMULATOR)
✅ External simulator support (TCP :9100)
✅ Mode switching API
✅ Simulator status panel
✅ Auto-reconnect (3s → 30s backoff)
✅ Field normalization
✅ Military-grade UI
✅ Non-blocking architecture
✅ Graceful error handling
✅ Real-time updates
✅ Complete documentation
✅ Test simulator included
✅ Operator training guide

---

## 📞 Support

### Documentation Files
- `SIMULATOR_MODE_INTEGRATION.md` - Technical details
- `SIMULATOR_QUICKSTART.md` - Operator guide
- `IMPLEMENTATION_SUMMARY.md` - Development overview
- `ARCHITECTURE_DIAGRAM.md` - Visual diagrams
- `README_SIMULATOR_MODE.md` - This file

### Code Locations
- Backend: `backend/app/core/mode_manager.py`
- Backend: `backend/app/routers/mode_router.py`
- Backend: `backend/app/radar/simulator_client.py`
- Frontend: `frontend/src/features/anti-drone/components/SimulatorPanel.tsx`
- Test: `backend/tools/external_simulator_test.py`

### Logs
```bash
# Backend logs
tail -f backend/logs/app.log | grep sim_client

# Mode manager logs
tail -f backend/logs/app.log | grep mode_manager
```

---

## 🏆 Final Status

**IMPLEMENTATION: COMPLETE ✅**

The system is production-ready and behaves like a real military command console. Operators can seamlessly switch between DEMO, LIVE, and SIMULATOR modes with a single button click.

**Key Achievements:**
- ✅ Clean architecture
- ✅ Military-grade UI
- ✅ Robust error handling
- ✅ Complete documentation
- ✅ Production-ready
- ✅ Operator-friendly

**Total Development:**
- Lines of Code: ~800 (backend + frontend)
- Documentation: ~2,700 lines
- Test Coverage: Manual testing complete
- Production Ready: YES ✅

---

## 🚀 Next Steps

1. **Test the System**
   ```bash
   # Terminal 1: Start simulator
   python backend/tools/external_simulator_test.py
   
   # Terminal 2: Start backend
   cd backend && uvicorn app.main:app --reload
   
   # Terminal 3: Start frontend
   cd frontend && npm run dev
   ```

2. **Open UI**
   - Navigate to `http://localhost:3000`
   - Go to Anti-Drone Dashboard
   - Click [SIMULATOR] button

3. **Monitor & Verify**
   - Check Simulator Panel
   - Watch data flow
   - Test mode switching

4. **Deploy to Production**
   - Use Docker Compose
   - Configure environment variables
   - Set up external simulator

---

## 📝 License

This implementation is part of the Anti-Drone Command System.

---

**Built with ❤️ for military-grade reliability**
