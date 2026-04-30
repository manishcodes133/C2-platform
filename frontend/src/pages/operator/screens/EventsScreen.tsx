/**
 * EventsScreen — dedicated full-window intel event log for multi-monitor deployment.
 * Route: /screen/events
 */
import React, { useEffect } from "react";
import { useAntiDroneData } from "../../../features/anti-drone/useAntiDroneData";
import { AdThemeProvider, useAdTheme } from "../../../features/anti-drone/AntiDroneThemeContext";
import IntelEventLog from "../../../features/anti-drone/event-log/IntelEventLog";

function Inner() {
  const { state, lockTarget } = useAntiDroneData();
  const { isDark } = useAdTheme();

  useEffect(() => {
    document.title = "INTEL EVENTS — C4I";
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#020810", overflow: "hidden" }}>
      <IntelEventLog
        demoLogs={state.logs}
        isLive={state.mode === "LIVE"}
        isDark={isDark}
        onFocusTarget={lockTarget}
      />
    </div>
  );
}

export default function EventsScreen() {
  return <AdThemeProvider><Inner /></AdThemeProvider>;
}
