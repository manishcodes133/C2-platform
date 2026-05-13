/**
 * Browser Console Debug Tool
 * Copy-paste this in browser console (F12) to check system status
 */

console.log("🔍 ANTI-DRONE SYSTEM DEBUG TOOL");
console.log("================================");
console.log("");

// Check if React DevTools is available
if (window.__REACT_DEVTOOLS_GLOBAL_HOOK__) {
  console.log("✅ React DevTools detected");
} else {
  console.log("⚠️ React DevTools not found (install for better debugging)");
}

console.log("");
console.log("📊 SYSTEM STATUS:");
console.log("----------------");

// Try to access state from window (if exposed)
if (window.antiDroneState) {
  const state = window.antiDroneState;
  console.log("Current Mode:", state.mode);
  console.log("Targets Count:", state.targets?.length || 0);
  console.log("Live Status:", state.liveStatus);
  console.log("Jammer Active:", state.jammerActive);
  console.log("Locked Target:", state.lockedTarget);
} else {
  console.log("⚠️ State not exposed to window");
  console.log("💡 Add this to useAntiDroneData.ts:");
  console.log("   useEffect(() => { window.antiDroneState = state; }, [state]);");
}

console.log("");
console.log("🌐 WEBSOCKET STATUS:");
console.log("-------------------");

// Check WebSocket connections
const wsConnections = performance.getEntriesByType('resource')
  .filter(r => r.name.includes('ws://') || r.name.includes('wss://'));

if (wsConnections.length > 0) {
  console.log(`✅ Found ${wsConnections.length} WebSocket connection(s)`);
  wsConnections.forEach(ws => {
    console.log(`  - ${ws.name}`);
  });
} else {
  console.log("❌ No WebSocket connections found");
}

console.log("");
console.log("🔧 QUICK TESTS:");
console.log("--------------");
console.log("1. Check backend mode:");
console.log("   fetch('http://localhost:8000/mode/status').then(r=>r.json()).then(console.log)");
console.log("");
console.log("2. Check simulator status:");
console.log("   fetch('http://localhost:8000/system/sim-client').then(r=>r.json()).then(console.log)");
console.log("");
console.log("3. Switch to SIMULATOR mode:");
console.log("   fetch('http://localhost:8000/mode/set', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({mode:'SIMULATOR'})}).then(r=>r.json()).then(console.log)");
console.log("");
console.log("4. Clear localStorage:");
console.log("   localStorage.clear(); location.reload();");
console.log("");

console.log("📝 CONSOLE LOG FILTERS:");
console.log("----------------------");
console.log("Filter by:");
console.log("  [MODE SWITCH] - Mode changes");
console.log("  [DATA TIMEOUT] - Timeout monitoring");
console.log("  [WS DATA] - WebSocket data");
console.log("  [WS FILTER] - Blocked messages");
console.log("  [INIT] - Initialization");
console.log("");

console.log("✅ Debug tool loaded!");
console.log("💡 Run the quick tests above to diagnose issues");
