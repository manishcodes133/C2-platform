#!/bin/bash
# MediaMTX Testing Script
# Usage: bash test_mediamtx.sh

MEDIAMTX_API="http://localhost:9997"
MEDIAMTX_RTSP="rtsp://localhost:8554"
MEDIAMTX_HLS="http://localhost:8888"
MEDIAMTX_WEBRTC="http://localhost:8889"

echo "=============================================="
echo "MediaMTX Diagnostic Tests"
echo "=============================================="
echo ""

# Test 1: API Health
echo "1. Testing API connectivity..."
API_RESPONSE=$(curl -s -w "\n%{http_code}" "$MEDIAMTX_API/v3/paths/list" 2>/dev/null)
HTTP_CODE=$(echo "$API_RESPONSE" | tail -n1)
BODY=$(echo "$API_RESPONSE" | sed '$d')

if [ "$HTTP_CODE" = "200" ]; then
    echo "   ✅ API is accessible (HTTP $HTTP_CODE)"
    echo "   Response: $BODY"
else
    echo "   ❌ API returned HTTP $HTTP_CODE"
    echo "   Response: $BODY"
fi
echo ""

# Test 2: List all paths
echo "2. Listing registered paths..."
curl -s "$MEDIAMTX_API/v3/paths/list" | python -m json.tool 2>/dev/null || echo "   (no paths or parse error)"
echo ""

# Test 3: API config endpoint
echo "3. Checking API config..."
curl -s "$MEDIAMTX_API/v3/config/global/get" | python -m json.tool 2>/dev/null | head -20
echo "   ..."
echo ""

# Test 4: Add a test path dynamically
echo "4. Adding test path via API..."
TEST_PATH="test_camera_$(date +%s)"
curl -s -X POST "$MEDIAMTX_API/v3/config/paths/add/$TEST_PATH" \
  -H "Content-Type: application/json" \
  -d '{
    "source": "publisher",
    "sourceOnDemand": false
  }' | python -m json.tool 2>/dev/null
echo "   Path '$TEST_PATH' created"
echo ""

# Test 5: Verify path was added
echo "5. Verifying path was added..."
curl -s "$MEDIAMTX_API/v3/config/paths/get/$TEST_PATH" | python -m json.tool 2>/dev/null
echo ""

# Test 6: Remove test path
echo "6. Removing test path..."
curl -s -X POST "$MEDIAMTX_API/v3/config/paths/delete/$TEST_PATH"
echo "   Path '$TEST_PATH' removed"
echo ""

# Test 7: Check ports
echo "7. Port availability check..."
echo "   RTSP (8554): $(nc -zv localhost 8554 2>&1 | grep -o 'succeeded\|failed' || echo 'nc not available')"
echo "   HLS (8888):  $(nc -zv localhost 8888 2>&1 | grep -o 'succeeded\|failed' || echo 'nc not available')"  
echo "   WebRTC (8889): $(nc -zv localhost 8889 2>&1 | grep -o 'succeeded\|failed' || echo 'nc not available')"
echo "   API (9997): $(nc -zv localhost 9997 2>&1 | grep -o 'succeeded\|failed' || echo 'nc not available')"
echo ""

echo "=============================================="
echo "Test URLs for browser/VLC:"
echo "=============================================="
echo "API Paths List:  $MEDIAMTX_API/v3/paths/list"
echo "HLS Stream:      $MEDIAMTX_HLS/<path_name>/index.m3u8"
echo "WebRTC Player:   $MEDIAMTX_WEBRTC/<path_name>"
echo "RTSP Stream:     $MEDIAMTX_RTSP/<path_name>"
echo ""
