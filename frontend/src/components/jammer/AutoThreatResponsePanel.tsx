/**
 * AutoThreatResponsePanel.tsx
 * Automated EW Logic System — rule engine, trigger logs,
 * automation state, auto frequency hopping, auto band selection.
 */
import React, { useState, useEffect, useRef } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface AutoRule {
  id: string;
  trigger: string;
  condition: string;
  action: string;
  enabled: boolean;
  priority: number;
  triggerCount: number;
  color: string;
}

interface TriggerLog {
  id: number;
  time: string;
  rule: string;
  trigger: string;
  action: string;
  result: "EXECUTED" | "SKIPPED" | "FAILED";
}

let _logId = 1;
function mkLog(rule: string, trigger: string, action: string, result: TriggerLog["result"]): TriggerLog {
  return {
    id: _logId++,
    time: new Date().toLocaleTimeString("en-GB", { hour12: false }),
    rule, trigger, action, result,
  };
}

const INITIAL_RULES: AutoRule[] = [
  { id: "R001", trigger: "DRONE DETECTED",     condition: "Threat level ≥ HIGH",       action: "AUTO ENABLE JAMMER + SELECT BAND",  enabled: true,  priority: 1, triggerCount: 7,  color: "#ff3b3b" },
  { id: "R002", trigger: "SIGNAL LOCK",         condition: "SNR > 15 dB",               action: "AUTO LOCK TARGET + SMART JAM",      enabled: true,  priority: 2, triggerCount: 4,  color: "#ff8a00" },
  { id: "R003", trigger: "FREQ HOP DETECTED",   condition: "Hop rate > 50/s",           action: "AUTO FREQUENCY HOPPING RESPONSE",   enabled: true,  priority: 3, triggerCount: 2,  color: "#a78bfa" },
  { id: "R004", trigger: "GPS SPOOF ATTEMPT",   condition: "L1/L2 anomaly detected",    action: "GNSS JAM + ALERT OPERATOR",         enabled: true,  priority: 4, triggerCount: 1,  color: "#f59e0b" },
  { id: "R005", trigger: "SWARM DETECTED",      condition: "Targets > 3 simultaneous",  action: "BARRAGE JAM + MULTI-TARGET LOCK",   enabled: false, priority: 5, triggerCount: 0,  color: "#ff3b3b" },
  { id: "R006", trigger: "SIGNAL LOST",         condition: "Track lost > 5s",           action: "EXPAND SCAN + REACQUIRE",           enabled: true,  priority: 6, triggerCount: 3,  color: "#00d5ff" },
  { id: "R007", trigger: "POWER THRESHOLD",     condition: "RF output < 20%",           action: "AUTO BOOST POWER + ALERT",          enabled: true,  priority: 7, triggerCount: 0,  color: "#00ff88" },
];

const INITIAL_LOGS: TriggerLog[] = [
  mkLog("R001", "DRONE DETECTED",   "AUTO ENABLE JAMMER",     "EXECUTED"),
  mkLog("R002", "SIGNAL LOCK",      "SMART JAM ACTIVATED",    "EXECUTED"),
  mkLog("R003", "FREQ HOP",         "HOPPING RESPONSE",       "EXECUTED"),
  mkLog("R001", "DRONE DETECTED",   "AUTO ENABLE JAMMER",     "EXECUTED"),
  mkLog("R006", "SIGNAL LOST",      "EXPAND SCAN",            "EXECUTED"),
  mkLog("R004", "GPS ANOMALY",      "GNSS JAM",               "SKIPPED"),
];

