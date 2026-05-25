/**
 * MilitaryTimelinePanel.tsx
 * EW Mission Timeline — scrollable, filterable, severity color coded.
 * Real-time event stream with mission clock.
 */
import React, { useState, useEffect, useRef } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";

type EventSeverity = "INFO" | "WARNING" | "ERROR" | "CRITICAL";
type EventType = "THREAT" | "JAMMER" | "SYSTEM" | "OPERATOR" | "RF" | "ALERT";

interface TimelineEvent {
  id: number;
  time: string;
  missionTime: string;
  type: EventType;
  severity: EventSeverity;
  title: string;
  detail: string;
}

let _eid = 1;
let _missionSec = 0;

function fmtMission(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `T+${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
}

function mkEvent(type: EventType, severity: EventSeverity, title: string, detail: string): TimelineEvent {
  return {
    id: _eid++,
    time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
    missionTime: fmtMission(_missionSec),
    type, severity, title, detail,
  };
}

const INITIAL_EVENTS: TimelineEvent[] = [
  { id: _eid++, time: "08:00:00", missionTime: "T+00:00:00", type: "SYSTEM",   severity: "INFO",     title: "MISSION START",          detail: "EW system initialized — all modules online" },
  { id: _eid++, time: "08:00:12", missionTime: "T+00:00:12", type: "SYSTEM",   severity: "INFO",     title: "CALIBRATION COMPLETE",   detail: "RF calibration successful — baseline established" },
  { id: _eid++, time: "08:02:34", missionTime: "T+00:02:34", type: "RF",       severity: "WARNING",  title: "RF ANOMALY DETECTED",    detail: "Unidentified signal at 2.4 GHz — monitoring" },
  { id: _eid++, time: "08:03:11", missionTime: "T+00:03:11", type: "THREAT",   severity: "ERROR",    title: "THREAT DETECTED",        detail: "DJI Mavic 3 — TGT-001 — AZ 047° — 450m" },
  { id: _eid++, time: "08:03:18", missionTime: "T+00:03:18", type: "JAMMER",   severity: "WARNING",  title: "SMART JAM ACTIVATED",    detail: "Targeting 2.4 GHz + 5.8 GHz — power 85%" },
  { id: _eid++, time: "08:03:45", missionTime: "T+00:03:45", type: "THREAT",   severity: "CRITICAL", title: "TARGET LOCKED",          detail: "TGT-001 locked — engagement authorized" },
  { id: _eid++, time: "08:04:02", missionTime: "T+00:04:02", type: "JAMMER",   severity: "INFO",     title: "JAMMING EFFECTIVE",      detail: "Signal suppression 94% — drone control lost" },
  { id: _eid++, time: "08:04:30", missionTime: "T+00:04:30", type: "ALERT",    severity: "WARNING",  title: "SECOND THREAT",          detail: "TGT-002 detected — QUAD DRONE — AZ 215°" },
  { id: _eid++, time: "08:05:00", missionTime: "T+00:05:00", type: "OPERATOR", severity: "INFO",     title: "OPERATOR ACTION",        detail: "OPR-001 activated barrage jam on UHF band" },
  { id: _eid++, time: "08:05:22", missionTime: "T+00:05:22", type: "THREAT",   severity: "INFO",     title: "THREAT NEUTRALIZED",     detail: "TGT-001 signal lost — drone grounded" },
  { id: _eid++, time: "08:06:10", missionTime: "T+00:06:10", type: "RF",       severity: "WARNING",  title: "FREQ HOP DETECTED",      detail: "TGT-002 switching frequencies — adaptive response" },
  { id: _eid++, time: "08:06:45", missionTime: "T+00:06:45", type: "SYSTEM",   severity: "WARNING",  title: "THERMAL WARNING",        detail: "Power amplifier temp 67°C — monitoring" },
  { id: _eid++, time: "08:07:30", missionTime: "T+00:07:30", type: "THREAT",   severity: "CRITICAL", title: "SWARM ALERT",            detail: "3 additional drones detected — swarm pattern" },
  { id: _eid++, time: "08:08:00", missionTime: "T+00:08:00", type: "JAMMER",   severity: "ERROR",    title: "BARRAGE JAM ACTIVE",     detail: "Full spectrum barrage — all bands 100%" },
];

const SEV_COLOR: Record<EventSeverity, string> = {
  INFO: "#00d5ff", WARNING: "#ff8a00", ERROR: "#ff3b3b", CRITICAL: "#ff00ff",
};
const TYPE_COLOR: Record<EventType, string> = {
  THREAT: "#ff3b3b", JAMMER: "#ff8a00", SYSTEM: "#00d5ff",
  OPERATOR: "#00ff88", RF: "#a78bfa", ALERT: "#ff00ff",
};

const AUTO_EVENTS: Array<[EventType, EventSeverity, string, string]> = [
  ["THREAT",   "WARNING",  "NEW CONTACT",       "Unidentified aerial contact detected"],
  ["JAMMER",   "INFO",     "JAM PULSE",         "Pulse jamming burst transmitted"],
  ["RF",       "INFO",     "SPECTRUM CLEAR",    "No hostile signals in monitored bands"],
  ["SYSTEM",   "INFO",     "TELEMETRY OK",      "All telemetry streams nominal"],
  ["OPERATOR", "INFO",     "BAND ADJUSTED",     "Frequency band power updated by operator"],
  ["ALERT",    "WARNING",  "PERIMETER ALERT",   "Motion detected in restricted zone"],
];

export default function MilitaryTimelinePanel() {
  const { t } = useJammerTheme();
  const [events, setEvents] = useState<TimelineEvent[]>(INITIAL_EVENTS);
  const [filter, setFilter] = useState<EventSeverity | "ALL">("ALL");
  const [typeFilter, setTypeFilter] = useState<EventType | "ALL">("ALL");
  const [missionSec, setMissionSec] = useState(480); // 8 minutes in
  const listRef = useRef<HTMLDivElement>(null);

  // Mission clock
  useEffect(() => {
    const id = setInterval(() => {
      setMissionSec(s => s + 1);
      _missionSec = missionSec + 1;
    }, 1000);
    return () => clearInterval(id);
  }, [missionSec]);

  // Auto-generate events
  useEffect(() => {
    const id = setInterval(() => {
      if (Math.random() < 0.3) {
        const [type, sev, title, detail] = AUTO_EVENTS[Math.floor(Math.random() * AUTO_EVENTS.length)];
        setEvents(prev => [mkEvent(type, sev, title, detail), ...prev].slice(0, 100));
      }
    }, 3000);
    return () => clearInterval(id);
  }, []);

  const filtered = events.filter(e => {
    if (filter !== "ALL" && e.severity !== filter) return false;
    if (typeFilter !== "ALL" && e.type !== typeFilter) return false;
    return true;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`@keyframes tl-blink{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.orange}06`,
      }}>
        <span style={{ fontSize: 10, color: t.orange, fontWeight: 800, letterSpacing: "2px" }}>⏱ MISSION TIMELINE</span>
        <div style={{ flex: 1 }} />
        <div style={{
          padding: "3px 10px", borderRadius: 4,
          background: `${t.green}15`, border: `1px solid ${t.green}30`,
          fontFamily: "monospace", fontSize: 11, color: t.green, fontWeight: 700,
        }}>{fmtMission(missionSec)}</div>
      </div>

      {/* Filters */}
      <div style={{
        padding: "5px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", gap: 4, flexShrink: 0, flexWrap: "wrap",
      }}>
        {(["ALL", "INFO", "WARNING", "ERROR", "CRITICAL"] as const).map(f => {
          const c = f === "ALL" ? t.accent : SEV_COLOR[f as EventSeverity];
          return (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: "2px 7px", borderRadius: 3, fontSize: 7, fontWeight: 700,
              border: `1px solid ${filter === f ? c + "70" : t.darkBorder}`,
              background: filter === f ? `${c}20` : "transparent",
              color: filter === f ? c : t.muted, cursor: "pointer",
            }}>{f}</button>
          );
        })}
        <div style={{ width: 1, height: 14, background: t.border, alignSelf: "center" }} />
        {(["ALL", "THREAT", "JAMMER", "RF", "SYSTEM", "OPERATOR", "ALERT"] as const).map(f => {
          const c = f === "ALL" ? t.accent : TYPE_COLOR[f as EventType];
          return (
            <button key={f} onClick={() => setTypeFilter(f)} style={{
              padding: "2px 7px", borderRadius: 3, fontSize: 7, fontWeight: 700,
              border: `1px solid ${typeFilter === f ? c + "70" : t.darkBorder}`,
              background: typeFilter === f ? `${c}20` : "transparent",
              color: typeFilter === f ? c : t.muted, cursor: "pointer",
            }}>{f}</button>
          );
        })}
      </div>

      {/* Timeline */}
      <div ref={listRef} style={{ flex: 1, overflowY: "auto", position: "relative" }}>
        {/* Vertical line */}
        <div style={{
          position: "absolute", left: 72, top: 0, bottom: 0, width: 1,
          background: `${t.accent}20`, pointerEvents: "none",
        }} />

        {filtered.map((ev, i) => {
          const sc = SEV_COLOR[ev.severity];
          const tc = TYPE_COLOR[ev.type];
          const isCrit = ev.severity === "CRITICAL";
          return (
            <div key={ev.id} style={{
              display: "flex", gap: 0, padding: "6px 10px 6px 0",
              background: isCrit ? "#ff00ff06" : ev.severity === "ERROR" ? `${t.red}04` : "transparent",
              borderBottom: `1px solid ${t.darkBorder}`,
              animation: i === 0 ? "tl-blink 0.5s 2" : "none",
            }}>
              {/* Time column */}
              <div style={{ width: 72, flexShrink: 0, paddingLeft: 10, paddingTop: 2 }}>
                <div style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>{ev.time}</div>
                <div style={{ fontSize: 7, color: `${t.accent}60`, fontFamily: "monospace" }}>{ev.missionTime}</div>
              </div>

              {/* Dot */}
              <div style={{ width: 20, flexShrink: 0, display: "flex", justifyContent: "center", paddingTop: 4 }}>
                <div style={{
                  width: 10, height: 10, borderRadius: "50%",
                  background: sc, border: `2px solid ${t.panel}`,
                  boxShadow: `0 0 6px ${sc}`,
                  zIndex: 1,
                }} />
              </div>

              {/* Content */}
              <div style={{ flex: 1, paddingLeft: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                  <span style={{ fontSize: 9, fontWeight: 800, color: sc }}>{ev.title}</span>
                  <span style={{
                    fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                    color: tc, background: `${tc}15`, border: `1px solid ${tc}25`,
                  }}>{ev.type}</span>
                  <span style={{
                    fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                    color: sc, background: `${sc}12`,
                  }}>{ev.severity}</span>
                </div>
                <div style={{ fontSize: 8, color: t.muted }}>{ev.detail}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div style={{
        padding: "5px 10px", borderTop: `1px solid ${t.border}`,
        display: "flex", gap: 8, flexShrink: 0,
      }}>
        <span style={{ fontSize: 7, color: t.muted }}>{filtered.length} events</span>
        <div style={{ flex: 1 }} />
        {Object.entries(SEV_COLOR).map(([s, c]) => (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: c }} />
            <span style={{ fontSize: 7, color: t.muted }}>{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
