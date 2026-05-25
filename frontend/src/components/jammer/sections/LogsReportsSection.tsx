/**
 * LogsReportsSection.tsx
 * Military EW logs & reports — event log, RF log, threat log,
 * operator activity, mission timeline, PDF/CSV export.
 */
import React, { useState, useMemo } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";

type LogType = "EVENT" | "RF" | "THREAT" | "JAMMER" | "OPERATOR" | "HARDWARE" | "ALERT";
type Severity = "INFO" | "WARNING" | "ERROR" | "CRITICAL";

interface LogEntry {
  id: number; time: string; type: LogType; severity: Severity;
  message: string; operator?: string; freq?: string; threat?: string;
}

let _lid = 1;
function mkLog(type: LogType, severity: Severity, message: string, extra?: Partial<LogEntry>): LogEntry {
  return { id: _lid++, time: new Date().toLocaleTimeString("en-GB", { hour12: false }), type, severity, message, ...extra };
}

const MOCK_LOGS: LogEntry[] = [
  mkLog("THREAT",   "CRITICAL", "CRITICAL THREAT DETECTED — FPV DRONE TGT-001 at 5.8GHz",    { operator: "OPR-001", freq: "5.8 GHz", threat: "TGT-001" }),
  mkLog("JAMMER",   "WARNING",  "WIDE BAND JAM ACTIVATED — Power 75%",                         { operator: "OPR-001" }),
  mkLog("RF",       "WARNING",  "Hostile RF detected at 433.9 MHz — FSK modulation",           { freq: "433.9 MHz" }),
  mkLog("OPERATOR", "INFO",     "Operator OPR-001 logged in — Clearance: SECRET",              { operator: "OPR-001" }),
  mkLog("EVENT",    "INFO",     "System startup complete — All modules operational",            {}),
  mkLog("THREAT",   "ERROR",    "THREAT LOCK FAILED — TGT-002 evaded tracking",               { threat: "TGT-002" }),
  mkLog("HARDWARE", "WARNING",  "DSP Processor temperature HIGH — 67.3°C",                    {}),
  mkLog("JAMMER",   "INFO",     "SMART JAM mode activated — Adaptive targeting enabled",       { operator: "OPR-001" }),
  mkLog("RF",       "INFO",     "GPS L1 signal nominal — -130 dBm",                           { freq: "1.575 GHz" }),
  mkLog("ALERT",    "CRITICAL", "RESTRICTED ZONE BREACH — Drone within 500m perimeter",       { threat: "TGT-001" }),
  mkLog("OPERATOR", "INFO",     "Frequency band X-Band updated — Power 95%",                  { operator: "OPR-001" }),
  mkLog("EVENT",    "INFO",     "Radar sweep completed — 4 active tracks",                    {}),
  mkLog("JAMMER",   "WARNING",  "EMERGENCY STOP triggered — All emissions halted",            { operator: "OPR-001" }),
  mkLog("RF",       "ERROR",    "Signal classification failed — Unknown protocol at 3.5 GHz", { freq: "3.5 GHz" }),
  mkLog("HARDWARE", "INFO",     "Cooling system nominal — 38.5°C",                            {}),
  mkLog("THREAT",   "WARNING",  "New threat detected — QUAD DRONE TGT-002 at 2.4GHz",        { freq: "2.4 GHz", threat: "TGT-002" }),
  mkLog("OPERATOR", "INFO",     "Configuration saved — Network settings updated",             { operator: "OPR-001" }),
  mkLog("EVENT",    "INFO",     "Mission timer started — T+00:00:00",                         {}),
  mkLog("ALERT",    "WARNING",  "Power output fluctuation — 68% ± 8%",                       {}),
  mkLog("JAMMER",   "INFO",     "Default configuration restored",                             { operator: "OPR-001" }),
];

function Panel({ children, title, accent, style }: {
  children: React.ReactNode; title: string; accent?: string; style?: React.CSSProperties;
}) {
  const { t } = useJammerTheme();
  const a = accent ?? t.accent;
  return (
    <div style={{ background: t.panel, border: `1px solid ${t.border}`, borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, boxShadow: t.cardShadow, ...style }}>
      <div style={{ fontSize: 9, color: a, letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800 }}>{title}</div>
      <div style={{ height: 1, background: `linear-gradient(90deg,transparent,${a}40,transparent)` }} />
      {children}
    </div>
  );
}

