/**
 * CommandQueuePanel.tsx
 * Military Command Execution Queue — timestamp, command, status,
 * operator, result, priority, execution duration.
 * Statuses: SUCCESS, FAILED, EXECUTING, WARNING.
 */
import React, { useState, useEffect, useRef } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";

type CmdStatus = "SUCCESS" | "FAILED" | "EXECUTING" | "WARNING" | "QUEUED";
type Priority = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

interface Command {
  id: number;
  timestamp: string;
  command: string;
  status: CmdStatus;
  operator: string;
  result: string;
  priority: Priority;
  duration: number | null; // ms
  category: string;
}

let _cid = 100;
function mkCmd(
  command: string, status: CmdStatus, operator: string,
  result: string, priority: Priority, duration: number | null, category: string
): Command {
  return {
    id: _cid++,
    timestamp: new Date().toLocaleTimeString("en-GB", { hour12: false }),
    command, status, operator, result, priority, duration, category,
  };
}

const INITIAL_CMDS: Command[] = [
  mkCmd("SYSTEM INIT — EW JAMMER ONLINE",          "SUCCESS",   "SYSTEM",  "All modules operational",          "CRITICAL", 1240, "SYSTEM"),
  mkCmd("WIDE BAND JAM ACTIVATE — 75%",            "SUCCESS",   "OPR-001", "Jamming active on all bands",      "HIGH",     320,  "JAMMER"),
  mkCmd("SMART JAM ENABLE — 2.4GHz + 5.8GHz",     "SUCCESS",   "OPR-001", "Adaptive targeting engaged",       "HIGH",     180,  "JAMMER"),
  mkCmd("TARGET LOCK — TGT-001",                   "SUCCESS",   "OPR-001", "Lock acquired at AZ 047°",         "CRITICAL", 95,   "TARGET"),
  mkCmd("ANTENNA AZIMUTH SET — 047°",              "SUCCESS",   "OPR-001", "Antenna repositioned",             "MEDIUM",   450,  "ANTENNA"),
  mkCmd("FREQUENCY BAND UPDATE — X-Band 95%",     "SUCCESS",   "OPR-001", "Band power updated",               "MEDIUM",   120,  "RF"),
  mkCmd("GPS JAM ENABLE — L1/L2",                  "WARNING",   "OPR-001", "GPS suppression active — caution", "HIGH",     200,  "GNSS"),
  mkCmd("EMERGENCY STOP",                          "FAILED",    "OPR-002", "Auth failed — insufficient clearance", "CRITICAL", null, "SYSTEM"),
  mkCmd("TELEMETRY STREAM RECONNECT",              "SUCCESS",   "SYSTEM",  "WS reconnected — 12ms latency",   "LOW",      890,  "TELEMETRY"),
  mkCmd("DRFM MODE ACTIVATE",                      "EXECUTING", "OPR-001", "Initializing DRFM subsystem...",  "HIGH",     null, "JAMMER"),
  mkCmd("MULTI-JAMMER SYNC — BRAVO",               "SUCCESS",   "SYSTEM",  "Sync established — 18ms",         "MEDIUM",   340,  "COORD"),
  mkCmd("RF POWER BOOST — 100%",                   "WARNING",   "OPR-001", "Thermal warning — monitor temp",  "HIGH",     150,  "RF"),
];

const STATUS_COLOR: Record<CmdStatus, string> = {
  SUCCESS: "#00ff88", FAILED: "#ff3b3b", EXECUTING: "#00d5ff", WARNING: "#ff8a00", QUEUED: "#a78bfa",
};
const PRIORITY_COLOR: Record<Priority, string> = {
  CRITICAL: "#ff3b3b", HIGH: "#ff8a00", MEDIUM: "#00d5ff", LOW: "#6a9ab8",
};

