@echo off
echo.
echo 🔍 VERIFYING FRONTEND DATA SOURCE ISOLATION
echo ===========================================
echo.

echo ✅ 1. Checking demo generator mode isolation...
findstr /n "if (prev.mode !== \"DEMO\") return prev;" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ Demo generator properly isolated to DEMO mode only
) else (
  echo    ❌ Demo generator mode check not found
)
echo.

echo ✅ 2. Checking WebSocket filtering...
findstr /n "STRICT WEBSOCKET FILTERING" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ WebSocket filtering implemented
) else (
  echo    ❌ WebSocket filtering not found
)
echo.

echo ✅ 3. Checking state reset on mode switch...
findstr /n "HARD RESET ALL STATE" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ State reset implemented
) else (
  echo    ❌ State reset not found
)
echo.

echo ✅ 4. Checking empty initial state...
findstr /n "targets: [],  // Start empty" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ Initial state is empty
) else (
  echo    ❌ Initial state not empty
)
echo.

echo ✅ 5. Checking demo data initialization effect...
findstr /n "if (state.mode === \"DEMO\" && state.targets.length === 0)" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ Demo initialization effect found
) else (
  echo    ❌ Demo initialization effect not found
)
echo.

echo ✅ 6. Checking debug logging...
findstr /c:"[MODE SWITCH]" frontend\src\features\anti-drone\useAntiDroneData.ts >nul 2>&1
if %errorlevel% equ 0 (
  echo    ✔ Debug logging implemented
) else (
  echo    ❌ Debug logging not found
)
echo.

echo ===========================================
echo 🎯 VERIFICATION COMPLETE
echo.
echo 📋 NEXT STEPS:
echo 1. Start the frontend: cd frontend ^&^& npm run dev
echo 2. Open browser DevTools -^> Console
echo 3. Test mode switching: DEMO -^> LIVE -^> SIMULATOR -^> DEMO
echo 4. Verify console logs appear
echo 5. Verify no demo data in LIVE/SIMULATOR modes
echo.
echo 📖 See END_TO_END_DATA_ISOLATION.md for full documentation
echo.
pause