export default function LogsReportsSection() {
  const { t } = useJammerTheme();
  const [typeFilter,  setTypeFilter]  = useState<LogType | "ALL">("ALL");
  const [sevFilter,   setSevFilter]   = useState<Severity | "ALL">("ALL");
  const [search,      setSearch]      = useState("");
  const [exported,    setExported]    = useState(false);

  const SEV_C: Record<Severity, string> = {
    INFO: t.accent, WARNING: t.orange, ERROR: t.red, CRITICAL: "#ff00ff",
  };
  const TYPE_C: Record<LogType, string> = {
    EVENT: t.accent, RF: "#a78bfa", THREAT: t.red, JAMMER: t.orange,
    OPERATOR: t.green, HARDWARE: "#f59e0b", ALERT: "#ff00ff",
  };

  const filtered = useMemo(() => MOCK_LOGS.filter(l => {
    if (typeFilter !== "ALL" && l.type !== typeFilter) return false;
    if (sevFilter  !== "ALL" && l.severity !== sevFilter) return false;
    if (search && !l.message.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [typeFilter, sevFilter, search]);

  const handleExport = (fmt: "PDF" | "CSV") => {
    setExported(true);
    setTimeout(() => setExported(false), 2000);
    // In production: call backend /api/v1/jammer/reports/export
    console.log(`[EXPORT] ${fmt} — ${filtered.length} entries`);
  };

  // Stats
  const critCount = MOCK_LOGS.filter(l => l.severity === "CRITICAL").length;
  const errCount  = MOCK_LOGS.filter(l => l.severity === "ERROR").length;
  const warnCount = MOCK_LOGS.filter(l => l.severity === "WARNING").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>

      {/* Stats row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
        {[
          { label: "TOTAL EVENTS", value: MOCK_LOGS.length, color: t.accent },
          { label: "CRITICAL",     value: critCount,         color: "#ff00ff" },
          { label: "ERRORS",       value: errCount,          color: t.red     },
          { label: "WARNINGS",     value: warnCount,         color: t.orange  },
          { label: "INFO",         value: MOCK_LOGS.length - critCount - errCount - warnCount, color: t.green },
        ].map(({ label, value, color }) => (
          <div key={label} style={{
            background: t.panel, border: `1px solid ${color}30`,
            borderRadius: 8, padding: "8px 12px", textAlign: "center",
            boxShadow: t.cardShadow,
          }}>
            <div style={{ fontSize: 20, fontWeight: 900, color, lineHeight: 1, textShadow: `0 0 10px ${color}40` }}>{value}</div>
            <div style={{ fontSize: 7, color: t.muted, letterSpacing: "1px", marginTop: 3 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Filters + Export */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {/* Type filter */}
        <div style={{ display: "flex", gap: 3 }}>
          {(["ALL","EVENT","RF","THREAT","JAMMER","OPERATOR","HARDWARE","ALERT"] as const).map(f => (
            <button key={f} onClick={() => setTypeFilter(f)} style={{
              padding: "4px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
              border: `1px solid ${typeFilter === f ? (f === "ALL" ? t.accent : TYPE_C[f as LogType] ?? t.accent) + "80" : t.darkBorder}`,
              background: typeFilter === f ? `${(f === "ALL" ? t.accent : TYPE_C[f as LogType] ?? t.accent)}20` : "transparent",
              color: typeFilter === f ? (f === "ALL" ? t.accent : TYPE_C[f as LogType] ?? t.accent) : t.muted,
              cursor: "pointer",
            }}>{f}</button>
          ))}
        </div>

        {/* Severity filter */}
        <div style={{ display: "flex", gap: 3 }}>
          {(["ALL","INFO","WARNING","ERROR","CRITICAL"] as const).map(f => (
            <button key={f} onClick={() => setSevFilter(f)} style={{
              padding: "4px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
              border: `1px solid ${sevFilter === f ? (f === "ALL" ? t.accent : SEV_C[f as Severity] ?? t.accent) + "80" : t.darkBorder}`,
              background: sevFilter === f ? `${(f === "ALL" ? t.accent : SEV_C[f as Severity] ?? t.accent)}20` : "transparent",
              color: sevFilter === f ? (f === "ALL" ? t.accent : SEV_C[f as Severity] ?? t.accent) : t.muted,
              cursor: "pointer",
            }}>{f}</button>
          ))}
        </div>

        {/* Search */}
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search logs..."
          style={{
            background: `${t.accent}08`, border: `1px solid ${t.border}`,
            borderRadius: 5, padding: "4px 10px", color: t.text, fontSize: 9,
            outline: "none", width: 160,
          }}
        />

        <div style={{ flex: 1 }} />

        {/* Export */}
        <button onClick={() => handleExport("PDF")} style={{
          padding: "5px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700,
          border: `1px solid ${t.red}50`, background: `${t.red}10`, color: t.red, cursor: "pointer",
        }}>📄 PDF REPORT</button>
        <button onClick={() => handleExport("CSV")} style={{
          padding: "5px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700,
          border: `1px solid ${t.green}50`, background: `${t.green}10`, color: t.green, cursor: "pointer",
        }}>📊 CSV EXPORT</button>
        {exported && <span style={{ fontSize: 9, color: t.green, fontWeight: 700 }}>✓ EXPORTED</span>}
      </div>

      {/* Log table */}
      <Panel title={`Event Log — ${filtered.length} entries`} accent={t.accent} style={{ flex: 1 }}>
        <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: 400 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9 }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr style={{ background: t.panel }}>
                {["#","TIME","TYPE","SEVERITY","MESSAGE","OPERATOR","FREQ","THREAT"].map(h => (
                  <th key={h} style={{ padding: "5px 8px", textAlign: "left", color: t.muted, fontWeight: 700, letterSpacing: "0.5px", borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((l, i) => {
                const sc = SEV_C[l.severity];
                const tc = TYPE_C[l.type];
                return (
                  <tr key={l.id} style={{ background: l.severity === "CRITICAL" ? "#ff00ff08" : l.severity === "ERROR" ? `${t.red}06` : i % 2 === 0 ? `${t.accent}03` : "transparent" }}>
                    <td style={{ padding: "4px 8px", color: t.muted, fontFamily: "monospace", fontSize: 8 }}>{l.id}</td>
                    <td style={{ padding: "4px 8px", color: t.muted, fontFamily: "monospace", whiteSpace: "nowrap" }}>{l.time}</td>
                    <td style={{ padding: "4px 8px" }}>
                      <span style={{ fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3, color: tc, background: `${tc}18`, border: `1px solid ${tc}30` }}>{l.type}</span>
                    </td>
                    <td style={{ padding: "4px 8px" }}>
                      <span style={{ fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3, color: sc, background: `${sc}18`, border: `1px solid ${sc}30` }}>{l.severity}</span>
                    </td>
                    <td style={{ padding: "4px 8px", color: t.text, maxWidth: 300 }}>{l.message}</td>
                    <td style={{ padding: "4px 8px", color: t.green, fontFamily: "monospace", fontSize: 8 }}>{l.operator ?? "—"}</td>
                    <td style={{ padding: "4px 8px", color: "#a78bfa", fontFamily: "monospace", fontSize: 8 }}>{l.freq ?? "—"}</td>
                    <td style={{ padding: "4px 8px", color: t.red, fontFamily: "monospace", fontSize: 8 }}>{l.threat ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Mission Timeline */}
      <Panel title="Mission Timeline" accent={t.orange}>
        <div style={{ display: "flex", flexDirection: "column", gap: 0, position: "relative" }}>
          {/* Vertical line */}
          <div style={{ position: "absolute", left: 60, top: 0, bottom: 0, width: 1, background: `${t.accent}30` }} />
          {MOCK_LOGS.filter(l => l.severity !== "INFO").slice(0, 8).map((l, i) => {
            const col = SEV_C[l.severity];
            return (
              <div key={l.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "6px 0", position: "relative" }}>
                <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace", minWidth: 55, textAlign: "right", paddingTop: 2 }}>{l.time}</span>
                {/* Dot */}
                <div style={{
                  width: 10, height: 10, borderRadius: "50%", background: col,
                  border: `2px solid ${t.panel}`, boxShadow: `0 0 6px ${col}`,
                  flexShrink: 0, marginTop: 2, zIndex: 1,
                }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 9, color: t.text, fontWeight: 500 }}>{l.message}</div>
                  <div style={{ fontSize: 7, color: t.muted, marginTop: 1 }}>{l.type} · {l.severity}</div>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