export default function CommandQueuePanel() {
  const { t } = useJammerTheme();
  const [cmds, setCmds] = useState<Command[]>(INITIAL_CMDS);
  const [filter, setFilter] = useState<CmdStatus | "ALL">("ALL");
  const [input, setInput] = useState("");
  const [executing, setExecuting] = useState(false);

  // Simulate executing command completing
  useEffect(() => {
    const id = setInterval(() => {
      setCmds(prev => prev.map(c => {
        if (c.status === "EXECUTING" && Math.random() < 0.3) {
          return { ...c, status: "SUCCESS", result: "Command executed successfully", duration: Math.floor(Math.random() * 500 + 100) };
        }
        return c;
      }));
    }, 2000);
    return () => clearInterval(id);
  }, []);

  const handleSubmit = () => {
    if (!input.trim()) return;
    const newCmd = mkCmd(input.toUpperCase(), "EXECUTING", "OPR-001", "Executing...", "MEDIUM", null, "MANUAL");
    setCmds(prev => [newCmd, ...prev].slice(0, 50));
    setInput("");
    setExecuting(true);
    setTimeout(() => {
      setCmds(prev => prev.map(c => c.id === newCmd.id ? { ...c, status: "SUCCESS", result: "Manual command executed", duration: Math.floor(Math.random() * 300 + 50) } : c));
      setExecuting(false);
    }, 1500);
  };

  const filtered = filter === "ALL" ? cmds : cmds.filter(c => c.status === filter);
  const successCount = cmds.filter(c => c.status === "SUCCESS").length;
  const failedCount  = cmds.filter(c => c.status === "FAILED").length;
  const execCount    = cmds.filter(c => c.status === "EXECUTING").length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`@keyframes cq-blink{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.accent}06`,
      }}>
        <span style={{ fontSize: 10, color: t.accent, fontWeight: 800, letterSpacing: "2px" }}>≡ COMMAND QUEUE</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.green,  fontWeight: 700 }}>{successCount} OK</span>
        <span style={{ fontSize: 8, color: t.red,    fontWeight: 700 }}>{failedCount} FAIL</span>
        <span style={{ fontSize: 8, color: t.accent, fontWeight: 700, animation: execCount > 0 ? "cq-blink 1s infinite" : "none" }}>{execCount} EXEC</span>
      </div>

      {/* Command input */}
      <div style={{
        padding: "6px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", gap: 6, flexShrink: 0,
      }}>
        <span style={{ fontSize: 9, color: t.green, fontFamily: "monospace", alignSelf: "center" }}>CMD&gt;</span>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && handleSubmit()}
          placeholder="Enter command..."
          style={{
            flex: 1, background: `${t.accent}08`, border: `1px solid ${t.border}`,
            borderRadius: 4, padding: "4px 8px", color: t.text, fontSize: 9,
            fontFamily: "monospace", outline: "none",
          }}
        />
        <button onClick={handleSubmit} disabled={executing} style={{
          padding: "4px 12px", borderRadius: 4, fontSize: 8, fontWeight: 700,
          border: `1px solid ${t.green}50`, background: `${t.green}10`,
          color: t.green, cursor: "pointer",
        }}>EXEC</button>
      </div>

      {/* Filter tabs */}
      <div style={{
        padding: "4px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", gap: 3, flexShrink: 0,
      }}>
        {(["ALL", "SUCCESS", "EXECUTING", "WARNING", "FAILED", "QUEUED"] as const).map(f => {
          const c = f === "ALL" ? t.accent : STATUS_COLOR[f as CmdStatus];
          return (
            <button key={f} onClick={() => setFilter(f)} style={{
              padding: "3px 8px", borderRadius: 4, fontSize: 7, fontWeight: 700,
              border: `1px solid ${filter === f ? c + "70" : t.darkBorder}`,
              background: filter === f ? `${c}20` : "transparent",
              color: filter === f ? c : t.muted, cursor: "pointer",
            }}>{f}</button>
          );
        })}
      </div>

      {/* Command list */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {filtered.map((cmd, i) => {
          const sc = STATUS_COLOR[cmd.status];
          const pc = PRIORITY_COLOR[cmd.priority];
          return (
            <div key={cmd.id} style={{
              padding: "7px 10px", borderBottom: `1px solid ${t.darkBorder}`,
              background: cmd.status === "EXECUTING" ? `${t.accent}06` : cmd.status === "FAILED" ? `${t.red}05` : i % 2 === 0 ? `${t.accent}02` : "transparent",
              borderLeft: `2px solid ${cmd.status === "EXECUTING" ? t.accent : cmd.status === "FAILED" ? t.red : "transparent"}`,
              animation: cmd.status === "EXECUTING" ? "cq-blink 1.5s infinite" : "none",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
                <span style={{ fontSize: 7, color: t.muted, fontFamily: "monospace", flexShrink: 0 }}>{cmd.timestamp}</span>
                <span style={{
                  fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                  color: pc, background: `${pc}15`, border: `1px solid ${pc}25`,
                }}>{cmd.priority}</span>
                <span style={{ fontSize: 7, color: t.muted }}>{cmd.category}</span>
                <div style={{ flex: 1 }} />
                <span style={{
                  fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                  color: sc, background: `${sc}15`, border: `1px solid ${sc}30`,
                }}>{cmd.status}</span>
                {cmd.duration !== null && (
                  <span style={{ fontSize: 7, color: t.muted, fontFamily: "monospace" }}>{cmd.duration}ms</span>
                )}
              </div>
              <div style={{ fontSize: 9, color: t.text, fontFamily: "monospace", fontWeight: 600 }}>{cmd.command}</div>
              <div style={{ fontSize: 8, color: t.muted, marginTop: 2 }}>
                <span style={{ color: t.green }}>{cmd.operator}</span> — {cmd.result}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
