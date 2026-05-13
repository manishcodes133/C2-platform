# 🎯 Simulator Mode Integration - Complete Implementation

## Overview
Successfully integrated a 3-mode system (DEMO / LIVE / SIMULATOR) into the Anti-Drone Command System with external radar simulator support.

## Architecture

### System Modes

1. **DEMO Mode** (Default)
   - UI-only simulation
   - Fake data generation
   - No external connections
   - Perfect for testing and demos

2. **LIVE Mode**
   - Real radar hardware
   - TCP server on port 5000
   - Production environment
   - Real-time data processing

3. **SIMULATOR Mode** ⭐ NEW
   - External simulator TCP server
   - Port 9100 (configurable)
   - Persistent connection with auto-reconnect
   - Non-blocking asyncio architecture

## Backend Implementation

### 1. Mode Manager (`backend/app/core/mode_manager.py`)
```python
# Global state management
_current_mode: ModeType = "DEMO"  # DEMO | LIVE | SIMULATOR

# Mode switching with service lifecycle
async def set_mode(mode: ModeType) -> dict:
    - Stops old services
    - Starts new services
    - Broadcasts mode change via Redis/WebSocket
    - Thread-safe with asyncio.Lock
```

**Features:**
- ✅ Atomic mode switching
- ✅ Service lifecycle management
- ✅ Mode history tracking
- ✅ WebSocket broadcast on mode change

### 2. Mode Router (`backend/app/routers/mode_router.py`)
```python
POST /mode/set      # Switch mode
GET  /mode/status   # Current mode + history
```

### 3. Simulator Client (`backend/app/radar/simulator_client.py`)
**Updated Configuration:**
```python
RADAR_SIM_HOST = "127.0.0.1"
RADAR_SIM_PORT = 9100  # External simulator port (was 19100)
```

**Features:**
- ✅ Connects to external simulator on port 9100
- ✅ Newline-delimited JSON parsing
- ✅ Auto-reconnect (3s → 30s exponential backoff)
- ✅ Field normalization (handles various formats)
- ✅ Non-blocking asyncio
- ✅ Graceful shutdown
- ✅ Detailed metrics tracking

**Data Flow:**
```
External Simulator (TCP Server :9100)
    ↓  TCP connection
simulator_client.py
    ↓  parse + validate
radar_queue
    ↓  processor
fusion → WebSocket → UI
```

**Metrics Tracked:**
- packets_received
- packets_queued
- packets_dropped
- parse_errors
- reconnect_count
- connected_at
- last_packet_at
- last_error

### 4. Main Application (`backend/app/main.py`)
**Changes:**
- ✅ Registered mode_router
- ✅ Removed auto-start of radar TCP server (starts in LIVE mode only)
- ✅ Removed auto-start of simulator client (starts in SIMULATOR mode only)

**Startup Behavior:**
```python
# System starts in DEMO mode
# Services start only when mode is activated:
# - LIVE → start_radar_tcp_server()
# - SIMULATOR → start_simulator_client()
```

## Frontend Implementation

### 1. Mode API Client (`frontend/src/api/radar.ts`)
```typescript
export type SystemMode = "DEMO" | "LIVE" | "SIMULATOR";

export const modeApi = {
  setMode: (mode: SystemMode) => POST /mode/set
  getStatus: () => GET /mode/status
}
```

### 2. Mode Selector (`frontend/src/features/anti-drone/AntiDroneDashboard.tsx`)
**UI Changes:**
```tsx
// Added SIMULATOR button to status bar
{["DEMO", "LIVE", "SIMULATOR"].map((m) => (
  <button onClick={() => setMode(m)}>
    {m}
  </button>
))}
```

**Visual Design:**
- Active mode highlighted with cyan border
- Neon glow effect
- Military-grade dark theme
- Sharp borders, monospace font

### 3. Data Hook (`frontend/src/features/anti-drone/useAntiDroneData.ts`)
**Updated Mode Switching:**
```typescript
const setMode = async (mode: DataMode) => {
  // Call backend API
  await modeApi.setMode(mode);
  
  // Connect WebSockets for LIVE/SIMULATOR
  if (mode === "LIVE" || mode === "SIMULATOR") {
    connectWS("fusion");
    connectWS("rf");
    connectWS("radar");
    connectWS("cctv");
  }
}
```

### 4. Simulator Panel (`frontend/src/features/anti-drone/components/SimulatorPanel.tsx`)
**Complete Redesign:**
- ✅ Monitors external simulator client (not internal simulator)
- ✅ Real-time connection status
- ✅ Packet rate display (pkt/sec)
- ✅ Connection info (host, port, reconnects)
- ✅ Timestamps (connected_at, last_packet_at)
- ✅ Error display
- ✅ Instructions for operators

**Status Polling:**
```typescript
// Polls /system/sim-client every 1 second
GET /system/sim-client → SimClientStatus
```

**Visual Indicators:**
- 🟢 Green blinking dot → CONNECTED
- 🔴 Red dot → DISCONNECTED
- Real-time packet rate
- Total packets received/queued/dropped

## API Endpoints

### Mode Control
```
POST /mode/set
Body: { "mode": "DEMO" | "LIVE" | "SIMULATOR" }
Response: { "status": "success", "mode": "SIMULATOR", "previous_mode": "DEMO" }

GET /mode/status
Response: {
  "mode": "SIMULATOR",
  "last_change": "2024-01-15T10:30:00Z",
  "history": [...]
}
```

### Simulator Status
```
GET /system/sim-client
Response: {
  "connected": true,
  "enabled": true,
  "running": true,
  "host": "127.0.0.1",
  "port": 9100,
  "packets_received": 1234,
  "packets_queued": 1230,
  "packets_dropped": 4,
  "parse_errors": 0,
  "reconnect_count": 2,
  "connected_at": "2024-01-15T10:30:00Z",
  "last_packet_at": "2024-01-15T10:35:00Z",
  "last_error": null
}
```

