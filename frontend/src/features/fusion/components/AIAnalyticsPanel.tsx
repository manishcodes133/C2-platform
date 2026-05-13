import React, { useMemo } from "react";
import type { FusedTarget } from "../fusionEngine";

const C = { bg: "#04080f", border: "#0e2a45", cyan: "#00e5ff", muted: "#8ba3c0" };

const BEHAVIOR_COLOR: Record<string, string> = {
  ATTACK_PATH:  "#ef4444",
  SURVEILLANCE: "#f97316",
  LOITERING:    "#fbbf24",
  ERRATIC:      "#a78bfa",
  NORMAL:       "#4ade80",
};

const THREAT_COLOR: Record<string, string> = {
  CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#fbbf24", LOW: "#4ade80",
};

interface Props { targets: FusedTarget[] }

export default function AIAnalyticsPanel({ targets }: Props) {
  const stats = useMemo(() => {
    const byBehavior: Record<string, number> = {};
    const byThreat:   Record<string, number> = {};
    let totalAnomalies = 0;
    let avgConf = 0;

    targets.forEach((t) => {
      byBehavior[t.behavior] = (byBehavior[t.behavior] ?? 0) + 1;
      byThreat[t.threatLevel] = (byThreat[t.threatLevel] ?? 0) + 1;
      totalAnomalies += t.anomalies.length;
      avgConf += t.confidence;
    });

    return {
      byBehavior,
      byThreat,
      totalAnomalies,
      avgConf: targets.length ? Math.round(avgConf / targets.length) : 0,
      confirmed: targets.filter((t) => t.confidence >= 80).length,
      withPrediction: targets.filter((t) => t.predictedPath.length > 0).length,
    };
  }, [targets]);

  // Collect all anomalies
  const allAnomalies = targets.flatMap((t) => t.anomalies.map((a) => ({ id: t.id, msg: a })));

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#a78bfa", boxShadow: "0 0 6px #a78bfa" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>AI ANALYTICS ENGINE</span>
        <span style={{ marginLeft: "auto", fontSize: 9, color: C.muted }}>Kalman · Behavior · Anomaly</span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px" }}>

        {/* Summary stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
          {[
            { label: "AVG CONFIDENCE", value: `${stats.avgConf}%`,          color: C.cyan },
            { label: "CONFIRMED",      value: String(stats.confirmed),       color: "#ef4444" },
            { label: "ANOMALIES",      value: String(stats.totalAnomalies),  color: "#fbbf24" },
            { label: "TRACKED",        value: String(targets.length),        color: "#4ade80" },
            { label: "PREDICTED",      value: String(stats.withPrediction),  color: "#a78bfa" },
            { label: "CRITICAL",       value: String(stats.byThreat["CRITICAL"] ?? 0), color: "#ef4444" },
          ].map(({ label, value, color }) => (
            <div key={label} style={{ background: "rgba(11,26,46,0.5)", borderRadius: 6, padding: "6px 8px", border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 16, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: 8, color: C.muted, marginTop: 2, letterSpacing: "0.4px" }}>{label}</div>
            </div>
          ))}
        </div>

        {/* Behavior distribution */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6 }}>BEHAVIOR ANALYSIS</div>
          {Object.entries(stats.byBehavior).map(([b, count]) => (
            <div key={b} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: BEHAVIOR_COLOR[b] ?? "#8ba3c0", flexShrink: 0 }} />
              <span style={{ fontSize: 10, color: BEHAVIOR_COLOR[b] ?? "#8ba3c0", fontWeight: 600, width: 100 }}>{b}</span>
              <div style={{ flex: 1, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                <div style={{ height: "100%", width: `${(count / Math.max(targets.length, 1)) * 100}%`, background: BEHAVIOR_COLOR[b] ?? "#8ba3c0", borderRadius: 2 }} />
              </div>
              <span style={{ fontSize: 10, color: C.muted, width: 16, textAlign: "right" }}>{count}</span>
            </div>
          ))}
          {Object.keys(stats.byBehavior).length === 0 && <div style={{ fontSize: 11, color: C.muted }}>No behavior data</div>}
        </div>

        {/* Threat distribution */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6 }}>THREAT DISTRIBUTION</div>
          {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((level) => {
            const count = stats.byThreat[level] ?? 0;
            return (
              <div key={level} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 10, color: THREAT_COLOR[level], fontWeight: 600, width: 60 }}>{level}</span>
                <div style={{ flex: 1, height: 4, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ height: "100%", width: `${(count / Math.max(targets.length, 1)) * 100}%`, background: THREAT_COLOR[level], borderRadius: 2 }} />
                </div>
                <span style={{ fontSize: 10, color: C.muted, width: 16, textAlign: "right" }}>{count}</span>
              </div>
            );
          })}
        </div>

        {/* Per-target AI details */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6 }}>TARGET AI PROFILES</div>
          {targets.map((t) => (
            <div key={t.id} style={{ padding: "6px 8px", borderRadius: 6, marginBottom: 4, border: `1px solid ${C.border}`, background: "rgba(11,26,46,0.3)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: THREAT_COLOR[t.threatLevel], fontFamily: "monospace" }}>{t.id}</span>
                <span style={{ fontSize: 9, color: BEHAVIOR_COLOR[t.behavior] ?? "#8ba3c0", background: `${BEHAVIOR_COLOR[t.behavior] ?? "#8ba3c0"}18`, border: `1px solid ${BEHAVIOR_COLOR[t.behavior] ?? "#8ba3c0"}30`, padding: "0 5px", borderRadius: 3 }}>{t.behavior}</span>
                <span style={{ marginLeft: "auto", fontSize: 9, color: C.muted }}>AI: {t.confidence}%</span>
              </div>
              <div style={{ fontSize: 9, color: "#7a9ab8", fontStyle: "italic" }}>{t.reason}</div>
              {t.anomalies.length > 0 && (
                <div style={{ marginTop: 3 }}>
                  {t.anomalies.map((a, i) => (
                    <span key={i} style={{ fontSize: 8, color: "#fbbf24", background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.2)", padding: "0 5px", borderRadius: 3, marginRight: 4 }}>⚠ {a}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {targets.length === 0 && <div style={{ fontSize: 11, color: C.muted }}>No targets in AI pipeline</div>}
        </div>

        {/* SDR integration note */}
        <div style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid rgba(0,229,255,0.15)", background: "rgba(0,229,255,0.04)" }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: C.cyan, marginBottom: 4 }}>SDR HARDWARE INTEGRATION</div>
          <div style={{ fontSize: 10, color: C.muted, lineHeight: 1.5 }}>
            Connect RTL-SDR / HackRF / USRP via backend WebSocket at <span style={{ color: C.cyan, fontFamily: "monospace" }}>ws://localhost:8000/ws/rf</span>.<br />
            Raw IQ → FFT → AI classifier → fusion engine pipeline active.
          </div>
        </div>
      </div>
    </div>
  );
}
