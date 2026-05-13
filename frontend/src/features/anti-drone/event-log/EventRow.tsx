/**
 * EventRow — single event row, memoized for performance.
 * Supports: severity colors, fade-in animation, expand/collapse detail,
 * click-to-focus, hover tooltip.
 */
import React, { memo } from "react";
import type { UnifiedEvent, Severity } from "./useEventSocket";

const SEV_COLOR: Record<Severity, string> = {
  LOW:      "#4ade80",
  MEDIUM:   "#fbbf24",
  HIGH:     "#f97316",
  CRITICAL: "#ef4444",
};

const SEV_BG: Record<Severity, string> = {
  LOW:      "rgba(74,222,128,0.04)",
  MEDIUM:   "rgba(251,191,36,0.05)",
  HIGH:     "rgba(249,115,22,0.07)",
  CRITICAL: "rgba(239,68,68,0.10)",
};

const TYPE_COLOR: Record<string, string> = {
  NEW_TRACK:     "#00e5ff",
  TRACK_UPDATE:  "#5a7a94",
  LOST_TRACK:    "#8ba3c0",
  ANOMALY:       "#f97316",
  CRITICAL:      "#ef4444",
  THREAT_CHANGE: "#fbbf24",
  DETECTION:     "#00e5ff",
  LOCK:          "#ef4444",
  JAMMER:        "#fbbf24",
  JAMMER_ACTIVATED:   "#fbbf24",
  JAMMER_DEACTIVATED: "#4ade80",
  SIGNAL_LOSS:   "#8ba3c0",
  RF_DETECTION:  "#a78bfa",
  FUSION:        "#f472b6",
  ALERT:         "#f97316",
  CLEAR:         "#4ade80",
  THREAT:        "#a78bfa",
  SYSTEM:        "#8ba3c0",
};

const SOURCE_COLOR: Record<string, string> = {
  RADAR: "#00e5ff", RF: "#a78bfa", FUSION: "#f472b6",
  JAMMER: "#fbbf24", CCTV: "#4ade80", SYSTEM: "#8ba3c0",
};

interface Props {
  event:     UnifiedEvent;
  expanded:  boolean;
  dimmed:    boolean;
  isDark:    boolean;
  onExpand:  () => void;
  onFocus:   (id: string) => void;
}

