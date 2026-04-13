import React, { useState } from "react";
import { DFProvider, useDFContext } from "./context/DFContext";
import DFDevicePanel, { DF_REMOTES } from "./components/DFDevicePanel";
import MapView from "./components/MapView";
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";

const BG     = "#04080f";
const CARD   = "#060d1a";
const BORDER = "#0e2a45";
const CYAN   = "#00e5ff";
const MUTED  = "#8ba3c0";

function iframeGridStyle(count: number): React.CSSProperties {
  if (count === 1) return { display: "grid", gridTemplateColumns: "1fr",     gridTemplateRows: "1fr",     gap: 4, height: "100%" };
  if (count === 2) return { display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr",     gap: 4, height: "100%" };
  return              { display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr", gap: 4, height: "100%" };
}

function RemotePanel({ activeDFs, onClose }: { activeDFs: string[]; onClose: (id: string) => void }) {
  const systems = DF_REMOTES.filter((s) => activeDFs.includes(s.id));

  return (
    <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div style={{
        padding: "8px 14px", borderBottom: `1px solid ${BORDER}`,
        background: "rgba(0,229,255,0.04)",
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap",
      }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 6px #4ade80" }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: "#e0f7ff", letterSpacing: "0.8px", fontFamily: "'Inter', system-ui, sans-serif" }}>
          DF REMOTE VIEW
        </span>
        <div style={{ display: "flex", gap: 5, marginLeft: "auto", flexWrap: "wrap" }}>
          {systems.map((sys) => (
            <button
              key={sys.id}
              onClick={() => onClose(sys.id)}
              style={{
                padding: "2px 9px", borderRadius: 4,
                border: "1px solid rgba(0,229,255,0.3)", background: "rgba(0,229,255,0.1)",
                color: "#00e5ff", fontSize: 10, fontWeight: 700, cursor: "pointer",
                fontFamily: "'Inter', system-ui, sans-serif",
              }}
            >
              {sys.label} {sys.location} x
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, padding: 4, minHeight: 0, ...iframeGridStyle(systems.length) }}>
        {systems.map((sys) => (
          <div key={sys.id} style={{ position: "relative", borderRadius: 6, overflow: "hidden", border: `1px solid ${BORDER}` }}>
            <div style={{
              position: "absolute", top: 6, left: 8, zIndex: 10,
              background: "rgba(6,13,26,0.85)", border: `1px solid ${BORDER}`,
              borderRadius: 4, padding: "2px 8px",
              fontSize: 10, fontWeight: 700, color: "#00e5ff",
              fontFamily: "'Inter', system-ui, sans-serif", pointerEvents: "none",
            }}>
              {sys.label} - {sys.location}
            </div>
            <iframe
              src={`http://localhost:8080/guacamole/#/client/${sys.clientId}`}
              style={{ width: "100%", height: "100%", border: "none", display: "block" }}
              title={`${sys.label} ${sys.location}`}
              allow="fullscreen"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus } = useDFContext();
  const [activeDFs, setActiveDFs] = useState<string[]>([]);

  const toggleDF = (id: string) =>
    setActiveDFs((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const closeDF = (id: string) =>
    setActiveDFs((prev) => prev.filter((x) => x !== id));

  const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
  const wsColor   = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";
  const showRemote = activeDFs.length > 0;

  return (
    <div style={{
      background: BG, display: "flex", flexDirection: "column",
      height: "100%", minHeight: 0, gap: 12, padding: 14,
      fontFamily: "'Inter', system-ui, sans-serif",
      boxSizing: "border-box", overflowY: "auto", overflowX: "hidden",
    }}>

      <div style={{
        flexShrink: 0, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
        padding: "9px 16px", background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10,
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

      <div style={{ flex: 1, minHeight: 480, display: "grid", gridTemplateColumns: "220px 1fr 300px", gap: 12 }}>
        <DFDevicePanel activeDFs={activeDFs} onToggleDF={toggleDF} />

        {showRemote ? (
          <RemotePanel activeDFs={activeDFs} onClose={closeDF} />
        ) : (
          <MapView />
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
          <div style={{ flexShrink: 0, height: 220 }}><SpectrumChart /></div>
          <div style={{ flex: 1, minHeight: 300 }}><WaterfallChart /></div>
        </div>
      </div>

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