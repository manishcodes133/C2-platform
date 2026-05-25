/**
 * EWOperationsSection.tsx
 * Military-Grade EW Operations Hub — all 14 advanced modules
 * in a tabbed, compact tactical layout.
 *
 * Tabs:
 *  1. TARGET LOCK     — TargetLockPanel + AIRecommendationPanel
 *  2. TACTICAL MAP    — TacticalMapPanel + RFHeatmapPanel
 *  3. AUTO RESPONSE   — AutoThreatResponsePanel + MultiJammerCoordPanel
 *  4. ANALYTICS       — EWAnalyticsPanel + SignalRecordingPanel
 *  5. COVERAGE        — JammerCoveragePanel + LiveTelemetryPanel
 *  6. JAM MODES       — AdvancedJammingModesPanel + CommandQueuePanel
 *  7. TIMELINE        — MilitaryTimelinePanel + AntennaControlPanel
 */
import React, { useState } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";

import TargetLockPanel         from "../TargetLockPanel";
import AIRecommendationPanel   from "../AIRecommendationPanel";
import TacticalMapPanel        from "../TacticalMapPanel";
import RFHeatmapPanel          from "../RFHeatmapPanel";
import AutoThreatResponsePanel from "../AutoThreatResponsePanel";
import MultiJammerCoordPanel   from "../MultiJammerCoordPanel";
import EWAnalyticsPanel        from "../EWAnalyticsPanel";
import SignalRecordingPanel    from "../SignalRecordingPanel";
import JammerCoveragePanel     from "../JammerCoveragePanel";
import LiveTelemetryPanel      from "../LiveTelemetryPanel";
import AdvancedJammingModesPanel from "../AdvancedJammingModesPanel";
import CommandQueuePanel       from "../CommandQueuePanel";
import MilitaryTimelinePanel   from "../MilitaryTimelinePanel";
import AntennaControlPanel     from "../AntennaControlPanel";

type EWTab =
  | "target-lock"
  | "tactical-map"
  | "auto-response"
  | "analytics"
  | "coverage"
  | "jam-modes"
  | "timeline";

const TABS: Array<{ id: EWTab; label: string; icon: string; color: string; desc: string }> = [
  { id: "target-lock",   label: "TARGET LOCK",   icon: "◎", color: "#ff3b3b", desc: "Target Engagement + AI Recommendations" },
  { id: "tactical-map",  label: "TACTICAL MAP",  icon: "🗺", color: "#00d5ff", desc: "Battlefield Map + RF Heatmap" },
  { id: "auto-response", label: "AUTO RESPONSE", icon: "⚙", color: "#ff8a00", desc: "Threat Response Engine + Multi-Jammer" },
  { id: "analytics",     label: "ANALYTICS",     icon: "📊", color: "#00d5ff", desc: "EW Analytics + Signal Recording" },
  { id: "coverage",      label: "COVERAGE",      icon: "📡", color: "#00ff88", desc: "RF Coverage + Live Telemetry" },
  { id: "jam-modes",     label: "JAM MODES",     icon: "⚡", color: "#ff8a00", desc: "Advanced Modes + Command Queue" },
  { id: "timeline",      label: "TIMELINE",      icon: "⏱", color: "#a78bfa", desc: "Mission Timeline + Antenna Control" },
];