const EventRow = memo(function EventRow({ event: ev, expanded, dimmed, isDark, onExpand, onFocus }: Props) {
  const sevColor  = SEV_COLOR[ev.severity];
  const sevBg     = SEV_BG[ev.severity];
  const typeColor = TYPE_COLOR[ev.event_type] ?? "#8ba3c0";
  const srcColor  = SOURCE_COLOR[ev.source] ?? "#8ba3c0";
  const isCrit    = ev.severity === "CRITICAL";
  const border    = isDark ? "rgba(14,42,69,0.5)" : "rgba(200,216,232,0.6)";
  const muted     = isDark ? "#5a7a94" : "#4a657a";
  const textColor = isDark ? "#d0e8f8" : "#0b1e2d";

  const rowBg = expanded
    ? (isDark ? "rgba(11,26,46,0.7)" : "rgba(220,235,248,0.7)")
    : dimmed
    ? "transparent"
    : sevBg;

  const hasDetail = !!(ev.detail || ev.lat || ev.speed_kmh || ev.metadata);

  return (
    <div
      style={{
        borderBottom: `1px solid ${border}`,
        background: rowBg,
        opacity: dimmed ? 0.4 : 1,
        transition: "opacity 0.2s, background 0.15s",
        animation: ev.isNew ? "evFadeIn 0.35s ease-out" : undefined,
        borderLeft: isCrit ? `2px solid ${sevColor}` : "2px solid transparent",
      }}
    >
      {/* Main row */}
      <div
        onClick={() => { onExpand(); if (ev.track_id !== "—") onFocus(ev.track_id); }}
        style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "5px 10px", cursor: "pointer" }}
      >
        {/* Time */}
        <span style={{ fontSize: 9, color: muted, whiteSpace: "nowrap", fontFamily: "monospace", flexShrink: 0, marginTop: 1, minWidth: 56 }}>
          {ev.time}
        </span>

        {/* Event type badge */}
        <span style={{
          fontSize: 8, fontWeight: 700, color: typeColor,
          background: typeColor + "18", border: `1px solid ${typeColor}30`,
          padding: "0 5px", borderRadius: 3, whiteSpace: "nowrap", flexShrink: 0,
          animation: isCrit ? "evBlink 0.7s ease-in-out infinite" : undefined,
        }}>
          {ev.event_type.replace("_", " ")}
        </span>

        {/* Track ID */}
        <span style={{ fontSize: 9, fontWeight: 700, color: sevColor, fontFamily: "monospace", flexShrink: 0, minWidth: 70, whiteSpace: "nowrap" }}>
          {ev.track_id}
        </span>

        {/* Severity badge */}
        <span style={{
          fontSize: 8, fontWeight: 700, color: sevColor,
          background: sevColor + "18", border: `1px solid ${sevColor}30`,
          padding: "0 5px", borderRadius: 3, whiteSpace: "nowrap", flexShrink: 0,
        }}>
          {ev.severity}
        </span>

        {/* Source badge */}
        <span style={{
          fontSize: 8, color: srcColor, background: srcColor + "12",
          border: `1px solid ${srcColor}25`, padding: "0 4px", borderRadius: 3,
          whiteSpace: "nowrap", flexShrink: 0,
        }}>
          {ev.source}
        </span>

        {/* Description */}
        <span style={{ fontSize: 10, color: textColor, fontFamily: "monospace", lineHeight: 1.4, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {ev.description}
        </span>

        {/* Expand indicator */}
        {hasDetail && (
          <span style={{ fontSize: 9, color: muted, flexShrink: 0, marginLeft: 4 }}>
            {expanded ? "▲" : "▼"}
          </span>
        )}
      </div>

      {/* Expanded detail */}
      {expanded && hasDetail && (
        <div style={{
          margin: "0 10px 6px 72px", padding: "6px 10px", borderRadius: 5,
          background: isDark ? "rgba(5,11,20,0.8)" : "rgba(230,240,250,0.9)",
          border: `1px solid ${isDark ? "#12344d" : "#c8d8e8"}`,
          display: "flex", flexWrap: "wrap", gap: "4px 14px",
        }}>
          {ev.detail && (
            <span style={{ fontSize: 9, color: isDark ? "#7dd3fc" : "#1a4a6e", fontFamily: "monospace", width: "100%", marginBottom: 2 }}>
              {ev.detail}
            </span>
          )}
          {ev.lat != null && (
            <_KV k="lat/lon" v={`${ev.lat?.toFixed(5)}, ${ev.lon?.toFixed(5)}`} isDark={isDark} />
          )}
          {ev.speed_kmh != null && (
            <_KV k="speed" v={`${ev.speed_kmh.toFixed(0)} km/h`} isDark={isDark} />
          )}
          {ev.altitude != null && (
            <_KV k="alt" v={`${ev.altitude.toFixed(0)} m`} isDark={isDark} />
          )}
          {ev.distance_m != null && (
            <_KV k="dist" v={`${(ev.distance_m / 1000).toFixed(2)} km`} isDark={isDark} />
          )}
          {ev.drone_type && (
            <_KV k="type" v={ev.drone_type} isDark={isDark} />
          )}
          {ev.metadata && Object.entries(ev.metadata).map(([k, v]) => (
            <_KV key={k} k={k} v={String(v)} isDark={isDark} />
          ))}
        </div>
      )}
    </div>
  );
});

function _KV({ k, v, isDark }: { k: string; v: string; isDark: boolean }) {
  return (
    <span style={{ fontSize: 9, fontFamily: "monospace", color: isDark ? "#5a7a94" : "#4a657a" }}>
      <span style={{ color: isDark ? "#7dd3fc" : "#1a4a6e" }}>{k}</span>
      {": "}
      <span style={{ color: isDark ? "#d0e8f8" : "#0b1e2d" }}>{v}</span>
    </span>
  );
}

export default EventRow;
