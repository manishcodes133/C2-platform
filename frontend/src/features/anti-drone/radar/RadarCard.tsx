import React from "react";
import type { RadarNode } from "./useMultiRadar";
import { getRadarDisplayName } from "./useMultiRadar";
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
    bg: "rgba(22, 163, 74, 0.15)",
    text: "#16a34a",
    dot: "#16a34a",
    pulse: true,
  },
  LIVE: {
    bg: "rgba(22, 163, 74, 0.15)",
    text: "#16a34a",
    dot: "#16a34a",
    pulse: true,
  },
  RECONNECTING: {
    bg: "rgba(217, 119, 6, 0.15)",
    text: "#d97706",
    dot: "#d97706",
    pulse: true,
  },
  CONNECTING: {
    bg: "rgba(2, 132, 199, 0.15)",
    text: "#0284c7",
    dot: "#0284c7",
    pulse: true,
  },
  STALE: {
    bg: "rgba(234, 88, 12, 0.15)",
    text: "#ea580c",
    dot: "#ea580c",
    pulse: false,
  },
  OFFLINE: {
    bg: "rgba(220, 38, 38, 0.15)",
    text: "#dc2626",
    dot: "#dc2626",
    pulse: false,
  },
  DISCONNECTED: {
    bg: "rgba(220, 38, 38, 0.15)",
    text: "#dc2626",
    dot: "#dc2626",
    pulse: false,
  },
  ERROR: {
    bg: "rgba(220, 38, 38, 0.2)",
    text: "#dc2626",
    dot: "#dc2626",
    pulse: false,
  },
};

export const RadarCard: React.FC<RadarCardProps> = React.memo(({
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
  const displayName = getRadarDisplayName(radar.name);
  const tcpLink = `${radar.ip_address || "0.0.0.0"}:${radar.port || "N/A"}`;
  const rangeStr = rangeKm < 10 ? `${rangeKm.toFixed(2)} km` : `${rangeKm.toFixed(1)} km`;
  const bearingFovStr = `${radar.bearing_deg ?? 0}° / ${radar.fov_deg ?? 360}°`;
  const positionStr = `${radar.latitude !== undefined && radar.latitude !== null ? radar.latitude.toFixed(4) : "0.0000"}° N, ${radar.longitude !== undefined && radar.longitude !== null ? radar.longitude.toFixed(4) : "0.0000"}° E`;

  return (
    <div
      onClick={onSelect}
      style={{
        background: "var(--ad-panel, #0b1926)",
        border: `1px solid ${isSelected ? color : "var(--ad-border, #1a3248)"}`,
        borderRadius: 8,
        padding: "10px 12px",
        cursor: onSelect ? "pointer" : "default",
        transition: "border-color 0.2s ease, box-shadow 0.2s ease",
        boxShadow: isSelected ? `0 0 12px ${color}40` : "var(--ad-shadow, none)",
        boxSizing: "border-box",
        width: "100%",
        minWidth: 0,
        flexShrink: 0,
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
          gap: 8,
          minWidth: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: "1 1 auto", overflow: "hidden" }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: theme.dot,
              boxShadow: theme.pulse ? `0 0 8px ${theme.dot}` : "none",
              flexShrink: 0,
            }}
          />
          <span
            title={displayName}
            style={{
              fontWeight: 800,
              fontSize: 13,
              color: "var(--ad-text, #e2e8f0)",
              letterSpacing: "0.5px",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {displayName}
          </span>
        </div>

        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            padding: "2px 7px",
            borderRadius: 4,
            backgroundColor: theme.bg,
            color: theme.text,
            letterSpacing: "0.6px",
            border: `1px solid ${theme.text}50`,
            textTransform: "uppercase",
            flexShrink: 0,
            whiteSpace: "nowrap",
          }}
        >
          ● {connStatus}
        </span>
      </div>

      {/* Grid of Telemetry Details */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gridAutoRows: "minmax(34px, auto)",
          gap: "6px 12px",
          fontSize: 12,
          fontFamily: "'Roboto Mono', monospace",
          color: "var(--ad-text-muted, #94a3b8)",
          boxSizing: "border-box",
        }}
      >
        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>TCP Link</div>
          <div
            style={{ color: "var(--ad-text, #f1f5f9)", fontWeight: 700, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={tcpLink}
          >
            {tcpLink}
          </div>
        </div>

        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Range</div>
          <div
            style={{ color: color, fontWeight: 800, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={rangeStr}
          >
            {rangeStr}
          </div>
        </div>

        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Bearing / FOV</div>
          <div
            style={{ color: "var(--ad-text, #f1f5f9)", fontWeight: 700, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={bearingFovStr}
          >
            {bearingFovStr}
          </div>
        </div>

        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700 }}>Tracks</div>
          <div
            style={{
              color: targets.length > 0 ? theme.text : "var(--ad-text-muted, #94a3b8)",
              fontWeight: 800,
              fontSize: 12,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={`${targets.length} Active Tracks`}
          >
            {targets.length} Active
          </div>
        </div>

        <div style={{ gridColumn: "1 / -1", borderTop: "1px solid var(--ad-border, #1a3248)", paddingTop: 4, marginTop: 2, minWidth: 0, overflow: "hidden", display: "flex", alignItems: "center" }}>
          <span style={{ fontSize: 9, color: "var(--ad-text-muted, #94a3b8)", textTransform: "uppercase", letterSpacing: "0.5px", fontWeight: 700, flexShrink: 0, marginRight: 4 }}>Position: </span>
          <span
            style={{ color: "var(--ad-text, #f1f5f9)", fontSize: 11, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={positionStr}
          >
            {positionStr}
          </span>
        </div>
      </div>
    </div>
  );
});

export default RadarCard;
