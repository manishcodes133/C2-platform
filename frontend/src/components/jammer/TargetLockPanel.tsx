/**
 * TargetLockPanel.tsx
 * Military-grade Target Lock Jamming Panel.
 * Live target list with lock/jam/track controls, engagement status,
 * animated target locking effect, threat classification.
 */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

type ThreatClass = "HOSTILE" | "FRIENDLY" | "UNKNOWN";
type EngagementStatus = "LOCKED" | "TRACKING" | "JAMMING" | "ESCAPED" | "DESTROYED" | "IDLE";

interface Target {
  id: string;
  threatClass: ThreatClass;
  threatLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  frequency: string;
  signalStrength: number; // dBm
  distance: number; // km
  azimuth: number; // degrees
  velocity: number; // km/h
  protocol: string;
  status: EngagementStatus;
  autoTrack: boolean;
  angle: number;
  dist: number; // 0-1 normalized
}

const PROTOCOLS = ["DJI OcuSync", "DJI Lightbridge", "FPV 5.8GHz", "MAVLink", "FHSS 2.4GHz", "LoRa 433MHz", "Unknown"];

function genTargets(tick: number): Target[] {
  return [
    {
      id: "TGT-001", threatClass: "HOSTILE", threatLevel: "CRITICAL",
      frequency: "5.8 GHz", signalStrength: -62, distance: 0.45,
      azimuth: (tick * 12 + 30) % 360, velocity: 85,
      protocol: "DJI OcuSync", status: "JAMMING", autoTrack: true,
      angle: (tick * 12 + 30) % 360, dist: 0.45,
    },
    {
      id: "TGT-002", threatClass: "HOSTILE", threatLevel: "HIGH",
      frequency: "2.4 GHz", signalStrength: -71, distance: 1.2,
      azimuth: (tick * 8 + 120) % 360, velocity: 42,
      protocol: "FHSS 2.4GHz", status: "LOCKED", autoTrack: false,
      angle: (tick * 8 + 120) % 360, dist: 0.65,
    },
    {
      id: "TGT-003", threatClass: "UNKNOWN", threatLevel: "MEDIUM",
      frequency: "433 MHz", signalStrength: -85, distance: 2.8,
      azimuth: (tick * 5 + 200) % 360, velocity: 120,
      protocol: "LoRa 433MHz", status: "TRACKING", autoTrack: true,
      angle: (tick * 5 + 200) % 360, dist: 0.78,
    },
    {
      id: "TGT-004", threatClass: "UNKNOWN", threatLevel: "LOW",
      frequency: "900 MHz", signalStrength: -95, distance: 4.1,
      azimuth: (tick * 3 + 280) % 360, velocity: 0,
      protocol: "Unknown", status: "TRACKING", autoTrack: false,
      angle: (tick * 3 + 280) % 360, dist: 0.88,
    },
    {
      id: "TGT-005", threatClass: "FRIENDLY", threatLevel: "LOW",
      frequency: "1.4 GHz", signalStrength: -78, distance: 3.5,
      azimuth: (tick * 2 + 340) % 360, velocity: 30,
      protocol: "MAVLink", status: "IDLE", autoTrack: false,
      angle: (tick * 2 + 340) % 360, dist: 0.72,
    },
  ];
}

const STATUS_COLOR: Record<EngagementStatus, string> = {
  LOCKED: "#ff8a00", TRACKING: "#00d5ff", JAMMING: "#ff3b3b",
  ESCAPED: "#a78bfa", DESTROYED: "#00ff88", IDLE: "#6a9ab8",
};
const CLASS_COLOR: Record<ThreatClass, string> = {
  HOSTILE: "#ff3b3b", FRIENDLY: "#00d5ff", UNKNOWN: "#f59e0b",
};

