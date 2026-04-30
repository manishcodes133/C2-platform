/**
 * ThreatScreen — dedicated full-window threat assessment for multi-monitor deployment.
 * Route: /screen/threat
 */
import React, { useEffect } from "react";
import { useAntiDroneData } from "../../../features/anti-drone/useAntiDroneData";
import { AdThemeProvider } from "../../../features/anti-drone/AntiDroneThemeContext";
import ThreatPanel from "../../../features/anti-drone/components/ThreatPanel";

function Inner() {
  const { state, lockTarget } = useAntiDroneData();

  useEffect(() => {
    document.title = "THREAT ASSESSMENT — C4I";
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#020810", overflow: "hidden" }}>
      <ThreatPanel
        threat={state.threat}
        targets={state.targets}
        lockedTarget={state.lockedTarget}
        onLock={lockTarget}
      />
    </div>
  );
}

export default function ThreatScreen() {
  return <AdThemeProvider><Inner /></AdThemeProvider>;
}
