// /**
//  * JammerDashboard.tsx
//  * Military-grade EW Control System — 7-module navigation architecture.
//  *
//  * Modules:
//  *  1. Dashboard        — Central tactical overview
//  *  2. Jammer Control   — EW jamming operations
//  *  3. Spectrum Analyzer — Live FFT + waterfall
//  *  4. Threat Detection — Radar + tracking
//  *  5. Signal Intel     — SIGINT + classification
//  *  6. System Settings  — Platform configuration
//  *  7. Logs & Reports   — Event log + export
//  */
// import React, { useEffect, useState, useCallback, Component, ReactNode } from "react";
// import { JammerThemeProvider, useJammerTheme } from "../../context/JammerThemeContext";
// import { useJammerWebSocket } from "../../hooks/jammer/useJammerWebSocket";
// import { jammerApi, FrequencyBand, JammerMode, SystemHealthModule } from "../../services/jammer/jammerApi";
// import JammerHeader from "./JammerHeader";
// import JammerSideNav from "./JammerSideNav";
// import JammerFooter from "./JammerFooter";

// // ── Dashboard sub-panels (existing) ──────────────────────────────────────────
// import FrequencyBandsPanel from "./FrequencyBandsPanel";
// import JammingModesPanel from "./JammingModesPanel";
// import WaveformPanel from "./WaveformPanel";
// import SpectrumPanel from "./SpectrumPanel";
// import ThreatRadarPanel from "./ThreatRadarPanel";
// import SignalMetricsPanel from "./SignalMetricsPanel";
// import SystemHealthPanel from "./SystemHealthPanel";
// import PowerControlPanel from "./PowerControlPanel";
// import QuickActionsPanel from "./QuickActionsPanel";
// import JammerStatusCard from "./JammerStatusCard";

// // ── Section modules ───────────────────────────────────────────────────────────
// import JammerControlSection   from "./sections/JammerControlSection";
// import SpectrumAnalyzerSection from "./sections/SpectrumAnalyzerSection";
// import ThreatDetectionSection  from "./sections/ThreatDetectionSection";
// import SignalIntelSection       from "./sections/SignalIntelSection";
// import SystemSettingsSection    from "./sections/SystemSettingsSection";
// import LogsReportsSection       from "./sections/LogsReportsSection";
// import EWOperationsSection      from "./sections/EWOperationsSection";

// import "../../styles/jammer-theme.css";

// export type NavSection =
//   | "dashboard"
//   | "jammer-control"
//   | "spectrum"
//   | "threat-detection"
//   | "signal-intel"
//   | "ew-operations"
//   | "settings"
//   | "logs";

// // ── Error boundary ────────────────────────────────────────────────────────────
// interface EBProps { children: ReactNode }
// interface EBState { error: string | null }

// class JammerErrorBoundary extends Component<EBProps, EBState> {
//   constructor(props: EBProps) {
//     super(props);
//     this.state = { error: null };
//   }

//   static getDerivedStateFromError(err: Error): EBState {
//     return { error: err.message };
//   }

//   render() {
//     if (this.state.error) {
//       return (
//         <div style={{
//           width: "100vw", height: "100vh", background: "#06111f",
//           display: "flex", flexDirection: "column",
//           alignItems: "center", justifyContent: "center",
//           color: "#c8e6f5", fontFamily: "monospace", gap: 16,
//         }}>
//           <div style={{ fontSize: 14, color: "#ff3b3b", fontWeight: 700, letterSpacing: "2px" }}>
//             ⚠ JAMMER SYSTEM FAULT
//           </div>
//           <div style={{ fontSize: 11, color: "#3a6080", maxWidth: 480, textAlign: "center" }}>
//             {this.state.error}
//           </div>
//           <button
//             onClick={() => this.setState({ error: null })}
//             style={{
//               padding: "8px 20px", background: "rgba(0,213,255,0.1)",
//               border: "1px solid #00d5ff", borderRadius: 6, color: "#00d5ff",
//               cursor: "pointer", fontSize: 11, fontWeight: 700,
//             }}
//           >RESTART MODULE</button>
//         </div>
//       );
//     }
//     return this.props.children;
//   }
// }

// // ── Dashboard section (existing panels) ──────────────────────────────────────
// function DashboardSection({
//   telemetry, bands, modes, health, onBandUpdate, onModeToggle, onAction,
// }: {
//   telemetry: ReturnType<typeof useJammerWebSocket>["telemetry"];
//   bands: FrequencyBand[];
//   modes: JammerMode[];
//   health: SystemHealthModule[];
//   onBandUpdate: (id: number, pwr: number, enabled: boolean) => void;
//   onModeToggle: (id: number, active: boolean) => void;
//   onAction: (action: string) => void;
// }) {
//   return (
//     <div style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%" }}>
//       {/* Row 1: Status | Quick Actions | Power | Health */}
//       <div style={{ display: "grid", gridTemplateColumns: "0.7fr 0.9fr 1.1fr 0.9fr", gap: 6, flexShrink: 0 }}>
//         <JammerStatusCard telemetry={telemetry} />
//         <QuickActionsPanel onAction={onAction} />
//         <PowerControlPanel telemetry={telemetry} bands={bands} />
//         <SystemHealthPanel health={health} />
//       </div>

