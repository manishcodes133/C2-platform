/**
 * RadarScreen — dedicated full-window radar scope for multi-monitor deployment.
 * Route: /screen/radar
 * Opens in a separate browser window via window.open().
 * Auto-requests browser fullscreen on mount.
 * Syncs data via the same WebSocket as the main dashboard.
 */
import React, { useEffect } from "react";
import { useAntiDroneData } from "../../../features/anti-drone/useAntiDroneData";
import { AdThemeProvider, useAdTheme } from "../../../features/anti-drone/AntiDroneThemeContext";
import RadarScope from "../../../features/anti-drone/radar/RadarScope";

function Inner() {
  const { state, lockTarget } = useAntiDroneData();
  const { isDark } = useAdTheme();

  useEffect(() => {
    document.title = "RADAR SCOPE — C4I";
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#020810", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <RadarScope
        radar={state.radar}
        targets={state.targets}
        lockedTarget={state.lockedTarget}
        onLock={lockTarget}
        isDark={isDark}
      />
    </div>
  );
}

export default function RadarScreen() {
  return <AdThemeProvider><Inner /></AdThemeProvider>;
}
