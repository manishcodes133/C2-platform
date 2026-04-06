import React from "react";
import { DFProvider, useDFContext } from "./context/DFContext";
import DFDevicePanel from "./components/DFDevicePanel";
import MapView from "./components/MapView";
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";

const BG = "#04080f";
const CARD = "#060d1a";
const BORDER = "#0e2a45";
const CYAN = "#00e5ff";
const MUTED = "#8ba3c0";

function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus } = useDFContext();

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const wsColor = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";

  return (
    <div style={{
      background: BG,
      display: "flex", flexDirection: "column",
      height: "100%", minHeight: 0,
      gap: 12, padding: 14,
      fontFamily: "'Inter', system-ui, sans-serif",
      boxSizing: "border-box",
      overflowY: "auto", overflowX: "hidden",
    }}>

      {/* Status bar */}
      <div style={{
        flexShrink: 0, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
        padding: "9px 16px", background: CARD,
        border: `1px solid ${BORDER}`, borderRadius: 10,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: wsColor, boxShadow: `0 0 8px ${wsColor}` }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: CYAN, letterSpacing: "1px" }}>DF INTELLIGENCE</span>
          <span style={{ fontSize: 11, color: MUTED, fontWeight: 500 }}>DIRECTION FINDER COMMAND CENTER</span>
        </div>
        <div style={{ display: "flex", gap: 20, marginLeft: "auto", flexWrap: "wrap" }}>
          {([
            { label: "SYSTEMS",  value: String(systemIds.length),       color: CYAN },
            { label: "SELECTED", value: String(activeIds.length),       color: "#4ade80" },
            { label: "RECORDS",  value: String(filteredRecords.length), color: "#fbbf24" },
          ] as { label: string; value: string; color: string }[]).map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 10, color: MUTED, marginTop: 3, letterSpacing: "0.4px", fontWeight: 500 }}>{label}</div>
            </div>
          ))}
        </div>
        <div style={{ padding: "5px 14px", borderRadius: 20, background: `${wsColor}15`, border: `1px solid ${wsColor}40`, fontSize: 11, color: wsColor, fontWeight: 600 }}>
          WS: {wsStatus.toUpperCase()}
        </div>
      </div>

      {/* Main 3-column grid */}
      <div style={{ flex: 1, minHeight: 480, display: "grid", gridTemplateColumns: "220px 1fr 300px", gap: 12 }}>
        <DFDevicePanel />
        <MapView />
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
          <div style={{ flexShrink: 0, height: 220 }}>
            <SpectrumChart />
          </div>
          <div style={{ flex: 1, minHeight: 300 }}>
            <WaterfallChart />
          </div>
        </div>
      </div>

      {/* Bottom table */}
      <div style={{ flexShrink: 0, maxHeight: 240, display: "flex", flexDirection: "column" }}>
        <FrequencyTable />
      </div>

      <style>{`
        @keyframes dfPulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
        @keyframes dfDash { to { stroke-dashoffset: -20; } }
        .df-line { animation: dfDash 1.2s linear infinite; }
      `}</style>
    </div>
  );
}

export default function DFIntelligencePage() {
  return (
    <DFProvider>
      <Dashboard />
    </DFProvider>
  );
}
