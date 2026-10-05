import React from "react";
import type { RadarNode } from "./useMultiRadar";
import type { DroneTarget } from "../useAntiDroneData";

interface RadarCardProps {
  radar: RadarNode;
  targets?: DroneTarget[];
  isSelected?: boolean;
  onSelect?: () => void;
  style?: React.CSSProperties;
}

const STATUS_THEME: Record<string, { bg: string; text: string; dot: string; pulse: boolean }> = {
  CONNECTED: {
    bg: "rgba(34, 197, 94, 0.15)",
    text: "#22c55e",
    dot: "#22c55e",
    pulse: true,
  },
  LIVE: {
    bg: "rgba(34, 197, 94, 0.15)",
    text: "#22c55e",
    dot: "#22c55e",
    pulse: true,
  },
  RECONNECTING: {
    bg: "rgba(234, 179, 8, 0.15)",
    text: "#eab308",
    dot: "#eab308",
    pulse: true,
  },
  CONNECTING: {
    bg: "rgba(0, 229, 255, 0.15)",
    text: "#00E5FF",
    dot: "#00E5FF",
    pulse: true,
  },
  STALE: {
    bg: "rgba(249, 115, 22, 0.15)",
    text: "#f97316",
    dot: "#f97316",
    pulse: false,
  },
  OFFLINE: {
    bg: "rgba(239, 68, 68, 0.15)",
    text: "#ef4444",
    dot: "#ef4444",
    pulse: false,
  },
  DISCONNECTED: {
    bg: "rgba(239, 68, 68, 0.15)",
    text: "#ef4444",
    dot: "#ef4444",
    pulse: false,
  },
  ERROR: {
    bg: "rgba(239, 68, 68, 0.2)",
    text: "#ef4444",
    dot: "#ef4444",
    pulse: false,
  },
};

export const RadarCard: React.FC<RadarCardProps> = ({
  radar,
  targets = [],
  isSelected = false,
  onSelect,
  style,
}) => {
  const connStatus = (radar.connection_status || radar.status || "DISCONNECTED").toUpperCase();
  const theme = STATUS_THEME[connStatus] || STATUS_THEME.DISCONNECTED;
  const rangeKm = radar.circle_range_km ?? (radar.range_m ? radar.range_m / 1000 : 5);
  const color = radar.color || "#00E5FF";

  return (
    <div
      onClick={onSelect}
      style={{
        background: "var(--ad-panel, #0b1926)",
        border: `1px solid ${isSelected ? color : "var(--ad-border, #1a3248)"}`,
        borderRadius: 8,
        padding: "10px 14px",
        cursor: onSelect ? "pointer" : "default",
        transition: "all 0.2s ease",
        boxShadow: isSelected ? `0 0 10px ${color}33` : "none",
        ...style,
      }}
    >
      {/* Header: Name + Connection Status */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: theme.dot,
              boxShadow: theme.pulse ? `0 0 8px ${theme.dot}` : "none",
            }}
          />
          <span
            style={{
              fontWeight: 700,
              fontSize: 13,
              color: "var(--ad-text, #e2e8f0)",
              letterSpacing: "0.5px",
            }}
          >
            {radar.name}
          </span>
        </div>

        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            padding: "2px 8px",
            borderRadius: 4,
            backgroundColor: theme.bg,
            color: theme.text,
            letterSpacing: "0.5px",
            border: `1px solid ${theme.text}40`,
          }}
        >
          {connStatus}
        </span>
      </div>

      {/* Grid of Telemetry Details */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: "6px 12px",
          fontSize: 11,
          fontFamily: "'Roboto Mono', monospace",
          color: "var(--ad-text-muted, #94a3b8)",
        }}
      >
        <div>
          <span style={{ opacity: 0.7 }}>TCP: </span>
          <span style={{ color: "var(--ad-text, #f1f5f9)", fontWeight: 600 }}>
            {radar.ip_address || "0.0.0.0"}:{radar.port || "N/A"}
          </span>
        </div>

        <div>
          <span style={{ opacity: 0.7 }}>Range: </span>
          <span style={{ color: color, fontWeight: 700 }}>
            {rangeKm.toFixed(1)} km
          </span>
        </div>

        <div>
          <span style={{ opacity: 0.7 }}>Bearing / FOV: </span>
          <span style={{ color: "var(--ad-text, #f1f5f9)" }}>
            {radar.bearing_deg ?? 0}° / {radar.fov_deg ?? 360}°
          </span>
        </div>

        <div>
          <span style={{ opacity: 0.7 }}>Tracks: </span>
          <span
            style={{
              color: targets.length > 0 ? "#22c55e" : "var(--ad-text-muted, #94a3b8)",
              fontWeight: 700,
            }}
          >
            {targets.length} Active
          </span>
        </div>

        <div style={{ gridColumn: "1 / -1" }}>
          <span style={{ opacity: 0.7 }}>Position: </span>
          <span style={{ color: "var(--ad-text, #f1f5f9)" }}>
            {radar.latitude?.toFixed(4) ?? "0.0000"}°, {radar.longitude?.toFixed(4) ?? "0.0000"}°
          </span>
        </div>
      </div>
    </div>
  );
};

export default RadarCard;