// ── Lock Reticle Animation ────────────────────────────────────────────────────
function LockReticle({ active, color }: { active: boolean; color: string }) {
  return (
    <div style={{ position: "relative", width: 28, height: 28, flexShrink: 0 }}>
      <svg width="28" height="28" viewBox="0 0 28 28">
        {/* Outer ring */}
        <circle cx="14" cy="14" r="12" fill="none" stroke={`${color}30`} strokeWidth="1" />
        {/* Animated rotating corners */}
        {active && (
          <>
            <path d="M14,2 L14,6" stroke={color} strokeWidth="1.5" />
            <path d="M14,22 L14,26" stroke={color} strokeWidth="1.5" />
            <path d="M2,14 L6,14" stroke={color} strokeWidth="1.5" />
            <path d="M22,14 L26,14" stroke={color} strokeWidth="1.5" />
            <path d="M5,5 L8,8" stroke={color} strokeWidth="1.5" />
            <path d="M20,20 L23,23" stroke={color} strokeWidth="1.5" />
            <path d="M23,5 L20,8" stroke={color} strokeWidth="1.5" />
            <path d="M5,23 L8,20" stroke={color} strokeWidth="1.5" />
          </>
        )}
        {/* Center dot */}
        <circle cx="14" cy="14" r="2.5" fill={color} />
        {/* Inner ring */}
        <circle cx="14" cy="14" r="6" fill="none" stroke={`${color}60`} strokeWidth="1" strokeDasharray={active ? "3 2" : "0"} />
      </svg>
      {active && (
        <div style={{
          position: "absolute", inset: 0, borderRadius: "50%",
          boxShadow: `0 0 12px ${color}60`,
          animation: "tgt-pulse 1.2s ease-in-out infinite",
        }} />
      )}
    </div>
  );
}

