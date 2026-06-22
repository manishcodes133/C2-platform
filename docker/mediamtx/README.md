# MediaMTX Setup for C2/VMS Platform

## Overview

MediaMTX is used to proxy RTSP streams from i2V/VMS cameras and make them available via WebRTC for browser playback.

**Architecture:**
```
i2V VMS (RTSP) → MediaMTX → WebRTC/HLS → React Frontend
```

## Quick Start

### 1. Start MediaMTX

```bash
# From repository root
docker compose -f docker/docker-compose.mediamtx.yml up -d
```

### 2. Verify It's Running

```bash
# Check container status
docker ps | grep mediamtx

# Check API (should return empty paths list)
curl http://localhost:9997/v3/paths/list
```

Expected response:
```json
{"itemCount":0,"pageCount":0,"items":null}
```

### 3. Test with a Camera

```powershell
# PowerShell
.\docker\mediamtx\test_mediamtx.ps1
```

Or manually:

```bash
# Add a test path
curl -X POST "http://localhost:9997/v3/config/paths/add/test_camera" \
  -H "Content-Type: application/json" \
  -d '{
    "source": "rtsp://admin:tcil%40132@43.225.161.237/Streaming/Channels/101",
    "sourceOnDemand": true
  }'

# List paths
curl http://localhost:9997/v3/paths/list

# Test in browser (WebRTC player)
# Open: http://localhost:8889/test_camera

# Test in VLC
vlc rtsp://localhost:8554/test_camera
```

## Ports

| Port | Protocol | Purpose |
|------|----------|---------|
| 8554 | RTSP | RTSP server (for VLC testing) |
| 8888 | HTTP | HLS streaming (fallback) |
| 8889 | HTTP | WebRTC (WHEP/WHIP) - primary browser playback |
| 8189 | UDP | WebRTC media |
| 9997 | HTTP | API server |

## API Reference

### List Paths
```
GET http://localhost:9997/v3/paths/list
```

### Add Path
```
POST http://localhost:9997/v3/config/paths/add/{name}
Content-Type: application/json

{
  "source": "rtsp://user:pass@ip/stream",
  "sourceOnDemand": true,
  "sourceOnDemandStartTimeout": "10s",
  "sourceOnDemandCloseAfter": "60s"
}
```

### Remove Path
```
POST http://localhost:9997/v3/config/paths/delete/{name}
```

### Get Path Details
```
GET http://localhost:9997/v3/config/paths/get/{name}
```

## Stream URLs

For a path named `camera_101`:

| Type | URL |
|------|-----|
| WebRTC Player | `http://localhost:8889/camera_101` |
| WHEP Endpoint | `http://localhost:8889/camera_101/whep` |
| HLS Playlist | `http://localhost:8888/camera_101/index.m3u8` |
| RTSP Stream | `rtsp://localhost:8554/camera_101` |

## Integration with FastAPI Backend

The backend has endpoints to manage MediaMTX:

```
GET  /api/vms/mediamtx/health     - Health check
GET  /api/vms/mediamtx/paths      - List all paths
POST /api/vms/mediamtx/paths      - Add path (query params: name, source, on_demand)
DELETE /api/vms/mediamtx/paths/{name} - Remove path
GET  /api/vms/mediamtx/paths/{name}   - Get path details
POST /api/vms/mediamtx/paths/{name}/test - Test path
```

## React WebRTC Integration

The frontend uses the WHEP protocol for WebRTC playback:

```typescript
import { useWebRTC } from '../hooks/useWebRTC';

function VideoPlayer({ cameraId }) {
  const { videoRef, status, error } = useWebRTC(
    `http://localhost:8889/camera_${cameraId}/whep`
  );
  
  return <video ref={videoRef} autoPlay muted />;
}
```

## Troubleshooting

### API Returns Authentication Error

If you see:
```json
{"status":"error","error":"authentication error"}
```

The `mediamtx.yml` config file isn't mounted or has auth enabled. Ensure:
1. Config file exists at `docker/mediamtx/mediamtx.yml`
2. Volume is mounted correctly in docker-compose
3. Config has API auth disabled

### VLC Can't Connect

1. Check the path exists: `curl http://localhost:9997/v3/paths/list`
2. Check the source RTSP URL is accessible
3. Try connecting directly to the source with VLC first

### WebRTC Doesn't Work in Browser

1. Check browser console for errors
2. Verify CORS is allowed in MediaMTX config
3. Try HLS as fallback: `http://localhost:8888/{path}/index.m3u8`

### Stream Not Ready

On-demand sources start only when a reader connects. The first connection may take a few seconds.

## Configuration File

The `mediamtx.yml` file controls all settings. Key sections:

```yaml
# Disable API authentication
api: yes
apiAddress: :9997

# RTSP server
rtsp: yes
rtspAddress: :8554

# WebRTC server
webrtc: yes
webrtcAddress: :8889
webrtcAllowOrigin: "*"

# HLS server
hls: yes
hlsAddress: :8888
hlsAllowOrigin: "*"

# Path defaults
pathDefaults:
  sourceOnDemand: yes
```

## Scaling for Hundreds of Cameras

For production with many cameras:

1. **Use on-demand sources** - Streams start only when viewers connect
2. **Set appropriate timeouts** - Close idle streams after 60s
3. **Monitor resources** - CPU/memory for transcoding
4. **Consider clustering** - Multiple MediaMTX instances behind load balancer
5. **Use the API** - Dynamically register/unregister cameras from FastAPI

The backend's sync endpoint (`POST /api/vms/sync`) automatically registers all cameras with MediaMTX.
