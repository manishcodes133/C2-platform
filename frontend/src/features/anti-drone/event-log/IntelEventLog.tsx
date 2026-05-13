/**
 * IntelEventLog — Military-grade real-time intelligence event console.
 *
 * Data sources:
 *   Demo: EventLog[] from useAntiDroneData (simulation)
 *   Live: WebSocket /anti-drone/ws/fusion → radar_event, radar_track, rf_update
 *
 * Features:
 *   - Severity filter (ALL / CRITICAL / HIGH / MEDIUM / LOW)
 *   - Event type filter (NEW_TRACK, ANOMALY, CRITICAL, LOCK, RF_DETECTION, ...)
 *   - Track ID search
 *   - Sort: latest first / oldest first
 *   - Pause feed (freeze display while events still accumulate)
 *   - Auto-scroll to top on new events
 *   - Fade-in animation for new rows
 *   - Blinking border for CRITICAL rows
 *   - Expand row for full detail (lat/lon, speed, altitude, distance)
 *   - Click row → focus target on map (via onFocusTarget callback)
 *   - KPI bar: total / critical / high / anomalies
 *   - Export to CSV
 *   - Dark/light theme aware
 */
import React, { useCallback, useMemo, useState } from "react";
import type { EventLog as DemoLog } from "../useAntiDroneData";
import { useEventSocket, type UnifiedEvent } from "./useEventSocket";
import FilterBar, { type FilterState } from "./FilterBar";
import EventTable from "./EventTable";

interface Props {
  demoLogs:      DemoLog[];
  isLive:        boolean;
  isDark:        boolean;
  onFocusTarget: (trackId: string) => void;
}

const DEFAULT_FILTERS: FilterState = {
  severity:  "ALL",
  eventType: "ALL",
  trackId:   "",
  sortDesc:  true,
  pauseFeed: false,
};

// ── CSS injection ─────────────────────────────────────────────────────────────
let _cssInjected = false;
function injectCSS() {
  if (_cssInjected || typeof document === "undefined") return;
  _cssInjected = true;
  const s = document.createElement("style");
  s.textContent = `
    @keyframes evFadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    @keyframes evBlink {
      0%,100% { opacity: 1; }
      50%      { opacity: 0.35; }
    }
  `;
  document.head.appendChild(s);
}

// ── Severity ordering ─────────────────────────────────────────────────────────
const SEV_ORDER: Record<string, number> = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };

export default function IntelEventLog({ demoLogs, isLive, isDark, onFocusTarget }: Props) {
  injectCSS();

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [frozenEvents, setFrozenEvents] = useState<UnifiedEvent[] | null>(null);

  const { events: liveEvents } = useEventSocket(demoLogs, isLive);

  // Pause: freeze display snapshot
  const handleFilterChange = useCallback((f: FilterState) => {
    if (f.pauseFeed && !filters.pauseFeed) {
      // Just paused — snapshot current events
      setFrozenEvents(liveEvents);
    } else if (!f.pauseFeed && filters.pauseFeed) {
      // Resumed
      setFrozenEvents(null);
    }
    setFilters(f);
  }, [filters.pauseFeed, liveEvents]);

  const sourceEvents = filters.pauseFeed && frozenEvents ? frozenEvents : liveEvents;

  // ── Filter + sort ─────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let result = sourceEvents;

    if (filters.severity !== "ALL") {
      result = result.filter((e: UnifiedEvent) => e.severity === filters.severity);
    }
    if (filters.eventType !== "ALL") {
      result = result.filter((e: UnifiedEvent) => e.event_type === filters.eventType);
    }
    if (filters.trackId.trim()) {
      const q = filters.trackId.trim().toLowerCase();
      result = result.filter((e: UnifiedEvent) => e.track_id.toLowerCase().includes(q));
    }

    // Sort
    result = [...result].sort((a: UnifiedEvent, b: UnifiedEvent) =>
      filters.sortDesc ? b.timestamp - a.timestamp : a.timestamp - b.timestamp
    );

    return result;
  }, [sourceEvents, filters]);

  // ── KPI stats ─────────────────────────────────────────────────────────────
  const stats = useMemo(() => ({
    total:     sourceEvents.length,
    critical:  sourceEvents.filter((e: UnifiedEvent) => e.severity === "CRITICAL").length,
    high:      sourceEvents.filter((e: UnifiedEvent) => e.severity === "HIGH").length,
    anomalies: sourceEvents.filter((e: UnifiedEvent) => e.event_type === "ANOMALY").length,
    newTracks: sourceEvents.filter((e: UnifiedEvent) => e.event_type === "NEW_TRACK").length,
    lost:      sourceEvents.filter((e: UnifiedEvent) => e.event_type === "LOST_TRACK").length,
  }), [sourceEvents]);

  // ── CSV export ────────────────────────────────────────────────────────────
  const exportCSV = useCallback(() => {
    const header = "Time,Event,TrackID,Severity,Source,Description";
    const rows = filtered.map((e: UnifiedEvent) =>
      [e.time, e.event_type, e.track_id, e.severity, e.source, `"${e.description.replace(/"/g, "'")}"`].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement("a");
    a.href = url; a.download = `intel_events_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  }, [filtered]);

  // ── Theme ─────────────────────────────────────────────────────────────────
  const bg     = "var(--ad-panel)";
  const border = "var(--ad-border)";
  const muted  = "var(--ad-text-muted)";
  const text   = "var(--ad-text)";
  const accent = "var(--ad-accent)";
  const panelAlt = "var(--ad-panel-alt)";

  const hasCritical = stats.critical > 0;

  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{
        padding: "8px 14px", borderBottom: `1px solid ${border}`,
        background: panelAlt,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap",
      }}>
        <div style={{
          width: 7, height: 7, borderRadius: "50%",
          background: hasCritical ? "#ef4444" : "#a78bfa",
          boxShadow: `0 0 6px ${hasCritical ? "#ef4444" : "#a78bfa"}`,
          animation: hasCritical ? "evBlink 0.7s ease-in-out infinite" : undefined,
        }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: text, letterSpacing: "1px" }}>
          INTEL EVENT LOG
        </span>
        {isLive && (
          <span style={{ fontSize: 8, fontWeight: 700, color: "#4ade80", background: "rgba(74,222,128,0.12)", border: "1px solid rgba(74,222,128,0.3)", padding: "1px 6px", borderRadius: 3 }}>
            LIVE
          </span>
        )}
        {filters.pauseFeed && (
          <span style={{ fontSize: 8, fontWeight: 700, color: "#fbbf24", background: "rgba(251,191,36,0.12)", border: "1px solid rgba(251,191,36,0.3)", padding: "1px 6px", borderRadius: 3 }}>
            PAUSED
          </span>
        )}

        {/* KPI bar */}
        <div style={{ display: "flex", gap: 12, marginLeft: "auto" }}>
          {[
            { label: "TOTAL",     value: stats.total,     color: accent },
            { label: "CRITICAL",  value: stats.critical,  color: "#ef4444" },
            { label: "HIGH",      value: stats.high,      color: "#f97316" },
            { label: "ANOMALIES", value: stats.anomalies, color: "#f97316" },
            { label: "NEW",       value: stats.newTracks, color: "#00e5ff" },
            { label: "LOST",      value: stats.lost,      color: "#8ba3c0" },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 7, color: muted, marginTop: 1, letterSpacing: "0.3px" }}>{label}</div>
            </div>
          ))}
        </div>

        <button onClick={exportCSV} style={{
          padding: "3px 10px", borderRadius: 5, fontSize: 8, fontWeight: 700, cursor: "pointer",
          border: "1px solid rgba(0,229,255,0.3)", background: "rgba(0,229,255,0.08)", color: accent,
        }}>CSV</button>
      </div>

      {/* ── Filter bar ─────────────────────────────────────────────────── */}
      <FilterBar
        filters={filters}
        onChange={handleFilterChange}
        total={sourceEvents.length}
        shown={filtered.length}
        isDark={isDark}
      />

      {/* ── Event table ────────────────────────────────────────────────── */}
      <EventTable
        events={filtered}
        isDark={isDark}
        onFocus={onFocusTarget}
      />
    </div>
  );
}
