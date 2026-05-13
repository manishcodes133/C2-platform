/**
 * MapScreen — dedicated full-window tactical map for multi-monitor deployment.
 * Route: /screen/map
 */
import React, { useEffect } from "react";
import { useAntiDroneData } from "../../../features/anti-drone/useAntiDroneData";
import { AdThemeProvider, useAdTheme } from "../../../features/anti-drone/AntiDroneThemeContext";
import TacticalMapView from "../../../features/anti-drone/map/TacticalMapView";

function Inner() {
  const { state, lockTarget } = useAntiDroneData();
  const { isDark } = useAdTheme();

  useEffect(() => {
    document.title = "TACTICAL MAP — C4I";
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#020810", overflow: "hidden" }}>
      <TacticalMapView
        demoTargets={state.targets}
        lockedTarget={state.lockedTarget}
        onLockTarget={lockTarget}
        isLive={state.mode === "LIVE"}
        isDark={isDark}
      />
    </div>
  );
}

export default function MapScreen() {
  return <AdThemeProvider><Inner /></AdThemeProvider>;
}
