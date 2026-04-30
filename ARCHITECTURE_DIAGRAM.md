# 🏗️ System Architecture - 3-Mode Anti-Drone Command System

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         OPERATOR INTERFACE (UI)                         │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │  Status Bar: [DEMO] [LIVE] [SIMULATOR] ← Mode Selector          │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │
│  │ Tactical    │  │ Radar       │  │ Event       │  │ Threat      │  │
│  │ Map         │  │ Scope       │  │ Log         │  │ Panel       │  │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘  │
│                                                                         │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  │
│  │ RF          │  │ Jammer      │  │ CCTV        │  │ Simulator   │  │
│  │ Detection   │  │ Control     │  │ Panel       │  │ Panel       │  │
│  └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘  │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ WebSocket + REST API
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         BACKEND (FastAPI)                               │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │                      MODE MANAGER                                │  │
│  │  Current Mode: DEMO | LIVE | SIMULATOR                          │  │
│  │  - Service lifecycle control                                    │  │
│  │  - Mode history tracking                                        │  │
│  │  - WebSocket broadcast                                          │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                 │
│  │ DEMO Mode    │  │ LIVE Mode    │  │ SIMULATOR    │                 │
│  │              │  │              │  │ Mode         │                 │
│  │ • No TCP     │  │ • TCP Server │  │ • TCP Client │                 │
│  │ • UI only    │  │   :5000      │  │   → :9100    │                 │
│  │              │  │ • Real HW    │  │ • External   │                 │
│  └──────────────┘  └──────────────┘  └──────────────┘                 │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐  │
│  │                    RADAR PIPELINE                                │  │
│  │                                                                  │  │
│  │  radar_queue → processor → enrichment → events → fusion         │  │
│  │                                                                  │  │
│  └──────────────────────────────────────────────────────────────────┘  │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ TCP Connection
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    EXTERNAL RADAR SIMULATOR                             │
│                                                                         │
│  TCP Server :9100                                                       │
│  - Simulates 5 targets                                                  │
│  - Newline-delimited JSON                                               │
│  - 2 Hz update rate                                                     │
│  - Auto-generated tracks                                                │
│                                                                         │
│  Example Output:                                                        │
│  {"track_id":"TRK_001","lat":28.61,"lon":77.20,"speed":45,...}         │
│  {"track_id":"TRK_002","lat":28.62,"lon":77.21,"speed":50,...}         │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Mode Switching Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         MODE SWITCHING                                  │
└─────────────────────────────────────────────────────────────────────────┘

User clicks [SIMULATOR] button
         │
         ▼
Frontend: modeApi.setMode("SIMULATOR")
         │
         ▼
Backend: POST /mode/set {"mode": "SIMULATOR"}
         │
         ▼
mode_manager.set_mode("SIMULATOR")
         │
         ├─────────────────────────────────────┐
         │                                     │
         ▼                                     ▼
    Stop old services                    Start new services
         │                                     │
         ├─ Stop radar_tcp_server              ├─ Start simulator_client
         │  (if LIVE mode)                     │  (connect to :9100)
         │                                     │
         ├─ Stop simulator_client              ├─ Auto-reconnect on fail
         │  (if SIMULATOR mode)                │  (3s → 30s backoff)
         │                                     │
         ▼                                     ▼
    Services stopped                     Services started
         │                                     │
         └─────────────────┬───────────────────┘
                           │
                           ▼
              Broadcast mode change via Redis
                           │
                           ▼
              Frontend receives mode change
                           │
                           ▼
              UI updates (button highlight, status)
```

## Data Flow - SIMULATOR Mode

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    DATA FLOW (SIMULATOR MODE)                           │
└─────────────────────────────────────────────────────────────────────────┘

External Simulator (TCP Server :9100)
         │
         │ Sends: {"track_id":"TRK_001","lat":28.61,...}\n
         │
         ▼
simulator_client.py (TCP Client)
         │
         ├─ Read stream (4KB chunks)
         ├─ Split by newlines
         ├─ Parse JSON
         ├─ Normalize fields (lat/latitude, lon/longitude, etc.)
         ├─ Validate schema
         │
         ▼
radar_queue (asyncio.Queue)
         │
         ├─ Enqueue packet
         ├─ Track metrics (queued/dropped)
         │
         ▼
radar_stream_processor
         │
         ├─ Dequeue packet
         ├─ Normalize data
         ├─ Enrich with metadata
         │
         ▼
enrichment.py
         │
         ├─ Calculate distance from base
         ├─ Calculate bearing
         ├─ Classify speed/altitude
         ├─ Check restricted zones
         │
         ▼
event_engine.py
         │
         ├─ Generate events (NEW, TRACKED, LOST)
         ├─ Calculate threat level
         ├─ Detect anomalies
         │
         ▼
fusion_service.py
         │
         ├─ Merge multi-source tracks
         ├─ Update fusion state
         ├─ Calculate threat summary
         │
         ▼
WebSocket Broadcast
         │
         ├─ /ws/fusion → fusion state
         ├─ /ws/radar → radar tracks
         ├─ /ws/rf → RF signals
         ├─ /ws/cctv → CCTV detections
         │
         ▼
Frontend (React)
         │
         ├─ Update Tactical Map
         ├─ Update Radar Scope
         ├─ Update Event Log
         ├─ Update Threat Panel
         ├─ Update Target List
         │
         ▼
Operator sees real-time updates
```

## Component Interaction

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    COMPONENT INTERACTION                                │
└─────────────────────────────────────────────────────────────────────────┘

┌──────────────────┐
│  Mode Manager    │
│  (Global State)  │
└────────┬─────────┘
         │
         ├─────────────────────────────────────────────────────┐
         │                                                     │
         ▼                                                     ▼
