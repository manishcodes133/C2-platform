import React from "react";
import type { FusedTarget } from "../fusionEngine";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const THREAT_COLOR: Record<string, string> = { CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#fbbf24", LOW: "#4ade80" };
const STATUS_COLOR: Record<string, string> = { DETECTED: "#8ba3c0", TRACKING: "#fbbf24", LOCKED: "#ef4444", NEUTRALIZED: "#4ade80", LOST: "#6b7280" };

interface Props { targets: FusedTarget[]; onLock: (id: string) => void }

export default function FusionTargetList({ targets, onLock }: Props) {
  const confirmed = targets.filter((t) => t.confidence >= 80).length;
  const suspected = targets.filter((t) => t.confidence >= 50 && t.confidence < 80).length;

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(239,68,68,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 6px #ef4444", animation: confirmed > 0 ? "adBlink 0.7s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>FUSED TARGET MANAGEMENT</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          {confirmed > 0 && <span style={{ fontSize: 10, color: "#ef4444", fontWeight: 700 }}>{confirmed} CONFIRMED</span>}
          {suspected > 0 && <span style={{ fontSize: 10, color: "#fbbf24" }}>{suspected} SUSPECTED</span>}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {targets.length === 0 && <div style={{ padding: 16, textAlign: "center", color: C.muted, fontSize: 11 }}>No targets in fusion picture</div>}
        {targets.map((t) => {
          const tc = THREAT_COLOR[t.threatLevel];
          const sc = STATUS_COLOR[t.status];
          const isConfirmed = t.confidence >= 80;
          return (
            <div key={t.id} onClick={() => onLock(t.id)} style={{ padding: "9px 11px", borderRadius: 8, marginBottom: 6, cursor: "pointer", border: `1px solid ${isConfirmed ? tc + "60" : C.border}`, background: isConfirmed ? `${tc}08` : "rgba(11,26,46,0.4)", transition: "all 0.15s" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: tc, fontFamily: "monospace" }}>{t.id}</span>
                <span style={{ fontSize: 9, fontWeight: 700, color: tc, background: `${tc}18`, border: `1px solid ${tc}40`, padding: "1px 6px", borderRadius: 4 }}>{t.type}</span>
                <span style={{ fontSize: 9, fontWeight: 700, color: sc, marginLeft: "auto" }}>{t.status}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "2px 8px", fontSize: 10, color: C.muted, marginBottom: 4 }}>
                <span>Conf: <b style={{ color: tc }}>{t.confidence}%</b></span>
                <span>Threat: <b style={{ color: tc }}>{t.threatLevel}</b></span>
                <span>Src: <b style={{ color: "#d0e8f8" }}>{t.sources.join("+")}</b></span>
                {t.frequency && <span>Freq: <b style={{ color: "#fbbf24" }}>{t.frequency}</b></span>}
                {t.speed !== undefined && <span>Spd: <b style={{ color: "#d0e8f8" }}>{t.speed.toFixed(0)} km/h</b></span>}
                {t.doa !== undefined && <span>DOA: <b style={{ color: "#d0e8f8" }}>{t.doa.toFixed(0)}°</b></span>}
              </div>
              <div style={{ fontSize: 9, color: "#7a9ab8", fontStyle: "italic", marginBottom: 4 }}>{t.reason}</div>
              {t.action && (
                <div style={{ fontSize: 9, fontWeight: 700, color: t.action === "ACTIVATE JAMMER" ? "#ef4444" : "#fbbf24", background: t.action === "ACTIVATE JAMMER" ? "rgba(239,68,68,0.1)" : "rgba(251,191,36,0.08)", border: `1px solid ${t.action === "ACTIVATE JAMMER" ? "rgba(239,68,68,0.3)" : "rgba(251,191,36,0.2)"}`, padding: "2px 8px", borderRadius: 4, display: "inline-block" }}>
                  → {t.action}
                </div>
              )}
              <div style={{ marginTop: 5, height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                <div style={{ height: "100%", width: `${t.confidence}%`, background: tc, borderRadius: 2, transition: "width 0.4s" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