// ── Panel wrapper ─────────────────────────────────────────────────────────────
function PanelBox({
  children, title, accent, flex = 1,
}: {
  children: React.ReactNode; title: string; accent: string; flex?: number;
}) {
  const { t } = useJammerTheme();
  return (
    <div style={{
      flex, display: "flex", flexDirection: "column",
      background: t.panel, border: `1px solid ${t.border}`,
      borderRadius: 10, overflow: "hidden",
      boxShadow: t.cardShadow,
      minHeight: 0,
    }}>
      <div style={{
        padding: "5px 10px", borderBottom: `1px solid ${t.border}`,
        background: `${accent}06`, flexShrink: 0,
      }}>
        <span style={{ fontSize: 8, color: accent, fontWeight: 800, letterSpacing: "1.5px" }}>{title}</span>
      </div>
      <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {children}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function EWOperationsSection({
  telemetry, connected,
}: {
  telemetry: JammerTelemetry | null;
  connected?: boolean;
}) {
  const { t } = useJammerTheme();
  const [activeTab, setActiveTab] = useState<EWTab>("target-lock");
  const tab = TABS.find(tb => tb.id === activeTab)!;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 0 }}>

      {/* Tab bar */}
      <div style={{
        display: "flex", gap: 0, borderBottom: `1px solid ${t.border}`,
        background: t.panel, flexShrink: 0, overflowX: "auto",
      }}>
        {TABS.map(tb => (
          <button
            key={tb.id}
            onClick={() => setActiveTab(tb.id)}
            style={{
              padding: "8px 14px", border: "none", cursor: "pointer",
              background: activeTab === tb.id ? `${tb.color}12` : "transparent",
              borderBottom: `2px solid ${activeTab === tb.id ? tb.color : "transparent"}`,
              display: "flex", alignItems: "center", gap: 5,
              transition: "all 0.2s", flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 11 }}>{tb.icon}</span>
            <span style={{
              fontSize: 8, fontWeight: 800, letterSpacing: "1px",
              color: activeTab === tb.id ? tb.color : t.muted,
            }}>{tb.label}</span>
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <div style={{
          padding: "8px 12px", display: "flex", alignItems: "center",
          fontSize: 7, color: t.muted,
        }}>{tab.desc}</div>
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflow: "hidden", padding: "6px", display: "flex", flexDirection: "column", gap: 6 }}>

        {/* ── TARGET LOCK ─────────────────────────────────────────────────── */}
        {activeTab === "target-lock" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="◎ TARGET LOCK JAMMING PANEL" accent="#ff3b3b">
              <TargetLockPanel telemetry={telemetry} />
            </PanelBox>
            <PanelBox title="🤖 AI JAM RECOMMENDATION ENGINE" accent="#00ff88">
              <AIRecommendationPanel telemetry={telemetry} />
            </PanelBox>
          </div>
        )}

        {/* ── TACTICAL MAP ────────────────────────────────────────────────── */}
        {activeTab === "tactical-map" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1.3fr 0.7fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="🗺 BATTLEFIELD TACTICAL MAP" accent="#00d5ff">
              <TacticalMapPanel telemetry={telemetry} />
            </PanelBox>
            <PanelBox title="🔥 RF HEATMAP ANALYZER" accent="#ff3b3b">
              <RFHeatmapPanel telemetry={telemetry} />
            </PanelBox>
          </div>
        )}

        {/* ── AUTO RESPONSE ───────────────────────────────────────────────── */}
        {activeTab === "auto-response" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="⚙ AUTO THREAT RESPONSE ENGINE" accent="#ff8a00">
              <AutoThreatResponsePanel telemetry={telemetry} />
            </PanelBox>
            <PanelBox title="⬡ MULTI-JAMMER COORDINATION" accent="#00d5ff">
              <MultiJammerCoordPanel telemetry={telemetry} />
            </PanelBox>
          </div>
        )}

        {/* ── ANALYTICS ───────────────────────────────────────────────────── */}
        {activeTab === "analytics" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="📊 EW ANALYTICS PANEL" accent="#00d5ff">
              <EWAnalyticsPanel telemetry={telemetry} />
            </PanelBox>
            <PanelBox title="⏺ SIGNAL RECORDING & PLAYBACK" accent="#ff3b3b">
              <SignalRecordingPanel telemetry={telemetry} />
            </PanelBox>
          </div>
        )}

        {/* ── COVERAGE ────────────────────────────────────────────────────── */}
        {activeTab === "coverage" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="📡 JAMMER COVERAGE VISUALIZATION" accent="#00ff88">
              <JammerCoveragePanel telemetry={telemetry} />
            </PanelBox>
            <PanelBox title="📡 LIVE TELEMETRY MONITOR" accent="#00ff88">
              <LiveTelemetryPanel telemetry={telemetry} connected={connected} />
            </PanelBox>
          </div>
        )}

        {/* ── JAM MODES ───────────────────────────────────────────────────── */}
        {activeTab === "jam-modes" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="⚡ ADVANCED JAMMING MODES" accent="#ff8a00">
              <AdvancedJammingModesPanel />
            </PanelBox>
            <PanelBox title="≡ COMMAND QUEUE SYSTEM" accent="#00d5ff">
              <CommandQueuePanel />
            </PanelBox>
          </div>
        )}

        {/* ── TIMELINE ────────────────────────────────────────────────────── */}
        {activeTab === "timeline" && (
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 6, minHeight: 0 }}>
            <PanelBox title="⏱ MILITARY EVENT TIMELINE" accent="#a78bfa">
              <MilitaryTimelinePanel />
            </PanelBox>
            <PanelBox title="↑ ANTENNA CONTROL SYSTEM" accent="#a78bfa">
              <AntennaControlPanel />
            </PanelBox>
          </div>
        )}
      </div>
    </div>
  );
}
