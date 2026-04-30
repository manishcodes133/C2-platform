import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTrackingData } from "./useTrackingData";
import FullscreenPanel    from "../anti-drone/components/FullscreenPanel";
import DraggableGrid, { type GridItem } from "../anti-drone/components/DraggableGrid";
import TrackingMap        from "./components/TrackingMap";
import AssetPanel         from "./components/AssetPanel";
import VehiclePanel       from "./components/VehiclePanel";
import PersonnelPanel     from "./components/PersonnelPanel";
import TrackingAlerts     from "./components/TrackingAlerts";
import TrackingAnalytics  from "./components/TrackingAnalytics";

const BG     = "#04080f";
const CARD   = "#060d1a";
const BORDER = "#0e2a45";
const CYAN   = "#00e5ff";
const MUTED  = "#8ba3c0";

const STORAGE_KEY = "tk_grid_layout_v1";

const DEFAULT_LAYOUT: GridItem[] = [
  { id: "map",       title: "Tactical Map",        x: 0, y: 0,  w: 8, h: 7, minW: 5, minH: 5 },
  { id: "analytics", title: "Analytics",           x: 8, y: 0,  w: 4, h: 7, minW: 3, minH: 5 },
  { id: "assets",    title: "Asset Tracking",      x: 0, y: 7,  w: 4, h: 6, minW: 3, minH: 4 },
  { id: "vehicles",  title: "Vehicle Tracking",    x: 4, y: 7,  w: 4, h: 6, minW: 3, minH: 4 },
  { id: "personnel", title: "Personnel Tracking",  x: 8, y: 7,  w: 4, h: 6, minW: 3, minH: 4 },
  { id: "alerts",    title: "Real-Time Alerts",    x: 0, y: 13, w: 12, h: 4, minW: 6, minH: 3 },
];

export default function TrackingDashboard() {
  const { state, triggerSOS, clearSOS } = useTrackingData();
  const { assets, vehicles, people, fences, alerts } = state;

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(1200);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContainerW(el.clientWidth));
    ro.observe(el);
    setContainerW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const criticalAlerts = alerts.filter((a) => a.severity === "CRITICAL").length;
  const sosCount       = people.filter((p) => p.sosActive).length;

  const renderPanel = useCallback((id: string) => {
    switch (id) {
      case "map":       return <FullscreenPanel id={id}><TrackingMap assets={assets} vehicles={vehicles} people={people} fences={fences} /></FullscreenPanel>;
      case "analytics": return <FullscreenPanel id={id}><TrackingAnalytics assets={assets} vehicles={vehicles} people={people} alerts={alerts} /></FullscreenPanel>;
      case "assets":    return <FullscreenPanel id={id}><AssetPanel assets={assets} /></FullscreenPanel>;
      case "vehicles":  return <FullscreenPanel id={id}><VehiclePanel vehicles={vehicles} /></FullscreenPanel>;
      case "personnel": return <FullscreenPanel id={id}><PersonnelPanel people={people} onSOS={triggerSOS} onClearSOS={clearSOS} /></FullscreenPanel>;
      case "alerts":    return <FullscreenPanel id={id}><TrackingAlerts alerts={alerts} /></FullscreenPanel>;
      default: return null;
    }
  }, [assets, vehicles, people, fences, alerts, triggerSOS, clearSOS]);

  return (
    <div style={{
      background: BG, display: "flex", flexDirection: "column",
      minHeight: "100%", gap: 12, padding: 14,
      fontFamily: "'Inter', system-ui, sans-serif",
      boxSizing: "border-box", overflowY: "auto",
    }}>

      {/* ── Status bar ─────────────────────────────────────────────────── */}
      <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "9px 16px", background: CARD, border: `1px solid ${BORDER}`, borderRadius: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 8px #4ade80" }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: CYAN, letterSpacing: "1px" }}>TRACKING INTELLIGENCE</span>
          <span style={{ fontSize: 11, color: MUTED, fontWeight: 500 }}>REAL-TIME ASSET · VEHICLE · PERSONNEL</span>
        </div>

        <div style={{ display: "flex", gap: 20, marginLeft: "auto", flexWrap: "wrap" }}>
          {([
            { label: "ASSETS",    value: String(assets.length),   color: "#facc15" },
            { label: "VEHICLES",  value: String(vehicles.length), color: "#4ade80" },
            { label: "PERSONNEL", value: String(people.length),   color: "#60a5fa" },
            { label: "ALERTS",    value: String(criticalAlerts),  color: criticalAlerts > 0 ? "#ef4444" : "#4ade80" },
          ] as { label: string; value: string; color: string }[]).map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 15, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 9, color: MUTED, marginTop: 2, letterSpacing: "0.4px" }}>{label}</div>
            </div>
          ))}
        </div>

        {sosCount > 0 && (
          <div style={{ padding: "5px 14px", borderRadius: 20, background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.5)", fontSize: 11, color: "#ef4444", fontWeight: 700, animation: "adBlink 0.6s ease-in-out infinite" }}>
            SOS ACTIVE x{sosCount}
          </div>
        )}

        <div style={{ padding: "5px 14px", borderRadius: 20, background: "rgba(0,229,255,0.08)", border: `1px solid ${CYAN}40`, fontSize: 11, color: CYAN, fontWeight: 600 }}>
          LIVE
        </div>
      </div>

      {/* ── Draggable grid ─────────────────────────────────────────────── */}
      <div ref={containerRef} style={{ flex: 1, position: "relative", minHeight: 1100 }}>
        <DraggableGrid items={DEFAULT_LAYOUT} containerWidth={containerW}>
          {renderPanel}
        </DraggableGrid>
      </div>

      <style>{`
        @keyframes adBlink { 0%,100%{opacity:1} 50%{opacity:0.2} }
      `}</style>
    </div>
  );
}
