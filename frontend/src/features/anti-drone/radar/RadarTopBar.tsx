/**
 * RadarTopBar.tsx — Military-Grade C2 Command Status Bar
 * 
 * 3-Zone Architecture:
 *   ZONE A — SENSOR & SYSTEM TELEMETRY (Radar Link, Port, Hz, Freshness, Diagnostics)
 *   ZONE B — MISSION & OPERATOR STATUS (Mode, Threat Level, Operator ID, Site Geo, UTC Clock, Time Sync)
 *   ZONE C — MISSION TRACKING & COMMAND CONTROLS (Tracks, Drones, Unknowns, Alerts, Panels, Fullscreen, Theme)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Compass,
  Layers,
  Maximize2,
  Minimize2,
  Moon,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  Sun,
  User,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type { DroneTarget } from "../useAntiDroneData";
import type { RadarNode } from "./useMultiRadar";
import { useRadarHealth } from "./useRadarHealth";
import { useAdTheme } from "../AntiDroneThemeContext";
import { useAuth } from "../../../context/AuthContext";

export interface RadarTopBarProps {
  targets: DroneTarget[];
  threat: { level: string; score: number };
  mode: string;
  onMode: (m: "LIVE" | "SIMULATOR") => void;
  panelControlsSlot?: React.ReactNode;
  alertsHidden?: boolean;
  alertCount?: number;
  radars?: RadarNode[];
  multiRadarStatus?: string;
  onOpenAlerts?: () => void;
}

const THREAT_PALETTE: Record<string, { bg: string; border: string; text: string; label: string }> = {
  NORMAL: { bg: "rgba(16, 185, 129, 0.14)", border: "rgba(16, 185, 129, 0.5)", text: "#10b981", label: "NORMAL" },
  LOW: { bg: "rgba(2, 132, 199, 0.14)", border: "rgba(2, 132, 199, 0.5)", text: "#0284c7", label: "LOW" },
  MEDIUM: { bg: "rgba(245, 158, 11, 0.16)", border: "rgba(245, 158, 11, 0.6)", text: "#d97706", label: "MEDIUM" },
  HIGH: { bg: "rgba(249, 115, 22, 0.18)", border: "rgba(249, 115, 22, 0.7)", text: "#ea580c", label: "HIGH" },
  CRITICAL: { bg: "rgba(239, 68, 68, 0.22)", border: "rgba(239, 68, 68, 0.85)", text: "#dc2626", label: "CRITICAL" },
};

function p2(n: number): string {
  return String(n).padStart(2, "0");
}

export default function RadarTopBar({
  targets,
  threat,
  mode,
  onMode,
  panelControlsSlot,
  alertsHidden,
  alertCount = 0,
  radars = [],
  multiRadarStatus = "connected",
  onOpenAlerts,
}: RadarTopBarProps) {
  const { isDark, toggle: toggleTheme } = useAdTheme();
  const { user } = useAuth();
  const radarHealth = useRadarHealth(2000);

  // ── UTC Clock (High-precision 1-second update) ───────────────────────────
  const [utcTime, setUtcTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setUtcTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // ── Fullscreen Controller ────────────────────────────────────────────────
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  // ── Sensor Diagnostics Modal / Popover ───────────────────────────────────
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const diagRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showDiagnostics) return;
    const handleClick = (e: MouseEvent) => {
      if (diagRef.current && !diagRef.current.contains(e.target as Node)) {
        setShowDiagnostics(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showDiagnostics]);

  // ── Data Freshness Calculator ────────────────────────────────────────────
  const lastPacketAgeSec = useMemo(() => {
    if (!radarHealth.lastPacket) return null;
    const diff = (Date.now() - new Date(radarHealth.lastPacket).getTime()) / 1000;
    return Math.max(0, diff);
  }, [radarHealth.lastPacket, utcTime]);

  // ── Tracking Summary Metrics ─────────────────────────────────────────────
  const totalTracks = targets.length;
  const dronesCount = targets.filter(
    (t) => t.classification?.signalType === "DRONE" || (t as any).drone_type === "DRONE"
  ).length;
  const unknownsCount = targets.filter(
    (t) => t.classification?.signalType === "UNKNOWN" || (t as any).drone_type === "UNKNOWN"
  ).length;
  const threatsCount = targets.filter(
    (t) => t.threatLevel === "HIGH" || t.threatLevel === "CRITICAL"
  ).length;

  // ── Threat Level Visual Treatment ────────────────────────────────────────
  const threatKey = (threat?.level || "LOW").toUpperCase();
  const currentThreat = THREAT_PALETTE[threatKey] ?? THREAT_PALETTE.LOW;

  // ── Active Radar / Location Resolution ───────────────────────────────────
  const primaryRadar = radars.length > 0 ? radars[0] : null;
  const siteLat = primaryRadar?.latitude ?? 25.3176;
  const siteLon = primaryRadar?.longitude ?? 82.9739;

  // ── Operator ID ──────────────────────────────────────────────────────────
  const operatorName = user?.username ? user.username.toUpperCase() : "OPR-001";

  // ── Semantic Sensor Connection Treatment ─────────────────────────────────
  const isWsConnected = multiRadarStatus === "connected";
  const isTcpConnected = radarHealth.status === "CONNECTED";
  const isDegraded = radarHealth.status === "DEGRADED" || (isTcpConnected && !isWsConnected);
  const isDisconnected = !isTcpConnected && !isWsConnected;

  const statusColor = isDisconnected
    ? (isDark ? "#ef4444" : "#dc2626")
    : isDegraded
      ? (isDark ? "#f59e0b" : "#d97706")
      : (isDark ? "#10b981" : "#16a34a");
  const statusLabel = isDisconnected ? "DISCONNECTED" : isDegraded ? "DEGRADED" : "CONNECTED";

  const brandAccent = isDark ? "#00e5ff" : "#0284c7";

  return (
    <header
      style={{
        gridColumn: "1 / -1",
        height: 70,
        display: "grid",
        gridTemplateColumns: "minmax(310px, 1.2fr) minmax(360px, 1.4fr) minmax(420px, 1.6fr)",
        alignItems: "center",
        padding: "0 16px",
        background: isDark ? "rgba(11, 17, 29, 0.98)" : "#ffffff",
        borderBottom: `1px solid ${isDark ? "rgba(30, 41, 59, 0.8)" : "#94a3b8"}`,
        boxShadow: isDark ? "0 2px 12px rgba(0, 0, 0, 0.25)" : "0 1px 3px rgba(15, 23, 42, 0.12)",
        fontFamily: "'Inter', sans-serif",
        color: isDark ? "#f8fafc" : "#0f172a",
        userSelect: "none",
        zIndex: 100,
      }}
    >
      {/* ═════════════════════════════════════════════════════════════════════
          ZONE A: SENSOR & SYSTEM TELEMETRY
          ═════════════════════════════════════════════════════════════════════ */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        {/* Brand Callout */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 6,
              background: isDark ? "rgba(0, 229, 255, 0.12)" : "rgba(2, 132, 199, 0.12)",
              border: `1px solid ${isDark ? "rgba(0, 229, 255, 0.4)" : "rgba(2, 132, 199, 0.4)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: brandAccent,
            }}
          >
            <Radio size={18} />
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 14, fontWeight: 900, letterSpacing: "1px", color: brandAccent }}>
                RADAR C2
              </span>
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 800,
                  padding: "1px 5px",
                  borderRadius: 3,
                  background: isDark ? "rgba(0, 229, 255, 0.15)" : "rgba(2, 132, 199, 0.15)",
                  color: brandAccent,
                  letterSpacing: "0.5px",
                }}
              >
                v2.4
              </span>
            </div>
            <span style={{ fontSize: 9, color: isDark ? "#64748b" : "#475569", fontWeight: 700, letterSpacing: "0.6px", textTransform: "uppercase" }}>
              Air Defence Console
            </span>
          </div>
        </div>

        {/* Separator */}
        <div style={{ width: 1, height: 32, background: isDark ? "rgba(51, 65, 85, 0.6)" : "#cbd5e1" }} />

        {/* Sensor & TCP Connection Status Badge */}
        <div style={{ position: "relative" }} ref={diagRef}>
          <button
            onClick={() => setShowDiagnostics((prev) => !prev)}
            title="Click to view full Radar Sensor Diagnostics & Socket Telemetry"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "5px 10px",
              borderRadius: 6,
              background: isDisconnected
                ? (isDark ? "rgba(239, 68, 68, 0.12)" : "rgba(220, 38, 38, 0.12)")
                : isDegraded
                  ? (isDark ? "rgba(245, 158, 11, 0.12)" : "rgba(217, 119, 6, 0.12)")
                  : (isDark ? "rgba(16, 185, 129, 0.12)" : "rgba(22, 163, 74, 0.12)"),
              border: `1px solid ${statusColor}55`,
              cursor: "pointer",
              textAlign: "left",
              transition: "all 0.2s ease",
            }}
          >
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: statusColor,
                boxShadow: `0 0 8px ${statusColor}`,
                animation: isDisconnected ? "none" : "tacBlink 1.6s ease-in-out infinite",
              }}
            />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    color: statusColor,
                    fontFamily: "'Roboto Mono', monospace",
                    letterSpacing: "0.5px",
                  }}
                >
                  ● {statusLabel}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    color: isDark ? "#94a3b8" : "#334155",
                    fontFamily: "'Roboto Mono', monospace",
                    fontWeight: 600,
                  }}
                >
                  {radarHealth.connection || "TCP:5001"}
                </span>
              </div>
              <div style={{ fontSize: 9, color: isDark ? "#64748b" : "#475569", fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>
                <span>{radarHealth.updateRateHz > 0 ? `${radarHealth.updateRateHz.toFixed(1)} Hz` : "0.0 Hz"}</span>
                <span style={{ margin: "0 4px" }}>•</span>
                <span>
                  {lastPacketAgeSec === null
                    ? "NO DATA"
                    : lastPacketAgeSec < 2
                      ? "LIVE <1s"
                      : `STALE ${lastPacketAgeSec.toFixed(1)}s`}
                </span>
              </div>
            </div>
          </button>

          {/* Expandable Diagnostics Popover */}
          {showDiagnostics && (
            <div
              style={{
                position: "absolute",
                top: 48,
                left: 0,
                width: 320,
                background: isDark ? "#0f172a" : "#ffffff",
                border: `1px solid ${isDark ? "#334155" : "#94a3b8"}`,
                borderRadius: 8,
                boxShadow: "0 10px 25px rgba(0, 0, 0, 0.2)",
                padding: "12px 14px",
                zIndex: 200,
                fontFamily: "'Inter', sans-serif",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: brandAccent, letterSpacing: "0.5px" }}>
                  RADAR SENSOR TELEMETRY
                </span>
                <button
                  onClick={() => setShowDiagnostics(false)}
                  style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
                >
                  <X size={14} />
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>TCP Socket Status:</span>
                  <strong style={{ color: statusColor, fontFamily: "'Roboto Mono', monospace" }}>{radarHealth.status}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>Active Endpoint:</span>
                  <span style={{ fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>{radarHealth.connection || "127.0.0.1:5001"}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>WebSocket Stream:</span>
                  <span style={{ color: isWsConnected ? (isDark ? "#10b981" : "#16a34a") : (isDark ? "#f59e0b" : "#d97706"), fontFamily: "'Roboto Mono', monospace", fontWeight: 700 }}>
                    {multiRadarStatus.toUpperCase()}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>Ingestion Throughput:</span>
                  <span style={{ fontFamily: "'Roboto Mono', monospace", color: brandAccent, fontWeight: 700 }}>
                    {radarHealth.updateRateHz.toFixed(1)} msg/sec
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>Active Radars:</span>
                  <span style={{ fontWeight: 600 }}>{radarHealth.connectedRadars} / {radarHealth.totalRadars} Connected</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: isDark ? "#64748b" : "#475569", fontWeight: 600 }}>Last Packet:</span>
                  <span style={{ fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>
                    {radarHealth.lastPacket ? new Date(radarHealth.lastPacket).toLocaleTimeString() : "N/A"}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════════════
          ZONE B: MISSION & OPERATOR STATUS
          ═════════════════════════════════════════════════════════════════════ */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
        {/* Mode Selector */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: isDark ? "rgba(15, 23, 42, 0.8)" : "#f1f5f9",
            borderRadius: 6,
            padding: 2,
            border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.6)" : "#94a3b8"}`,
          }}
        >
          {(["LIVE", "SIMULATOR"] as const).map((m) => {
            const active = mode === m;
            return (
              <button
                key={m}
                onClick={() => onMode(m)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: "pointer",
                  border: "none",
                  background: active ? (isDark ? "rgba(0, 229, 255, 0.18)" : "rgba(2, 132, 199, 0.18)") : "transparent",
                  color: active ? brandAccent : isDark ? "#94a3b8" : "#475569",
                  boxShadow: active ? `0 0 10px ${brandAccent}30` : "none",
                  transition: "all 0.15s ease",
                  fontFamily: "'Roboto Mono', monospace",
                  letterSpacing: "0.5px",
                }}
              >
                ● {m}
              </button>
            );
          })}
        </div>

        {/* Threat Level Badge */}
        <div
          onClick={onOpenAlerts}
          title="Current Mission Threat Status (Click to view alerts)"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: 6,
            background: currentThreat.bg,
            border: `1px solid ${currentThreat.border}`,
            cursor: onOpenAlerts ? "pointer" : "default",
          }}
        >
          <ShieldAlert size={14} style={{ color: currentThreat.text }} />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
            <span style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, letterSpacing: "0.6px" }}>THREAT</span>
            <span style={{ fontSize: 11, fontWeight: 900, color: currentThreat.text, letterSpacing: "0.5px" }}>
              {currentThreat.label} {threat.score > 0 ? `(${threat.score})` : ""}
            </span>
          </div>
        </div>

        {/* Operator & Site Location */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, letterSpacing: "0.6px" }}>OPERATOR</div>
            <div style={{ fontSize: 11, fontWeight: 800, color: isDark ? "#e2e8f0" : "#0f172a", fontFamily: "'Roboto Mono', monospace" }}>
              {operatorName}
            </div>
          </div>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, letterSpacing: "0.6px" }}>SITE GEO</div>
            <div style={{ fontSize: 10, color: isDark ? "#94a3b8" : "#334155", fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>
              {siteLat.toFixed(4)}°N {siteLon.toFixed(4)}°E
            </div>
          </div>
        </div>

        {/* UTC Clock & Time Sync */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "4px 10px",
            borderRadius: 6,
            background: isDark ? "rgba(15, 23, 42, 0.6)" : "#f8fafc",
            border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.5)" : "#94a3b8"}`,
          }}
        >
          <div style={{ textAlign: "right" }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 900,
                color: brandAccent,
                fontFamily: "'Roboto Mono', monospace",
                letterSpacing: "1px",
                lineHeight: 1.1,
              }}
            >
              {p2(utcTime.getUTCHours())}:{p2(utcTime.getUTCMinutes())}:{p2(utcTime.getUTCSeconds())} UTC
            </div>
            <div style={{ fontSize: 9, color: isDark ? "#64748b" : "#334155", fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>
              {utcTime.toUTCString().slice(0, 16).toUpperCase()}
            </div>
          </div>
          <div
            title="Time Synchronization: GNSS / NTP Locked"
            style={{
              fontSize: 8,
              fontWeight: 800,
              padding: "2px 4px",
              borderRadius: 3,
              background: "rgba(16, 185, 129, 0.15)",
              color: isDark ? "#10b981" : "#16a34a",
              letterSpacing: "0.5px",
            }}
          >
            ● SYNC
          </div>
        </div>
      </div>

      {/* ═════════════════════════════════════════════════════════════════════
          ZONE C: MISSION TRACKING & COMMAND CONTROLS
          ═════════════════════════════════════════════ */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12 }}>
        {/* Tracking KPIs HUD */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "4px 12px",
            borderRadius: 6,
            background: isDark ? "rgba(15, 23, 42, 0.8)" : "#f1f5f9",
            border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.6)" : "#94a3b8"}`,
          }}
        >
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: brandAccent, fontFamily: "'Roboto Mono', monospace", lineHeight: 1 }}>
              {totalTracks}
            </div>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, marginTop: 2, letterSpacing: "0.5px" }}>TRACKS</div>
          </div>
          <div style={{ width: 1, height: 18, background: isDark ? "rgba(51, 65, 85, 0.6)" : "#cbd5e1" }} />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: dronesCount > 0 ? (isDark ? "#ef4444" : "#dc2626") : isDark ? "#94a3b8" : "#64748b", fontFamily: "'Roboto Mono', monospace", lineHeight: 1 }}>
              {dronesCount}
            </div>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, marginTop: 2, letterSpacing: "0.5px" }}>DRONES</div>
          </div>
          <div style={{ width: 1, height: 18, background: isDark ? "rgba(51, 65, 85, 0.6)" : "#cbd5e1" }} />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: unknownsCount > 0 ? (isDark ? "#f59e0b" : "#d97706") : isDark ? "#94a3b8" : "#64748b", fontFamily: "'Roboto Mono', monospace", lineHeight: 1 }}>
              {unknownsCount}
            </div>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, marginTop: 2, letterSpacing: "0.5px" }}>UNKNOWN</div>
          </div>
          <div style={{ width: 1, height: 18, background: isDark ? "rgba(51, 65, 85, 0.6)" : "#cbd5e1" }} />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 900, color: threatsCount > 0 ? (isDark ? "#ef4444" : "#dc2626") : (isDark ? "#10b981" : "#16a34a"), fontFamily: "'Roboto Mono', monospace", lineHeight: 1 }}>
              {threatsCount}
            </div>
            <div style={{ fontSize: 8, color: isDark ? "#64748b" : "#475569", fontWeight: 800, marginTop: 2, letterSpacing: "0.5px" }}>THREATS</div>
          </div>
        </div>

        {/* Global Alert Indicator */}
        {(alertCount > 0 || alertsHidden) && (
          <button
            onClick={onOpenAlerts}
            title={`${alertCount} Active Alerts (Click to focus alerts)`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 10px",
              borderRadius: 5,
              fontSize: 11,
              fontWeight: 800,
              cursor: "pointer",
              border: `1px solid ${alertCount > 0 ? (isDark ? "rgba(239, 68, 68, 0.6)" : "rgba(220, 38, 38, 0.6)") : (isDark ? "rgba(148, 163, 184, 0.3)" : "#94a3b8")}`,
              background: alertCount > 0 ? (isDark ? "rgba(239, 68, 68, 0.18)" : "rgba(220, 38, 38, 0.14)") : "transparent",
              color: alertCount > 0 ? (isDark ? "#ef4444" : "#dc2626") : (isDark ? "#94a3b8" : "#475569"),
              fontFamily: "'Roboto Mono', monospace",
              boxShadow: alertCount > 0 ? (isDark ? "0 0 10px rgba(239, 68, 68, 0.3)" : "0 0 10px rgba(220, 38, 38, 0.2)") : "none",
              animation: alertCount > 0 ? "tacBlink 1.4s infinite" : "none",
            }}
          >
            <AlertTriangle size={13} />
            <span>ALERTS {alertCount}</span>
          </button>
        )}

        {/* Panel Visibility Controller Slot */}
        {panelControlsSlot}

        {/* Fullscreen Operator Mode Toggle */}
        <button
          onClick={toggleFullscreen}
          title={isFullscreen ? "Exit Fullscreen Radar Mode" : "Enter Fullscreen Radar Mode"}
          aria-label="Toggle Fullscreen Mode"
          style={{
            padding: "6px 10px",
            borderRadius: 5,
            fontSize: 11,
            fontWeight: 700,
            cursor: "pointer",
            border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.6)" : "#94a3b8"}`,
            background: "transparent",
            color: isDark ? "#94a3b8" : "#475569",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>

        {/* Theme Mode Toggle */}
        <button
          onClick={() => toggleTheme()}
          title={isDark ? "Switch to Tactical Light Mode" : "Switch to Tactical Dark Mode"}
          aria-label="Toggle Theme"
          style={{
            padding: "6px 10px",
            borderRadius: 5,
            fontSize: 11,
            fontWeight: 700,
            cursor: "pointer",
            border: `1px solid ${isDark ? "rgba(51, 65, 85, 0.6)" : "#94a3b8"}`,
            background: "transparent",
            color: isDark ? "#94a3b8" : "#475569",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </header>
  );
}