export default function AutoThreatResponsePanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const [rules, setRules] = useState<AutoRule[]>(INITIAL_RULES);
  const [logs, setLogs] = useState<TriggerLog[]>(INITIAL_LOGS);
  const [masterAuto, setMasterAuto] = useState(true);
  const [autoState, setAutoState] = useState<"ACTIVE" | "STANDBY" | "DISABLED">("ACTIVE");
  const tickRef = useRef(0);

  // Simulate auto-trigger events
  useEffect(() => {
    if (!masterAuto) return;
    const id = setInterval(() => {
      tickRef.current += 1;
      if (tickRef.current % 8 === 0 && telemetry?.threats && telemetry.threats.length > 0) {
        const rule = rules.find(r => r.enabled && r.id === "R001");
        if (rule) {
          setLogs(prev => [mkLog("R001", "DRONE DETECTED", "AUTO ENABLE JAMMER", "EXECUTED"), ...prev].slice(0, 30));
          setRules(prev => prev.map(r => r.id === "R001" ? { ...r, triggerCount: r.triggerCount + 1 } : r));
        }
      }
      if (tickRef.current % 15 === 0) {
        const rule = rules.find(r => r.enabled && r.id === "R002");
        if (rule) {
          setLogs(prev => [mkLog("R002", "SIGNAL LOCK", "SMART JAM ACTIVATED", "EXECUTED"), ...prev].slice(0, 30));
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [masterAuto, telemetry, rules]);

  const toggleRule = (id: string) => {
    setRules(prev => prev.map(r => r.id === id ? { ...r, enabled: !r.enabled } : r));
  };

  const toggleMaster = () => {
    const next = !masterAuto;
    setMasterAuto(next);
    setAutoState(next ? "ACTIVE" : "DISABLED");
  };

  const resultColor: Record<TriggerLog["result"], string> = {
    EXECUTED: t.green, SKIPPED: t.orange, FAILED: t.red,
  };

  const enabledCount = rules.filter(r => r.enabled).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`@keyframes atr-blink{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.orange}06`,
      }}>
        <span style={{ fontSize: 10, color: t.orange, fontWeight: 800, letterSpacing: "2px" }}>⚙ AUTO THREAT RESPONSE ENGINE</span>
        <div style={{ flex: 1 }} />
        {/* Master toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 8, color: t.muted }}>MASTER AUTO</span>
          <button onClick={toggleMaster} style={{
            width: 36, height: 18, borderRadius: 9, cursor: "pointer",
            border: `1px solid ${masterAuto ? t.green + "60" : t.muted + "30"}`,
            background: masterAuto ? `${t.green}25` : "transparent",
            position: "relative",
          }}>
            <span style={{
              position: "absolute", top: 3, left: masterAuto ? 19 : 3,
              width: 10, height: 10, borderRadius: "50%",
              background: masterAuto ? t.green : t.muted,
              transition: "left 0.2s",
            }} />
          </button>
        </div>
        <div style={{
          padding: "2px 8px", borderRadius: 4, fontSize: 8, fontWeight: 800,
          color: autoState === "ACTIVE" ? t.green : autoState === "STANDBY" ? t.orange : t.muted,
          background: autoState === "ACTIVE" ? `${t.green}15` : autoState === "STANDBY" ? `${t.orange}15` : `${t.muted}15`,
          border: `1px solid ${autoState === "ACTIVE" ? t.green + "40" : autoState === "STANDBY" ? t.orange + "40" : t.muted + "20"}`,
          animation: autoState === "ACTIVE" ? "atr-blink 2s infinite" : "none",
        }}>{autoState}</div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 0 }}>

        {/* Stats row */}
        <div style={{
          display: "grid", gridTemplateColumns: "repeat(4, 1fr)",
          gap: 0, borderBottom: `1px solid ${t.border}`,
        }}>
          {[
            { label: "ACTIVE RULES", value: enabledCount, color: t.green },
            { label: "TOTAL RULES",  value: rules.length, color: t.accent },
            { label: "TRIGGERS",     value: rules.reduce((s, r) => s + r.triggerCount, 0), color: t.orange },
            { label: "AUTO STATE",   value: autoState,    color: autoState === "ACTIVE" ? t.green : t.muted },
          ].map(({ label, value, color }) => (
            <div key={label} style={{
              padding: "8px 10px", textAlign: "center",
              borderRight: `1px solid ${t.border}`,
            }}>
              <div style={{ fontSize: 16, fontWeight: 900, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 7, color: t.muted, letterSpacing: "0.5px", marginTop: 3 }}>{label}</div>
            </div>
          ))}
        </div>

        {/* Rule Engine */}
        <div style={{ padding: "8px 10px", borderBottom: `1px solid ${t.border}` }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1.5px", fontWeight: 800, marginBottom: 6 }}>RULE ENGINE</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {rules.map(rule => (
              <div key={rule.id} style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "6px 8px", borderRadius: 6,
                background: rule.enabled ? `${rule.color}06` : "transparent",
                border: `1px solid ${rule.enabled ? rule.color + "30" : t.darkBorder}`,
                transition: "all 0.2s",
              }}>
                <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace", minWidth: 32 }}>{rule.id}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: rule.enabled ? rule.color : t.muted }}>{rule.trigger}</span>
                    <span style={{ fontSize: 7, color: t.muted }}>IF {rule.condition}</span>
                  </div>
                  <div style={{ fontSize: 8, color: t.text, marginTop: 1 }}>→ {rule.action}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>×{rule.triggerCount}</span>
                  <span style={{
                    fontSize: 7, padding: "1px 4px", borderRadius: 2,
                    color: t.muted, background: `${t.accent}10`,
                  }}>P{rule.priority}</span>
                  <button onClick={() => toggleRule(rule.id)} style={{
                    width: 28, height: 14, borderRadius: 7, cursor: "pointer",
                    border: `1px solid ${rule.enabled ? rule.color + "60" : t.muted + "30"}`,
                    background: rule.enabled ? `${rule.color}25` : "transparent",
                    position: "relative",
                  }}>
                    <span style={{
                      position: "absolute", top: 2, left: rule.enabled ? 14 : 2,
                      width: 8, height: 8, borderRadius: "50%",
                      background: rule.enabled ? "#fff" : t.muted,
                      transition: "left 0.2s",
                    }} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Trigger Log */}
        <div style={{ padding: "8px 10px" }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1.5px", fontWeight: 800, marginBottom: 6 }}>TRIGGER LOG</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 180, overflowY: "auto" }}>
            {logs.map(log => (
              <div key={log.id} style={{
                display: "flex", gap: 6, alignItems: "center",
                padding: "3px 6px", borderRadius: 4, fontSize: 8,
                background: log.result === "EXECUTED" ? `${t.green}06` : log.result === "FAILED" ? `${t.red}06` : `${t.orange}06`,
                border: `1px solid ${log.result === "EXECUTED" ? t.green + "20" : log.result === "FAILED" ? t.red + "20" : t.orange + "20"}`,
              }}>
                <span style={{ color: t.muted, fontFamily: "monospace", flexShrink: 0 }}>{log.time}</span>
                <span style={{ color: t.accent, fontFamily: "monospace", flexShrink: 0 }}>{log.rule}</span>
                <span style={{ color: t.text, flex: 1 }}>{log.trigger} → {log.action}</span>
                <span style={{
                  fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                  color: resultColor[log.result], background: `${resultColor[log.result]}15`,
                }}>{log.result}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
