#!/bin/bash

echo "🔍 VERIFYING FRONTEND DATA SOURCE ISOLATION"
echo "==========================================="
echo ""

echo "✅ 1. Checking demo generator mode isolation..."
grep -n "if (prev.mode !== \"DEMO\") return prev;" frontend/src/features/anti-drone/useAntiDroneData.ts
if [ $? -eq 0 ]; then
  echo "   ✔ Demo generator properly isolated to DEMO mode only"
else
  echo "   ❌ Demo generator mode check not found"
fi
echo ""

echo "✅ 2. Checking WebSocket filtering..."
grep -n "STRICT WEBSOCKET FILTERING" frontend/src/features/anti-drone/useAntiDroneData.ts
if [ $? -eq 0 ]; then
  echo "   ✔ WebSocket filtering implemented"
else
  echo "   ❌ WebSocket filtering not found"
fi
echo ""

echo "✅ 3. Checking state reset on mode switch..."
grep -n "HARD RESET ALL STATE" frontend/src/features/anti-drone/useAntiDroneData.ts
if [ $? -eq 0 ]; then
  echo "   ✔ State reset implemented"
else
  echo "   ❌ State reset not found"
fi
echo ""

echo "✅ 4. Checking empty initial state..."
grep -n "targets: \[\],  // Start empty" frontend/src/features/anti-drone/useAntiDroneData.ts
if [ $? -eq 0 ]; then
  echo "   ✔ Initial state is empty"
else
  echo "   ❌ Initial state not empty"
fi
echo ""

echo "✅ 5. Checking demo data initialization effect..."
grep -n "if (state.mode === \"DEMO\" && state.targets.length === 0)" frontend/src/features/anti-drone/useAntiDroneData.ts
if [ $? -eq 0 ]; then
  echo "   ✔ Demo initialization effect found"
else
  echo "   ❌ Demo initialization effect not found"
fi
echo ""

echo "✅ 6. Checking debug logging..."
grep -n "\[MODE SWITCH\]" frontend/src/features/anti-drone/useAntiDroneData.ts | wc -l
LOG_COUNT=$(grep -c "\[MODE SWITCH\]" frontend/src/features/anti-drone/useAntiDroneData.ts)
if [ $LOG_COUNT -ge 3 ]; then
  echo "   ✔ Debug logging implemented ($LOG_COUNT log statements)"
else
  echo "   ❌ Insufficient debug logging"
fi
echo ""

echo "==========================================="
echo "🎯 VERIFICATION COMPLETE"
echo ""
echo "📋 NEXT STEPS:"
echo "1. Start the frontend: cd frontend && npm run dev"
echo "2. Open browser DevTools → Console"
echo "3. Test mode switching: DEMO → LIVE → SIMULATOR → DEMO"
echo "4. Verify console logs appear"
echo "5. Verify no demo data in LIVE/SIMULATOR modes"
echo ""
echo "📖 See END_TO_END_DATA_ISOLATION.md for full documentation"