// ── Signal Strength Bar ───────────────────────────────────────────────────────
function SignalBar({ value }: { value: number }) {
  const { t } = useJammerTheme();
  // value is dBm, typically -120 to -40
  const pct = Math.max(0, Math.min(100, ((value + 120) / 80) * 100));
  const color = pct > 70 ? t.red : pct > 40 ? t.orange : t.green;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <div style={{ width: 40, height: 4, background: `${t.accent}15`, borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 2, transition: "width 0.3s" }} />
      </div>
      <span style={{ fontSize: 8, color, fontFamily: "monospace", minWidth: 32 }}>{value} dBm</span>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function TargetLockPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const tickRef = useRef(0);
  const [targets, setTargets] = useState<Target[]>(() => genTargets(0));
  const [selected, setSelected] = useState<string | null>("TGT-001");
  const [lostWarning, setLostWarning] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.15;
      setTargets(prev => genTargets(tickRef.current).map((t2, i) => ({
        ...t2,
        status: prev[i]?.status ?? t2.status,
        autoTrack: prev[i]?.autoTrack ?? t2.autoTrack,
      })));
    }, 200);
    return () => clearInterval(id);
  }, []);

  // Simulate occasional lost target warning
  useEffect(() => {
    const id = setInterval(() => {
      if (Math.random() < 0.08) {
        setLostWarning(true);
        setTimeout(() => setLostWarning(false), 3000);
      }
    }, 5000);
    return () => clearInterval(id);
  }, []);

  const setStatus = useCallback((id: string, status: EngagementStatus) => {
    setTargets(prev => prev.map(t2 => t2.id === id ? { ...t2, status } : t2));
  }, []);

  const toggleAutoTrack = useCallback((id: string) => {
    setTargets(prev => prev.map(t2 => t2.id === id ? { ...t2, autoTrack: !t2.autoTrack } : t2));
  }, []);

  const jammingCount = targets.filter(t2 => t2.status === "JAMMING").length;
  const lockedCount  = targets.filter(t2 => t2.status === "LOCKED").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`
        @keyframes tgt-pulse { 0%,100%{opacity:0.6;transform:scale(1)} 50%{opacity:1;transform:scale(1.15)} }
        @keyframes tgt-blink { 0%,100%{opacity:1} 50%{opacity:0.2} }
        @keyframes tgt-scan  { 0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)} }
      `}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 10, flexShrink: 0,
        background: `${t.red}06`,
      }}>
        <span style={{ fontSize: 10, color: t.red, fontWeight: 800, letterSpacing: "2px" }}>◎ TARGET LOCK JAMMING</span>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ fontSize: 8, color: t.red, padding: "2px 7px", borderRadius: 3, background: `${t.red}15`, border: `1px solid ${t.red}30`, fontWeight: 700 }}>
            {jammingCount} JAMMING
          </span>
          <span style={{ fontSize: 8, color: t.orange, padding: "2px 7px", borderRadius: 3, background: `${t.orange}15`, border: `1px solid ${t.orange}30`, fontWeight: 700 }}>
            {lockedCount} LOCKED
          </span>
          <span style={{ fontSize: 8, color: t.accent, padding: "2px 7px", borderRadius: 3, background: `${t.accent}15`, border: `1px solid ${t.accent}30`, fontWeight: 700 }}>
            {targets.length} TRACKS
          </span>
        </div>
      </div>

      {/* Lost target warning */}
      {lostWarning && (
        <div style={{
          padding: "6px 12px", background: "#a78bfa15", border: "1px solid #a78bfa50",
          display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
          animation: "tgt-blink 0.6s infinite",
        }}>
          <span style={{ fontSize: 12 }}>⚠</span>
          <span style={{ fontSize: 9, color: "#a78bfa", fontWeight: 700, letterSpacing: "1px" }}>
            TARGET LOST — TGT-003 SIGNAL DROPPED — REACQUIRING...
          </span>
        </div>
      )}

      {/* Target list */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {targets.map(tgt => {
          const cc = CLASS_COLOR[tgt.threatClass];
          const sc = STATUS_COLOR[tgt.status];
          const isSelected = selected === tgt.id;
          const isActive = tgt.status === "JAMMING" || tgt.status === "LOCKED";

          return (
            <div
              key={tgt.id}
              onClick={() => setSelected(tgt.id)}
              style={{
                padding: "10px 12px",
                borderBottom: `1px solid ${t.border}`,
                background: isSelected ? `${cc}08` : "transparent",
                borderLeft: `3px solid ${isSelected ? cc : "transparent"}`,
                cursor: "pointer",
                transition: "all 0.2s",
              }}
            >
              {/* Row 1: ID + reticle + status + class */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <LockReticle active={isActive} color={cc} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: cc, fontFamily: "monospace" }}>{tgt.id}</span>
                    <span style={{
                      fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                      color: cc, background: `${cc}18`, border: `1px solid ${cc}30`,
                    }}>{tgt.threatClass}</span>
                    <span style={{
                      fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                      color: sc, background: `${sc}18`, border: `1px solid ${sc}30`,
                      animation: tgt.status === "JAMMING" ? "tgt-blink 0.8s infinite" : "none",
                    }}>{tgt.status}</span>
                    <span style={{ fontSize: 7, color: t.muted }}>{tgt.protocol}</span>
                  </div>
                  <div style={{ display: "flex", gap: 12, marginTop: 3 }}>
                    <span style={{ fontSize: 8, color: t.muted }}>
                      <span style={{ color: "#a78bfa" }}>{tgt.frequency}</span>
                    </span>
                    <span style={{ fontSize: 8, color: t.muted }}>
                      AZ <span style={{ color: t.text, fontFamily: "monospace" }}>{tgt.azimuth.toFixed(0)}°</span>
                    </span>
                    <span style={{ fontSize: 8, color: t.muted }}>
                      DIST <span style={{ color: t.text, fontFamily: "monospace" }}>{tgt.distance.toFixed(1)} km</span>
                    </span>
                    <span style={{ fontSize: 8, color: t.muted }}>
                      VEL <span style={{ color: t.orange, fontFamily: "monospace" }}>{tgt.velocity} km/h</span>
                    </span>
                  </div>
                </div>
                <SignalBar value={tgt.signalStrength} />
              </div>

              {/* Row 2: Controls (only when selected) */}
              {isSelected && (
                <div style={{ display: "flex", gap: 5, marginTop: 4, paddingTop: 6, borderTop: `1px solid ${t.darkBorder}` }}>
                  <button
                    onClick={e => { e.stopPropagation(); setStatus(tgt.id, "LOCKED"); }}
                    style={{
                      padding: "4px 10px", borderRadius: 4, fontSize: 8, fontWeight: 700,
                      border: `1px solid ${t.orange}60`, background: tgt.status === "LOCKED" ? `${t.orange}25` : `${t.orange}10`,
                      color: t.orange, cursor: "pointer",
                    }}
                  >🎯 LOCK</button>
                  <button
                    onClick={e => { e.stopPropagation(); setStatus(tgt.id, "JAMMING"); }}
                    style={{
                      padding: "4px 10px", borderRadius: 4, fontSize: 8, fontWeight: 700,
                      border: `1px solid ${t.red}60`, background: tgt.status === "JAMMING" ? `${t.red}25` : `${t.red}10`,
                      color: t.red, cursor: "pointer",
                      animation: tgt.status === "JAMMING" ? "tgt-blink 1s infinite" : "none",
                    }}
                  >⚡ JAM</button>
                  <button
                    onClick={e => { e.stopPropagation(); setStatus(tgt.id, "TRACKING"); }}
                    style={{
                      padding: "4px 10px", borderRadius: 4, fontSize: 8, fontWeight: 700,
                      border: `1px solid ${t.accent}60`, background: tgt.status === "TRACKING" ? `${t.accent}25` : `${t.accent}10`,
                      color: t.accent, cursor: "pointer",
                    }}
                  >◎ TRACK</button>
                  <button
                    onClick={e => { e.stopPropagation(); setStatus(tgt.id, "IDLE"); }}
                    style={{
                      padding: "4px 10px", borderRadius: 4, fontSize: 8, fontWeight: 700,
                      border: `1px solid ${t.muted}40`, background: "transparent",
                      color: t.muted, cursor: "pointer",
                    }}
                  >✕ RELEASE</button>
                  <div style={{ flex: 1 }} />
                  {/* Auto-track toggle */}
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ fontSize: 7, color: t.muted }}>AUTO-TRACK</span>
                    <button
                      onClick={e => { e.stopPropagation(); toggleAutoTrack(tgt.id); }}
                      style={{
                        width: 30, height: 15, borderRadius: 8, cursor: "pointer",
                        border: `1px solid ${tgt.autoTrack ? t.green + "60" : t.muted + "30"}`,
                        background: tgt.autoTrack ? `${t.green}25` : "transparent",
                        position: "relative",
                      }}
                    >
                      <span style={{
                        position: "absolute", top: 2, left: tgt.autoTrack ? 15 : 2,
                        width: 9, height: 9, borderRadius: "50%",
                        background: tgt.autoTrack ? t.green : t.muted,
                        transition: "left 0.2s",
                      }} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div style={{
        padding: "6px 12px", borderTop: `1px solid ${t.border}`,
        display: "flex", gap: 12, flexShrink: 0, flexWrap: "wrap",
      }}>
        {[
          { label: "HOSTILE", color: "#ff3b3b" },
          { label: "FRIENDLY", color: "#00d5ff" },
          { label: "UNKNOWN", color: "#f59e0b" },
        ].map(({ label, color }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
            <span style={{ fontSize: 7, color: t.muted }}>{label}</span>
          </div>
        ))}
        <div style={{ flex: 1 }} />
        {Object.entries(STATUS_COLOR).map(([s, c]) => (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <div style={{ width: 6, height: 6, borderRadius: 1, background: c }} />
            <span style={{ fontSize: 7, color: t.muted }}>{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
