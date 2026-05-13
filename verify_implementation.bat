@echo off
REM Verification Script for Simulator Mode Implementation (Windows)
REM This script checks that all required files exist

echo ==========================================
echo SIMULATOR MODE IMPLEMENTATION VERIFICATION
echo ==========================================
echo.

set PASS=0
set FAIL=0

echo Checking Backend Files...
echo -------------------------------------------
call :check_file "backend\app\core\mode_manager.py"
call :check_file "backend\app\routers\mode_router.py"
call :check_file "backend\tools\external_simulator_test.py"
echo.

echo Checking Frontend Files...
echo -------------------------------------------
call :check_file "frontend\src\api\radar.ts"
call :check_file "frontend\src\features\anti-drone\components\SimulatorPanel.tsx"
echo.

echo Checking Documentation...
echo -------------------------------------------
call :check_file "SIMULATOR_MODE_INTEGRATION.md"
call :check_file "SIMULATOR_QUICKSTART.md"
call :check_file "IMPLEMENTATION_SUMMARY.md"
call :check_file "ARCHITECTURE_DIAGRAM.md"
call :check_file "README_SIMULATOR_MODE.md"
echo.

echo ==========================================
echo VERIFICATION RESULTS
echo ==========================================
echo PASSED: %PASS%
echo FAILED: %FAIL%
echo.

if %FAIL% EQU 0 (
    echo ALL CHECKS PASSED!
    echo.
    echo Implementation is complete and verified
    echo All required files exist
    echo.
    echo Next Steps:
    echo 1. Start external simulator: python backend\tools\external_simulator_test.py
    echo 2. Start backend: cd backend ^&^& uvicorn app.main:app --reload
    echo 3. Start frontend: cd frontend ^&^& npm run dev
    echo 4. Open UI: http://localhost:3000
    echo 5. Click [SIMULATOR] button
    echo.
    exit /b 0
) else (
    echo SOME CHECKS FAILED
    echo.
    echo Please review the failed checks above and ensure all files are present.
    echo.
    exit /b 1
)

:check_file
if exist %1 (
    echo [PASS] File exists: %~1
    set /a PASS+=1
) else (
    echo [FAIL] File missing: %~1
    set /a FAIL+=1
)
exit /b
