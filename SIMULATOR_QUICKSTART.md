# 🚀 Simulator Mode - Quick Start Guide

## For Operators

### Step 1: Start the External Simulator
```bash
cd backend/tools
python external_simulator_test.py
```

You should see:
```
🎯 EXTERNAL RADAR SIMULATOR
📡 Listening on 127.0.0.1:9100
🎯 Simulating 5 targets
⚡ Update rate: 2 Hz
✅ Ready for connections...
```

### Step 2: Start the Backend
```bash
cd backend
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Step 3: Start the Frontend
```bash
cd frontend
npm run dev
```

### Step 4: Open the UI
Open browser: `http://localhost:3000`

Navigate to: **Anti-Drone Dashboard**

### Step 5: Activate SIMULATOR Mode
1. Look at the top status bar
2. Click the **SIMULATOR** button (between DEMO and LIVE)
3. Button will highlight in cyan

### Step 6: Monitor Connection
1. Scroll to the **Simulator Panel** (bottom left)
2. Check connection status:
   - 🟢 Green blinking dot = CONNECTED
   - 🔴 Red dot = DISCONNECTED
3. Watch packet rate (PKT/SEC)
4. Verify "TOTAL RX" is increasing

### Step 7: Observe Data Flow
- **Tactical Map**: Targets appear and move
- **Radar Scope**: Tracks displayed on radar
- **Event Log**: Detection events logged
- **Target List**: Active tracks listed
- **Threat Panel**: Threat assessment updates

## Troubleshooting

### "DISCONNECTED" Status
**Problem**: Simulator Panel shows DISCONNECTED

**Solutions**:
1. Check external simulator is running on port 9100
2. Verify no firewall blocking port 9100
3. Check backend logs for connection errors
4. Try restarting external simulator

### No Data Flowing
**Problem**: Connected but no targets appearing

**Solutions**:
1. Check external simulator console for errors
2. Verify JSON format is correct (newline-delimited)
3. Check backend logs: `tail -f backend/logs/app.log`
4. Verify packets_queued is increasing in Simulator Panel

### Parse Errors
**Problem**: High "PARSE ERR" count in Simulator Panel

**Solutions**:
1. Check JSON format from external simulator
2. Ensure newline-delimited (one JSON per line)
3. Verify UTF-8 encoding
4. Check for malformed JSON

## Mode Switching

### DEMO → SIMULATOR
```
1. Click SIMULATOR button
2. Backend connects to :9100
3. Data flows into system
4. All panels update
```

### SIMULATOR → LIVE
```
1. Click LIVE button
2. Backend disconnects from :9100
3. Backend starts TCP server :5000
4. Connects to real hardware
```

### SIMULATOR → DEMO
```
1. Click DEMO button
2. Backend disconnects from :9100
3. UI switches to fake data
4. No external connections
```

## Expected Behavior

### When Working Correctly
- ✅ Simulator Panel shows CONNECTED
- ✅ PKT/SEC shows 10-20 (depends on simulator rate)
- ✅ TOTAL RX increases steadily
- ✅ Map shows moving targets
- ✅ Radar scope displays tracks
- ✅ Event log shows detections
- ✅ No errors in Simulator Panel

### Performance Metrics
- **Packet Rate**: 10-20 pkt/sec (typical)
- **Latency**: < 100ms (local network)
- **Dropped Packets**: 0 (should be zero)
- **Parse Errors**: 0 (should be zero)

## Advanced Configuration

### Change Simulator Port
```bash
# Backend environment variable
export RADAR_SIM_PORT=9100

# Or via API (hot reload)
curl -X POST "http://localhost:8000/system/sim-client/config?host=127.0.0.1&port=9100"
```

### Connect to Remote Simulator
```bash
# Backend environment variable
export RADAR_SIM_HOST=192.168.1.100
export RADAR_SIM_PORT=9100

# Or via API
curl -X POST "http://localhost:8000/system/sim-client/config?host=192.168.1.100&port=9100"
```

### Custom Simulator Data Format
The system normalizes various field names automatically:
- `id` → `track_id`
- `time` → `timestamp`
- `latitude` → `lat`
- `longitude` → `lon`
- `velocity` → `speed`
- `course` → `heading`

See `backend/app/radar/simulator_client.py` for full list.

## API Endpoints

### Check Mode Status
```bash
curl http://localhost:8000/mode/status
```

### Switch Mode
```bash
curl -X POST http://localhost:8000/mode/set \
  -H "Content-Type: application/json" \
  -d '{"mode": "SIMULATOR"}'
```

### Check Simulator Status
```bash
curl http://localhost:8000/system/sim-client
```

## Logs

### Backend Logs
```bash
# Watch all logs
tail -f backend/logs/app.log

# Filter simulator logs
tail -f backend/logs/app.log | grep sim_client

# Filter mode manager logs
tail -f backend/logs/app.log | grep mode_manager
```

### Frontend Console
Open browser DevTools (F12) → Console tab
- Mode switching events
- WebSocket connection status
- API call results

## Support

### Common Issues
1. **Port already in use**: Change RADAR_SIM_PORT
2. **Connection refused**: Start external simulator first
3. **No data**: Check JSON format and newlines
4. **High latency**: Check network connection

### Debug Mode
```bash
# Backend with debug logging
export LOG_LEVEL=DEBUG
uvicorn app.main:app --reload

# Frontend with verbose logging
npm run dev -- --debug
```

## Summary

✅ Start external simulator on port 9100
✅ Click SIMULATOR button in UI
✅ Monitor Simulator Panel for connection
✅ Watch data flow into all panels
✅ Switch modes seamlessly

The system is designed to be operator-friendly with clear visual indicators and automatic error recovery.