//       {/* Row 2: Left (Waveform + Spectrum + Bands) | Right (Radar + Metrics + Modes) */}
//       <div style={{ display: "grid", gridTemplateColumns: "1.85fr 1fr", gap: 6, flex: 1, minHeight: 0 }}>
//         <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 0 }}>
//           <WaveformPanel telemetry={telemetry} />
//           <SpectrumPanel telemetry={telemetry} />
//           <FrequencyBandsPanel bands={bands} onUpdate={onBandUpdate} />
//         </div>
//         <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: 0 }}>
//           <ThreatRadarPanel telemetry={telemetry} />
//           <SignalMetricsPanel telemetry={telemetry} />
//           <JammingModesPanel modes={modes} onToggle={onModeToggle} />
//         </div>
//       </div>
//     </div>
//   );
// }

// // ── Inner dashboard ───────────────────────────────────────────────────────────
// function DashboardInner() {
//   const { t } = useJammerTheme();
//   const { telemetry, connected } = useJammerWebSocket();
//   const [activeSection, setActiveSection] = useState<NavSection>("dashboard");
//   const [bands,         setBands]         = useState<FrequencyBand[]>([]);
//   const [modes,         setModes]         = useState<JammerMode[]>([]);
//   const [health,        setHealth]        = useState<SystemHealthModule[]>([]);
//   const [actionMsg,     setActionMsg]     = useState<string | null>(null);
//   const [bandsLoading,  setBandsLoading]  = useState(true);

//   useEffect(() => {
//     jammerApi.getBands()
//       .then((d: FrequencyBand[]) => { setBands(d); setBandsLoading(false); })
//       .catch(() => setBandsLoading(false));
//     jammerApi.getModes()
//       .then((d: JammerMode[]) => setModes(Array.isArray(d) ? d : []))
//       .catch(() => {});
//     jammerApi.getHealth()
//       .then((d: SystemHealthModule[]) => setHealth(Array.isArray(d) ? d : []))
//       .catch(() => {});
//   }, []);

//   const showMsg = useCallback((msg: string) => {
//     setActionMsg(msg);
//     setTimeout(() => setActionMsg(null), 2500);
//   }, []);

//   const handleToggleMode = useCallback(async (id: number, active: boolean) => {
//     try {
//       await jammerApi.toggleMode(id, active);
//       setModes((prev: JammerMode[]) => prev.map((m: JammerMode) => m.id === id ? { ...m, is_active: active } : m));
//     } catch { showMsg("Mode update failed"); }
//   }, [showMsg]);

//   const handleBandUpdate = useCallback(async (id: number, pwr: number, enabled: boolean) => {
//     try {
//       await jammerApi.updateBand(id, pwr, enabled);
//       setBands((prev: FrequencyBand[]) => prev.map((b: FrequencyBand) => b.id === id ? { ...b, power_percentage: pwr, is_enabled: enabled } : b));
//     } catch { showMsg("Band update failed"); }
//   }, [showMsg]);

//   const handleAction = useCallback(async (action: string) => {
//     try {
//       if (action === "full-power")  await jammerApi.fullPower();
//       else if (action === "silent") await jammerApi.silentMode();
//       else if (action === "emergency") await jammerApi.emergencyStop();
//       else if (action === "default")   await jammerApi.defaultConfig();
//       showMsg(`Action: ${action.toUpperCase()} executed`);
//     } catch { showMsg("Action failed"); }
//   }, [showMsg]);

//   return (
//     <div
//       className="jammer-root"
//       style={{
//         width: "100%", height: "100%", flex: 1,
//         background: t.bg,
//         display: "flex", flexDirection: "column",
//         overflow: "hidden",
//         fontFamily: "'Inter', system-ui, sans-serif",
//         color: t.text,
//         transition: "background 0.3s, color 0.3s",
//       }}
//     >
//       <JammerHeader
//         telemetry={telemetry}
//         connected={connected}
//         activeSection={activeSection}
//         onSelectSection={setActiveSection}
//       />

//       <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
//         {/* Main content area */}
//         <main style={{
//           flex: 1, display: "flex", flexDirection: "column",
//           overflow: "hidden", background: t.bg,
//           transition: "background 0.3s",
//         }}>
//           {/* Action toast */}
//           {actionMsg && (
//             <div style={{
//               position: "fixed", top: 52, right: 16, zIndex: 999,
//               background: `${t.accent}20`, border: `1px solid ${t.accent}`,
//               borderRadius: 5, padding: "5px 12px",
//               color: t.accent, fontSize: 10, fontWeight: 700,
//               boxShadow: t.glowCyan,
//             }}>
//               {actionMsg}
//             </div>
//           )}

