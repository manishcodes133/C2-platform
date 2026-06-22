# MediaMTX Testing Script for Windows PowerShell
# Usage: .\test_mediamtx.ps1

$MEDIAMTX_API = "http://localhost:9997"
$MEDIAMTX_RTSP = "rtsp://localhost:8554"
$MEDIAMTX_HLS = "http://localhost:8888"
$MEDIAMTX_WEBRTC = "http://localhost:8889"

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "MediaMTX Diagnostic Tests" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""

# Test 1: API Health
Write-Host "1. Testing API connectivity..." -ForegroundColor Yellow
try {
    $response = Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/paths/list" -Method Get -ErrorAction Stop
    Write-Host "   ✅ API is accessible" -ForegroundColor Green
    Write-Host "   Response:" -ForegroundColor Gray
    $response | ConvertTo-Json -Depth 3 | Write-Host
} catch {
    Write-Host "   ❌ API error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 2: Check config
Write-Host "2. Checking API configuration..." -ForegroundColor Yellow
try {
    $config = Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/config/global/get" -Method Get -ErrorAction Stop
    Write-Host "   API enabled: $($config.api)" -ForegroundColor Gray
    Write-Host "   RTSP enabled: $($config.rtsp)" -ForegroundColor Gray
    Write-Host "   HLS enabled: $($config.hls)" -ForegroundColor Gray
    Write-Host "   WebRTC enabled: $($config.webrtc)" -ForegroundColor Gray
} catch {
    Write-Host "   ❌ Config error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 3: Add test path
Write-Host "3. Adding test RTSP proxy path..." -ForegroundColor Yellow
$testPath = "test_camera_$(Get-Date -Format 'yyyyMMddHHmmss')"
$body = @{
    source = "rtsp://admin:tcil%40132@43.225.161.237/Streaming/Channels/101"
    sourceOnDemand = $true
    sourceOnDemandStartTimeout = "10s"
    sourceOnDemandCloseAfter = "60s"
} | ConvertTo-Json

try {
    $addResult = Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/config/paths/add/$testPath" -Method Post -Body $body -ContentType "application/json" -ErrorAction Stop
    Write-Host "   ✅ Path '$testPath' created" -ForegroundColor Green
} catch {
    Write-Host "   ❌ Add path error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 4: Verify path
Write-Host "4. Verifying path was added..." -ForegroundColor Yellow
try {
    $pathConfig = Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/config/paths/get/$testPath" -Method Get -ErrorAction Stop
    Write-Host "   Source: $($pathConfig.source)" -ForegroundColor Gray
    Write-Host "   OnDemand: $($pathConfig.sourceOnDemand)" -ForegroundColor Gray
} catch {
    Write-Host "   ❌ Get path error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 5: List all paths
Write-Host "5. Listing all paths..." -ForegroundColor Yellow
try {
    $paths = Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/paths/list" -Method Get -ErrorAction Stop
    if ($paths.items -and $paths.items.Count -gt 0) {
        foreach ($item in $paths.items) {
            Write-Host "   - $($item.name): ready=$($item.ready), source=$($item.source.type)" -ForegroundColor Gray
        }
    } else {
        Write-Host "   (no active paths)" -ForegroundColor Gray
    }
} catch {
    Write-Host "   ❌ List error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

# Test 6: Remove test path
Write-Host "6. Removing test path..." -ForegroundColor Yellow
try {
    Invoke-RestMethod -Uri "$MEDIAMTX_API/v3/config/paths/delete/$testPath" -Method Post -ErrorAction Stop
    Write-Host "   ✅ Path '$testPath' removed" -ForegroundColor Green
} catch {
    Write-Host "   ❌ Delete error: $($_.Exception.Message)" -ForegroundColor Red
}
Write-Host ""

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "Test URLs" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "API Paths List:  $MEDIAMTX_API/v3/paths/list" -ForegroundColor White
Write-Host "HLS Stream:      $MEDIAMTX_HLS/<path_name>/index.m3u8" -ForegroundColor White
Write-Host "WebRTC Player:   $MEDIAMTX_WEBRTC/<path_name>" -ForegroundColor White
Write-Host "RTSP Stream:     $MEDIAMTX_RTSP/<path_name>" -ForegroundColor White
Write-Host ""

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "VLC Test Command" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "vlc $MEDIAMTX_RTSP/$testPath" -ForegroundColor White
Write-Host ""
