import React from "react";
import type { ThreatLevel, DroneTarget } from "../useAntiDroneData";

const LEVEL_COLOR: Record<string, string> = {
  LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444",
};

// Source confidence weights for display
function sourceLabel(sources: string[]): string {
  if (sources.includes("radar") && sources.includes("rf") && sources.includes("vision")) return "RF+RADAR+CCTV";
  if (sources.includes("radar") && sources.includes("rf")) return "RF+RADAR";
  if (sources.includes("radar")) return "RADAR";
  if (sources.includes("rf")) return "RF";
  return sources.join("+").toUpperCase() || "UNKNOWN";
}

interface Props { threat: ThreatLevel; targets: DroneTarget[]; lockedTarget: string | null; onLock: (id: string) => void }

export default function ThreatPanel({ threat, targets, lockedTarget, onLock }: Props) {
  // Use pre-computed threatScore/threatLevel from fusion engine
  const maxScore = targets.length ? Math.max(...targets.map((t) => t.threatScore ?? 0)) : threat.score;
  const maxLevel = targets.find((t) => t.threatScore === maxScore)?.threatLevel ?? threat.level;
  const color = LEVEL_COLOR[maxLevel];

  return (
    <div style={{ background: "var(--ad-panel)", border: "1px solid var(--ad-border)", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-panel-alt)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: color, boxShadow: "0 0 6px " + color, animation: maxLevel === "CRITICAL" ? "adBlink 0.6s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px" }}>THREAT ASSESSMENT</span>
        <span style={{ marginLeft: "auto", fontSize: 9, color, fontWeight: 700 }}>FUSION ENGINE</span>
      </div>

      {/* Threat meter */}
      <div style={{ padding: "12px 14px", borderBottom: "1px solid var(--ad-border)", flexShrink: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ fontSize: 22, fontWeight: 800, color, letterSpacing: "1px" }}>{maxLevel}</span>
          <span style={{ fontSize: 22, fontWeight: 800, color }}>{maxScore.toFixed(0)}</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: "rgba(128,128,128,0.15)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: maxScore + "%", background: `linear-gradient(90deg, #4ade80, ${color})`, borderRadius: 4, transition: "width 0.5s ease" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4, fontSize: 9, color: "var(--ad-text-muted)" }}>
          <span>LOW</span><span>MEDIUM</span><span>HIGH</span><span>CRITICAL</span>
        </div>
      </div>

      {/* Sensor fusion summary */}
      <div style={{ padding: "6px 14px", borderBottom: "1px solid var(--ad-border)", display: "flex", gap: 14, flexShrink: 0 }}>
        {[
          { label: "CONFIRMED", value: targets.filter((t) => t.sources.length >= 2 && t.classification.signalType === "DRONE").length, color: "#ef4444" },
          { label: "TRACKED",   value: targets.filter((t) => t.status === "TRACKING").length, color: "#fbbf24" },
          { label: "LOCKED",    value: targets.filter((t) => t.status === "LOCKED").length, color: "#ef4444" },
          { label: "JAMMED",    value: targets.filter((t) => t.jammed).length, color: "#f97316" },
        ].map(({ label, value, color: c }) => (
          <div key={label} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: c, lineHeight: 1 }}>{value}</div>
            <div style={{ fontSize: 8, color: "var(--ad-text-muted)", marginTop: 1 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Target list */}
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted)", letterSpacing: "0.8px", marginBottom: 6, paddingLeft: 2 }}>MULTI-TARGET LIST</div>
        {targets.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--ad-text-muted)", fontSize: 11, padding: 16 }}>No targets detected</div>
        )}
        {targets.map((t) => {
          const isLocked = t.id === lockedTarget;
          const score = t.threatScore ?? 0;
          const level = t.threatLevel ?? "LOW";
          const tc = LEVEL_COLOR[level];
          return (
            <div key={t.id} onClick={() => onLock(t.id)} style={{ padding: "8px 10px", borderRadius: 7, marginBottom: 5, cursor: "pointer", border: "1px solid " + (isLocked ? "#ef444460" : "var(--ad-border)"), background: isLocked ? "rgba(239,68,68,0.08)" : "var(--ad-panel-alt)", transition: "all 0.15s" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: tc, fontFamily: "monospace" }}>{t.id}</span>
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <span style={{ fontSize: 8, color: "var(--ad-text-muted)" }}>{sourceLabel(t.sources)}</span>
                  <span style={{ fontSize: 9, fontWeight: 700, color: isLocked ? "#ef4444" : "var(--ad-text-muted)", background: isLocked ? "rgba(239,68,68,0.15)" : "transparent", border: "1px solid " + (isLocked ? "#ef444440" : "transparent"), padding: "1px 6px", borderRadius: 4 }}>{t.status}</span>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "2px 8px", fontSize: 10, color: "var(--ad-text-muted)" }}>
                <span>Dist: <b style={{ color: "var(--ad-text)" }}>{t.distance.toFixed(1)} km</b></span>
                <span>Spd: <b style={{ color: "var(--ad-text)" }}>{t.speed.toFixed(0)} km/h</b></span>
                <span>Alt: <b style={{ color: "var(--ad-text)" }}>{t.altitude.toFixed(0)} m</b></span>
                <span>Freq: <b style={{ color: t.frequency === "5.8GHz" ? "#f97316" : t.frequency === "900MHz" ? "#a78bfa" : "#fbbf24" }}>{t.frequency}</b></span>
                <span>Conf: <b style={{ color: tc }}>{(t.confidence * 100).toFixed(0)}%</b></span>
                <span>Score: <b style={{ color: tc }}>{score.toFixed(0)}</b></span>
              </div>
              <div style={{ marginTop: 5, height: 3, borderRadius: 2, background: "rgba(128,128,128,0.15)" }}>
                <div style={{ height: "100%", width: score + "%", background: `linear-gradient(90deg, #4ade80, ${tc})`, borderRadius: 2, transition: "width 0.4s" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}