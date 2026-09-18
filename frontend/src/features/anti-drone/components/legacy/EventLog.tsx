import React, { useState, useMemo } from "react";
import type { EventLog as EventLogEntry } from "../../useAntiDroneData";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", muted: "var(--ad-text-muted)" };

const TYPE_META: Record<string, { color: string; icon: string }> = {
  DETECTION: { color: "#00e5ff", icon: "D" },
  LOCK:      { color: "#ef4444", icon: "L" },
  JAMMER:    { color: "#fbbf24", icon: "J" },
  ALERT:     { color: "#f97316", icon: "A" },
  CLEAR:     { color: "#4ade80", icon: "C" },
  THREAT:    { color: "#a78bfa", icon: "T" },
  FUSION:    { color: "#f472b6", icon: "F" },
};

const SOURCE_COLOR: Record<string, string> = {
  RF: "#fbbf24", RADAR: "#00e5ff", CCTV: "#4ade80",
  FUSION: "#f472b6", JAMMER: "#ef4444", TRACKING: "#60a5fa", SYSTEM: "#8ba3c0",
};

const ALL_TYPES = ["ALL", "DETECTION", "LOCK", "JAMMER", "ALERT", "CLEAR", "THREAT", "FUSION"];

interface Props { logs: EventLogEntry[] }

export default function EventLog({ logs }: Props) {
  const [filter, setFilter] = useState("ALL");
  const [expanded, setExpanded] = useState<string | null>(null);

  const filtered = useMemo(() =>
    filter === "ALL" ? logs : logs.filter((l) => l.type === filter),
    [logs, filter]
  );

  const criticalCount = logs.filter((l) => l.type === "LOCK" || l.type === "FUSION").length;

  return (
    <div style={{ background: C.bg, border: "1px solid " + C.border, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      {/* Header */}
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#a78bfa", boxShadow: "0 0 6px #a78bfa" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>EVENT LOG</span>
        <span style={{ fontSize: 9, color: C.muted }}>{filtered.length}/{logs.length}</span>
        {criticalCount > 0 && (
          <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", padding: "1px 6px", borderRadius: 4 }}>
            {criticalCount} CRITICAL
          </span>
        )}
      </div>

      {/* Filter bar */}
      <div style={{ padding: "4px 10px", borderBottom: "1px solid " + C.border, display: "flex", gap: 4, flexWrap: "wrap", flexShrink: 0 }}>
        {ALL_TYPES.map((t) => {
          const meta = TYPE_META[t];
          const isActive = filter === t;
          const color = meta?.color ?? C.muted;
          return (
            <button key={t} onClick={() => setFilter(t)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer", border: "1px solid " + (isActive ? color : C.border), background: isActive ? color + "18" : "transparent", color: isActive ? color : C.muted }}>
              {t === "ALL" ? "ALL" : (meta?.icon ?? t[0]) + " " + t}
            </button>
          );
        })}
      </div>

      {/* Log entries */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {filtered.length === 0 && (
          <div style={{ padding: 16, textAlign: "center", color: C.muted, fontSize: 11 }}>No events</div>
        )}
        {filtered.map((log) => {
          const meta  = TYPE_META[log.type] ?? { color: C.muted, icon: "?" };
          const sc    = log.source ? (SOURCE_COLOR[log.source] ?? C.muted) : null;
          const isExp = expanded === log.id;
          return (
            <div
              key={log.id}
              onClick={() => setExpanded(isExp ? null : log.id)}
              style={{ padding: "5px 12px", borderBottom: "1px solid rgba(14,42,69,0.4)", cursor: log.metadata ? "pointer" : "default", background: isExp ? "rgba(11,26,46,0.6)" : "transparent", transition: "background 0.1s" }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 7 }}>
                {/* Time */}
                <span style={{ fontSize: 9, color: C.muted, whiteSpace: "nowrap", marginTop: 1, fontFamily: "monospace", flexShrink: 0 }}>{log.time}</span>

                {/* Type badge */}
                <span style={{ fontSize: 9, fontWeight: 700, color: meta.color, background: meta.color + "18", border: "1px solid " + meta.color + "30", padding: "0 5px", borderRadius: 3, whiteSpace: "nowrap", flexShrink: 0 }}>{log.type}</span>

                {/* Source badge */}
                {log.source && sc && (
                  <span style={{ fontSize: 8, fontWeight: 600, color: sc, background: sc + "12", border: "1px solid " + sc + "25", padding: "0 4px", borderRadius: 3, whiteSpace: "nowrap", flexShrink: 0 }}>{log.source}</span>
                )}

                {/* Message */}
                <span style={{ fontSize: 11, color: "var(--ad-text)", fontFamily: "'Inter', system-ui", lineHeight: 1.4 }}>{log.message}</span>

                {/* Expand indicator */}
                {log.metadata && (
                  <span style={{ marginLeft: "auto", fontSize: 9, color: C.muted, flexShrink: 0 }}>{isExp ? "^" : "v"}</span>
                )}
              </div>

              {/* Expanded metadata */}
              {isExp && log.metadata && (
                <div style={{ marginTop: 5, marginLeft: 60, padding: "5px 8px", borderRadius: 5, background: "rgba(11,26,46,0.8)", border: "1px solid " + C.border, display: "flex", flexWrap: "wrap", gap: "3px 12px" }}>
                  {Object.entries(log.metadata).map(([k, v]) => (
                    <span key={k} style={{ fontSize: 9, color: C.muted, fontFamily: "monospace" }}>
                      <span style={{ color: "#7dd3fc" }}>{k}</span>: <span style={{ color: "#d0e8f8" }}>{String(v)}</span>
                    </span>
                  ))}
                  {log.targetId && (
                    <span style={{ fontSize: 9, color: C.muted, fontFamily: "monospace" }}>
                      <span style={{ color: "#7dd3fc" }}>target</span>: <span style={{ color: "#ef4444" }}>{log.targetId}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