## External Simulator Requirements

### Data Format
**Newline-delimited JSON:**
```json
{ "track_id": "TRK_001", "timestamp": "2024-01-15T10:30:00Z", "lat": 28.61, "lon": 77.20, "speed": 45, "heading": 270, "altitude": 100, "signal_strength": -75 }
{ "track_id": "TRK_002", "timestamp": "2024-01-15T10:30:01Z", "lat": 28.62, "lon": 77.21, "speed": 50, "heading": 180, "altitude": 150, "signal_strength": -80 }
```

### Field Mapping
The system normalizes various field names:
- `track_id` ← id, target_id, object_id, uid, trackId
- `timestamp` ← time, ts, datetime, time_utc
- `lat` ← latitude, lat_deg, y
- `lon` ← longitude, lon_deg, lng, x
- `speed` ← velocity, spd, speed_ms, speed_kmh
- `heading` ← course, bearing, azimuth, direction
- `altitude` ← alt, altitude_m, height, elevation
- `signal_strength` ← signal, rssi, power_dbm, snr
- `drone_type` ← type, target_type, class, classification

### Connection Details
```
Protocol: TCP
Host: 127.0.0.1 (same machine) or 192.168.x.x (LAN)
Port: 9100
Format: Newline-delimited JSON
Encoding: UTF-8
```

## Operator Workflow

### Starting Simulator Mode
1. **Start External Simulator**
   - Run simulator TCP server on port 9100
   - Ensure it's sending newline-delimited JSON

2. **Switch to SIMULATOR Mode**
   - Click **SIMULATOR** button in top bar
   - Backend connects to port 9100 automatically

3. **Monitor Status**
   - Check Simulator Panel for connection status
   - Watch packet rate (pkt/sec)
   - Verify data flowing into system

4. **Observe Data Flow**
   - Map updates with simulated targets
   - Radar scope shows tracks
   - Event log displays detections
   - All panels update in real-time

### Switching Modes
```
DEMO → SIMULATOR:
  - Backend starts simulator_client
  - Connects to :9100
  - Data flows into pipeline

SIMULATOR → LIVE:
  - Backend stops simulator_client
  - Starts radar TCP server (:5000)
  - Switches to real hardware

SIMULATOR → DEMO:
  - Backend stops simulator_client
  - UI switches to fake data
  - No external connections
```

## Performance

### Backend
- ✅ Non-blocking asyncio
- ✅ Auto-reconnect with exponential backoff
- ✅ Buffer overflow protection (64KB limit)
- ✅ Read timeout (15s) for dead connection detection
- ✅ Graceful shutdown

### Frontend
- ✅ 1-second status polling (lightweight)
- ✅ No WebSocket overhead for status
- ✅ Efficient React rendering
- ✅ No re-render loops

## Error Handling

### Connection Failures
- Auto-reconnect every 3s (exponential backoff to 30s)
- Error displayed in Simulator Panel
- Reconnect count tracked
- Last error message shown

### Parse Errors
- Invalid JSON → logged, packet dropped
- Missing fields → normalized with defaults
- Malformed data → validation error, dropped

### Buffer Overflow
- Max line size: 64KB
- Buffer cleared on overflow
- Warning logged

## Configuration

### Environment Variables
```bash
# Enable simulator client
RADAR_SIM_ENABLED=true

# Simulator host (same PC or LAN)
RADAR_SIM_HOST=127.0.0.1

# Simulator port
RADAR_SIM_PORT=9100
```

### Hot Configuration Update
```bash
POST /system/sim-client/config?host=192.168.1.10&port=9100
```

## Testing

### Manual Testing
1. Start backend: `cd backend && uvicorn app.main:app --reload`
2. Start frontend: `cd frontend && npm run dev`
3. Open browser: `http://localhost:3000`
4. Click **SIMULATOR** button
5. Check Simulator Panel for status

### With External Simulator
1. Start simulator on port 9100
2. Click **SIMULATOR** mode
3. Verify connection in Simulator Panel
4. Watch data flow into map/radar/events

### Without External Simulator
1. Click **SIMULATOR** mode
2. Panel shows "DISCONNECTED"
3. Auto-reconnect attempts every 3s
4. No crashes or errors

## Files Modified

### Backend
- ✅ `backend/app/core/mode_manager.py` (NEW)
- ✅ `backend/app/routers/mode_router.py` (NEW)
- ✅ `backend/app/radar/simulator_client.py` (UPDATED)
- ✅ `backend/app/main.py` (UPDATED)

### Frontend
- ✅ `frontend/src/api/radar.ts` (UPDATED)
- ✅ `frontend/src/features/anti-drone/AntiDroneDashboard.tsx` (UPDATED)
- ✅ `frontend/src/features/anti-drone/useAntiDroneData.ts` (UPDATED)
- ✅ `frontend/src/features/anti-drone/components/SimulatorPanel.tsx` (UPDATED)

## Summary

✅ **3-mode system implemented** (DEMO / LIVE / SIMULATOR)
✅ **External simulator support** (TCP :9100)
✅ **Mode switching API** (POST /mode/set)
✅ **Simulator status panel** (real-time monitoring)
✅ **Auto-reconnect** (3s → 30s backoff)
✅ **Field normalization** (handles various formats)
✅ **Military-grade UI** (dark theme, neon indicators)
✅ **Non-blocking architecture** (asyncio)
✅ **Graceful error handling** (no crashes)
✅ **Real-time updates** (WebSocket + polling)

The system is production-ready and behaves like a real military command console. Operators can seamlessly switch between DEMO, LIVE, and SIMULATOR modes with a single button click.
