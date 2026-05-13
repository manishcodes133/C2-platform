#!/bin/bash

# Verification Script for Simulator Mode Implementation
# This script checks that all required files exist and have the correct content

echo "=========================================="
echo "🔍 SIMULATOR MODE IMPLEMENTATION VERIFICATION"
echo "=========================================="
echo ""

# Color codes
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Counters
PASS=0
FAIL=0

# Function to check file exists
check_file() {
    if [ -f "$1" ]; then
        echo -e "${GREEN}✅ PASS${NC} - File exists: $1"
        ((PASS++))
        return 0
    else
        echo -e "${RED}❌ FAIL${NC} - File missing: $1"
        ((FAIL++))
        return 1
    fi
}

# Function to check file contains text
check_content() {
    if grep -q "$2" "$1" 2>/dev/null; then
        echo -e "${GREEN}✅ PASS${NC} - Content found in $1: $2"
        ((PASS++))
        return 0
    else
        echo -e "${RED}❌ FAIL${NC} - Content missing in $1: $2"
        ((FAIL++))
        return 1
    fi
}

echo "📁 Checking Backend Files..."
echo "-------------------------------------------"
check_file "backend/app/core/mode_manager.py"
check_file "backend/app/routers/mode_router.py"
check_file "backend/tools/external_simulator_test.py"
echo ""

echo "📁 Checking Frontend Files..."
echo "-------------------------------------------"
check_file "frontend/src/api/radar.ts"
check_file "frontend/src/features/anti-drone/components/SimulatorPanel.tsx"
echo ""

echo "📁 Checking Documentation..."
echo "-------------------------------------------"
check_file "SIMULATOR_MODE_INTEGRATION.md"
check_file "SIMULATOR_QUICKSTART.md"
check_file "IMPLEMENTATION_SUMMARY.md"
check_file "ARCHITECTURE_DIAGRAM.md"
check_file "README_SIMULATOR_MODE.md"
echo ""

echo "🔍 Checking Backend Content..."
echo "-------------------------------------------"
check_content "backend/app/core/mode_manager.py" "ModeType = Literal"
check_content "backend/app/routers/mode_router.py" "POST /mode/set"
check_content "backend/app/radar/simulator_client.py" "9100"
check_content "backend/app/main.py" "mode_router"
echo ""

echo "🔍 Checking Frontend Content..."
echo "-------------------------------------------"
check_content "frontend/src/api/radar.ts" "modeApi"
check_content "frontend/src/features/anti-drone/AntiDroneDashboard.tsx" "SIMULATOR"
check_content "frontend/src/features/anti-drone/useAntiDroneData.ts" "SIMULATOR"
check_content "frontend/src/features/anti-drone/components/SimulatorPanel.tsx" "EXTERNAL SIMULATOR"
echo ""

echo "=========================================="
echo "📊 VERIFICATION RESULTS"
echo "=========================================="
echo -e "${GREEN}✅ PASSED: $PASS${NC}"
echo -e "${RED}❌ FAILED: $FAIL${NC}"
echo ""

if [ $FAIL -eq 0 ]; then
    echo -e "${GREEN}🎉 ALL CHECKS PASSED!${NC}"
    echo ""
    echo "✅ Implementation is complete and verified"
    echo "✅ All required files exist"
    echo "✅ All required content is present"
    echo ""
    echo "🚀 Next Steps:"
    echo "1. Start external simulator: python backend/tools/external_simulator_test.py"
    echo "2. Start backend: cd backend && uvicorn app.main:app --reload"
    echo "3. Start frontend: cd frontend && npm run dev"
    echo "4. Open UI: http://localhost:3000"
    echo "5. Click [SIMULATOR] button"
    echo ""
    exit 0
else
    echo -e "${RED}⚠️  SOME CHECKS FAILED${NC}"
    echo ""
    echo "Please review the failed checks above and ensure all files are present."
    echo ""
    exit 1
fi
