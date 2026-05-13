/**
 * FilterBar — severity + event type + track ID search + sort controls
 */
import React from "react";
import type { Severity, EventType } from "./useEventSocket";

export interface FilterState {
  severity:   Severity | "ALL";
  eventType:  EventType | "ALL";
  trackId:    string;
  sortDesc:   boolean;
  pauseFeed:  boolean;
}

interface Props {
  filters:   FilterState;
  onChange:  (f: FilterState) => void;
  total:     number;
  shown:     number;
  isDark:    boolean;
}

const SEVERITIES: (Severity | "ALL")[] = ["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"];
const SEV_COLOR: Record<string, string> = {
  ALL: "#8ba3c0", CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#fbbf24", LOW: "#4ade80",
};

const EVENT_TYPES: (EventType | "ALL")[] = [
  "ALL", "NEW_TRACK", "LOST_TRACK", "ANOMALY", "CRITICAL",
  "THREAT_CHANGE", "DETECTION", "LOCK", "JAMMER", "RF_DETECTION", "FUSION",
];
const TYPE_COLOR: Record<string, string> = {
  ALL: "#8ba3c0", NEW_TRACK: "#00e5ff", LOST_TRACK: "#8ba3c0",
  ANOMALY: "#f97316", CRITICAL: "#ef4444", THREAT_CHANGE: "#fbbf24",
  DETECTION: "#00e5ff", LOCK: "#ef4444", JAMMER: "#fbbf24",
  RF_DETECTION: "#a78bfa", FUSION: "#f472b6",
};

export default function FilterBar({ filters, onChange, total, shown, isDark }: Props) {
  const border = isDark ? "var(--ad-border)" : "#c8d8e8";
  const muted  = isDark ? "var(--ad-text-muted)" : "#4a657a";
  const bg     = isDark ? "var(--ad-panel-alt)" : "#f0f6fc";
  const text   = isDark ? "var(--ad-text)" : "#0b1e2d";
  const inputBg = isDark ? "#0b1a2e" : "#ffffff";

  const btn = (active: boolean, color: string): React.CSSProperties => ({
    padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer",
    border: `1px solid ${active ? color : border}`,
    background: active ? color + "20" : "transparent",
    color: active ? color : muted,
    whiteSpace: "nowrap" as const,
  });

  return (
    <div style={{ padding: "6px 12px", borderBottom: `1px solid ${border}`, background: bg, display: "flex", flexDirection: "column", gap: 5, flexShrink: 0 }}>
      {/* Row 1: Severity + sort + pause */}
      <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
        <span style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.5px", marginRight: 2 }}>SEV:</span>
        {SEVERITIES.map((s) => (
          <button key={s} style={btn(filters.severity === s, SEV_COLOR[s])}
            onClick={() => onChange({ ...filters, severity: s })}>
            {s}
          </button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 4 }}>
          <button style={btn(filters.sortDesc, "#00e5ff")}
            onClick={() => onChange({ ...filters, sortDesc: !filters.sortDesc })}>
            {filters.sortDesc ? "↓ LATEST" : "↑ OLDEST"}
          </button>
          <button style={btn(filters.pauseFeed, "#fbbf24")}
            onClick={() => onChange({ ...filters, pauseFeed: !filters.pauseFeed })}>
            {filters.pauseFeed ? "▶ RESUME" : "⏸ PAUSE"}
          </button>
        </div>
      </div>

      {/* Row 2: Event type + search */}
      <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
        <span style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.5px", marginRight: 2 }}>TYPE:</span>
        {EVENT_TYPES.map((t) => (
          <button key={t} style={btn(filters.eventType === t, TYPE_COLOR[t] ?? muted)}
            onClick={() => onChange({ ...filters, eventType: t })}>
            {t === "ALL" ? "ALL" : t.replace("_", " ")}
          </button>
        ))}
        <input
          value={filters.trackId}
          onChange={(e) => onChange({ ...filters, trackId: e.target.value })}
          placeholder="Track ID..."
          style={{ marginLeft: "auto", padding: "2px 8px", borderRadius: 4, border: `1px solid ${border}`, background: inputBg, color: text, fontSize: 9, width: 90, outline: "none", fontFamily: "monospace" }}
        />
        <span style={{ fontSize: 8, color: muted, whiteSpace: "nowrap" }}>{shown}/{total}</span>
      </div>
    </div>
  );
}