//           {/* Section content — full-height, no outer scroll for canvas sections */}
//           <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
//             {/* Scrollable sections */}
//             {(activeSection === "dashboard" || activeSection === "jammer-control" ||
//               activeSection === "spectrum" || activeSection === "threat-detection" ||
//               activeSection === "signal-intel" || activeSection === "settings" ||
//               activeSection === "logs") && (
//               <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px" }}>
//                 {activeSection === "dashboard" && (
//                   <DashboardSection
//                     telemetry={telemetry}
//                     bands={bands}
//                     modes={modes}
//                     health={health}
//                     onBandUpdate={handleBandUpdate}
//                     onModeToggle={handleToggleMode}
//                     onAction={handleAction}
//                   />
//                 )}
//                 {activeSection === "jammer-control" && (
//                   <JammerControlSection telemetry={telemetry} />
//                 )}
//                 {activeSection === "spectrum" && (
//                   <SpectrumAnalyzerSection telemetry={telemetry} />
//                 )}
//                 {activeSection === "threat-detection" && (
//                   <ThreatDetectionSection telemetry={telemetry} />
//                 )}
//                 {activeSection === "signal-intel" && (
//                   <SignalIntelSection telemetry={telemetry} />
//                 )}
//                 {activeSection === "settings" && (
//                   <SystemSettingsSection />
//                 )}
//                 {activeSection === "logs" && (
//                   <LogsReportsSection />
//                 )}
//               </div>
//             )}
//             {/* Full-height non-scrolling section for EW Operations */}
//             {activeSection === "ew-operations" && (
//               <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
//                 <EWOperationsSection telemetry={telemetry} connected={connected} />
//               </div>
//             )}
//           </div>
//         </main>
//       </div>

//       <JammerFooter />
//     </div>
//   );
// }

// // ── Public export ─────────────────────────────────────────────────────────────
// export default function JammerDashboard() {
//   return (
//     <JammerErrorBoundary>
//       <JammerThemeProvider>
//         <DashboardInner />
//       </JammerThemeProvider>
//     </JammerErrorBoundary>
//   );
// }


/**
 * JammerDashboard.tsx
 * Simplified EW Control Interface
 *
 * Displays only Jammer Control.
 * Navigation tabs and other dashboard sections are removed.
 */

import React, { Component, type ReactNode } from "react";

import {
  JammerThemeProvider,
  useJammerTheme,
} from "../../context/JammerThemeContext";

import { useJammerWebSocket } from "../../hooks/jammer/useJammerWebSocket";

import JammerControlSection from "./sections/JammerControlSection";

import "../../styles/jammer-theme.css";

// ── Error boundary ────────────────────────────────────────────────────────────

interface EBProps {
  children: ReactNode;
}

interface EBState {
  error: string | null;
}

class JammerErrorBoundary extends Component<EBProps, EBState> {
  constructor(props: EBProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): EBState {
    return { error: error.message };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            minHeight: "100vh",
            boxSizing: "border-box",
            background: "#06111f",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 16,
            padding: 24,
            color: "#c8e6f5",
            fontFamily: "monospace",
          }}
        >
          <div
            style={{
              fontSize: 14,
              color: "#ff3b3b",
              fontWeight: 700,
              letterSpacing: "2px",
            }}
          >
            JAMMER SYSTEM FAULT
          </div>

          <div
            style={{
              fontSize: 12,
              color: "#9bb7ca",
              maxWidth: 600,
              textAlign: "center",
              overflowWrap: "anywhere",
            }}
          >
            {this.state.error}
          </div>

          <button
            onClick={() => this.setState({ error: null })}
            style={{
              padding: "9px 20px",
              background: "rgba(0,213,255,0.1)",
              border: "1px solid #00d5ff",
              borderRadius: 6,
              color: "#00d5ff",
              cursor: "pointer",
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            RESTART MODULE
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// ── Jammer Control only ───────────────────────────────────────────────────────

function DashboardInner() {
  const { t } = useJammerTheme();
  const { telemetry } = useJammerWebSocket();

  return (
    <div
      className="jammer-root"
      style={{
        width: "100%",
        height: "100%",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        background: t.bg,
        color: t.text,
        fontFamily: "'Inter', system-ui, sans-serif",
        transition: "background 0.3s, color 0.3s",
      }}
    >
      <main
        style={{
          flex: 1,
          minHeight: 0,
          width: "100%",
          display: "flex",
          flexDirection: "column",
          overflowY: "auto",
          overflowX: "hidden",
          boxSizing: "border-box",
          padding: "8px 10px",
          background: t.bg,
        }}
      >
        <JammerControlSection telemetry={telemetry} />
      </main>
    </div>
  );
}

export type NavSection =
  | "dashboard"
  | "jammer-control"
  | "spectrum"
  | "threat-detection"
  | "signal-intel"
  | "ew-operations"
  | "settings"
  | "logs";

// ── Public export ─────────────────────────────────────────────────────────────


export default function JammerDashboard() {
  return (
    <JammerErrorBoundary>
      <JammerThemeProvider>
        <DashboardInner />
      </JammerThemeProvider>
    </JammerErrorBoundary>
  );
}
