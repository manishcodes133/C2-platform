/**
 * RadarTopBar.tsx — Military-Grade C2 Command Status Bar
 * 
 * 3-Zone Architecture:
 *   ZONE A — SENSOR & SYSTEM TELEMETRY (Radar Link, Port, Hz, Freshness, Diagnostics)
 *   ZONE B — MISSION TIMING & MODE STATUS (Mode selector)
 *   ZONE C — COMMAND CONTROLS & WORKSPACE (Alerts, Panels, Fullscreen)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Maximize2,
  Minimize2,
  Radio,
  X,
} from "lucide-react";
import type { DroneTarget } from "../useAntiDroneData";
import type { RadarNode } from "./useMultiRadar";
import { useRadarHealth } from "./useRadarHealth";
import { useAdTheme } from "../AntiDroneThemeContext";

export interface RadarTopBarProps {
  targets?: DroneTarget[];
  threat?: { level: string; score: number };
  mode: string;
  onMode: (m: "LIVE" | "SIMULATOR") => void;
  panelControlsSlot?: React.ReactNode;
  alertsHidden?: boolean;
  alertCount?: number;
  radars?: RadarNode[];
  multiRadarStatus?: string;
  onOpenAlerts?: () => void;
}

export default function RadarTopBar({
  mode,
  onMode,
  panelControlsSlot,
  alertsHidden,
  alertCount = 0,
  multiRadarStatus = "connected",
  onOpenAlerts,
}: RadarTopBarProps) {
  const { isDark } = useAdTheme();
  const radarHealth = useRadarHealth(2000);

  // ── Heartbeat ticker for packet freshness telemetry ──────────────────────
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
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
  }, [radarHealth.lastPacket, now]);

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
        gridTemplateColumns: "auto 1fr auto",
        alignItems: "center",
        gap: 16,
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
          ZONE B: MISSION TIMING & MODE STATUS
          ═════════════════════════════════════════════════════════════════════ */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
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
                  padding: "4px 12px",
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
      </div>

      {/* ═════════════════════════════════════════════════════════════════════
          ZONE C: COMMAND CONTROLS & WORKSPACE
          ═════════════════════════════════════════════════════════════════════ */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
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
      </div>
    </header>
  );
}