┌──────────────────┐                                 ┌──────────────────┐
│  Radar TCP       │                                 │  Simulator       │
│  Server          │                                 │  Client          │
│  (LIVE mode)     │                                 │  (SIMULATOR)     │
│                  │                                 │                  │
│  • Port 5000     │                                 │  • Port 9100     │
│  • Real HW       │                                 │  • External Sim  │
│  • Accepts conn  │                                 │  • Connects out  │
└────────┬─────────┘                                 └────────┬─────────┘
         │                                                     │
         └─────────────────────┬───────────────────────────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Radar Queue     │
                      │  (asyncio.Queue) │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Processor       │
                      │  (async task)    │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Enrichment      │
                      │  (metadata)      │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Event Engine    │
                      │  (alerts)        │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Fusion Service  │
                      │  (multi-source)  │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  WebSocket       │
                      │  Broadcast       │
                      └────────┬─────────┘
                               │
                               ▼
                      ┌──────────────────┐
                      │  Frontend UI     │
                      │  (React)         │
                      └──────────────────┘
```

## Simulator Panel Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      SIMULATOR PANEL                                    │
└─────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│  Header                                                              │
│  ┌──┐ EXTERNAL SIMULATOR          CONNECTED          TCP :9100      │
│  │🟢│ (blinking green dot)                                           │
│  └──┘                                                                │
└──────────────────────────────────────────────────────────────────────┘
         │
         │ Polls every 1 second
         ▼
┌──────────────────────────────────────────────────────────────────────┐
│  GET /system/sim-client                                              │
│  {                                                                   │
│    "connected": true,                                                │
│    "packets_received": 1234,                                         │
│    "packets_queued": 1230,                                           │
│    "packets_dropped": 4,                                             │
│    "parse_errors": 0,                                                │
│    ...                                                               │
│  }                                                                   │
└──────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Status Grid                                                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │ CONNECTION   │  │ PKT/SEC      │  │ TOTAL RX     │              │
│  │ LIVE         │  │ 12           │  │ 1234         │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐              │
│  │ QUEUED       │  │ DROPPED      │  │ PARSE ERR    │              │
│  │ 1230         │  │ 4            │  │ 0            │              │
│  └──────────────┘  └──────────────┘  └──────────────┘              │
└──────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Connection Info                                                     │
│  HOST: 127.0.0.1                                                     │
│  PORT: 9100                                                          │
│  ENABLED: YES                                                        │
│  RECONNECTS: 2                                                       │
└──────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Timestamps                                                          │
│  CONNECTED: 10:30:00                                                 │
│  LAST PKT: 10:35:00                                                  │
└──────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Instructions                                                        │
│  1. Start external simulator on port 9100                           │
│  2. Click SIMULATOR mode button                                     │
│  3. Monitor connection status here                                  │
│  4. Data flows into radar pipeline                                  │
└──────────────────────────────────────────────────────────────────────┘
```

## Error Handling Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      ERROR HANDLING                                     │
└─────────────────────────────────────────────────────────────────────────┘

Connection Failure
         │
         ├─ Log error
         ├─ Update status (last_error)
         ├─ Set connected = false
         │
         ▼
Auto-Reconnect
         │
         ├─ Wait 3 seconds
         ├─ Attempt reconnect
         ├─ Exponential backoff (3s → 6s → 12s → 30s max)
         │
         ▼
Connection Success
         │
         ├─ Reset backoff to 3s
         ├─ Set connected = true
         ├─ Clear last_error
         │
         ▼
Resume Data Flow

Parse Error
         │
         ├─ Log error (debug level)
         ├─ Increment parse_errors counter
         ├─ Drop packet
         ├─ Continue processing
         │
         ▼
Next Packet

Buffer Overflow
         │
         ├─ Log warning
         ├─ Clear buffer
         ├─ Continue processing
         │
         ▼
Next Packet

Read Timeout (15s)
         │
         ├─ Log warning
         ├─ Close connection
         ├─ Trigger auto-reconnect
         │
         ▼
Reconnect Flow
```

## Deployment Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      DEPLOYMENT                                         │
└─────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│  Development Environment                                             │
│                                                                      │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐        │
│  │ Frontend       │  │ Backend        │  │ External       │        │
│  │ :3000          │  │ :8000          │  │ Simulator      │        │
│  │ npm run dev    │  │ uvicorn        │  │ :9100          │        │
│  └────────────────┘  └────────────────┘  └────────────────┘        │
│         │                    │                    │                 │
│         └────────────────────┼────────────────────┘                 │
│                              │                                      │
│                              ▼                                      │
│                      ┌────────────────┐                             │
│                      │ PostgreSQL     │                             │
│                      │ :5432          │                             │
│                      └────────────────┘                             │
└──────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│  Production Environment (Docker)                                     │
│                                                                      │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐        │
│  │ Frontend       │  │ Backend        │  │ External       │        │
│  │ Container      │  │ Container      │  │ Simulator      │        │
│  │ :80            │  │ :8000          │  │ :9100          │        │
│  └────────────────┘  └────────────────┘  └────────────────┘        │
│         │                    │                    │                 │
│         └────────────────────┼────────────────────┘                 │
│                              │                                      │
│                              ▼                                      │
│                      ┌────────────────┐                             │
│                      │ PostgreSQL     │                             │
│                      │ Container      │                             │
│                      │ :5432          │                             │
│                      └────────────────┘                             │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Summary

This architecture provides:
- ✅ Clean separation of concerns
- ✅ Scalable data pipeline
- ✅ Flexible mode switching
- ✅ Robust error handling
- ✅ Real-time updates
- ✅ Military-grade reliability

The system is designed to be operator-friendly, production-ready, and maintainable.
