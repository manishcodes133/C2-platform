import React from "react";
import type { DroneTarget } from "../useAntiDroneData";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", muted: "var(--ad-text-muted)" };

const TYPE_COLOR: Record<string, string> = {
  DRONE: "#ef4444", WIFI: "#4ade80", BLUETOOTH: "#60a5fa", UNKNOWN: "#8ba3c0",
};
const TYPE_BG: Record<string, string> = {
  DRONE: "rgba(239,68,68,0.1)", WIFI: "rgba(74,222,128,0.1)", BLUETOOTH: "rgba(96,165,250,0.1)", UNKNOWN: "rgba(139,163,192,0.08)",
};

interface Props { targets: DroneTarget[] }

export default function SignalIntelPanel({ targets }: Props) {
  const drones = targets.filter((t) => t.classification.signalType === "DRONE");
  const wifi   = targets.filter((t) => t.classification.signalType === "WIFI");
  const bt     = targets.filter((t) => t.classification.signalType === "BLUETOOTH");

  return (
    <div style={{ background: "var(--ad-panel)", border: "1px solid var(--ad-border)", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-header-bg)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#a78bfa", boxShadow: "0 0 6px #a78bfa" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>SIGNAL INTELLIGENCE</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {[["DRONE", drones.length, "#ef4444"], ["WIFI", wifi.length, "#4ade80"], ["BT", bt.length, "#60a5fa"]].map(([l, v, c]) => (
            <div key={l as string} style={{ textAlign: "center", padding: "2px 8px", borderRadius: 5, background: `${c}15`, border: `1px solid ${c}40` }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: c as string }}>{v as number}</div>
              <div style={{ fontSize: 8, color: C.muted }}>{l}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ overflowY: "auto", maxHeight: 320 }}>
        {targets.length === 0 && (
          <div style={{ padding: 20, textAlign: "center", color: C.muted, fontSize: 11 }}>No signals detected</div>
        )}
        {targets.map((t) => {
          const cls   = t.classification;
          const color = TYPE_COLOR[cls.signalType];
          return (
            <div key={t.id} style={{ padding: "10px 14px", borderBottom: "1px solid var(--ad-border)", display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color, fontFamily: "monospace" }}>{t.id}</span>
                <span style={{ fontSize: 10, fontWeight: 700, color, background: TYPE_BG[cls.signalType], border: `1px solid ${color}40`, padding: "1px 8px", borderRadius: 4 }}>{cls.signalType}</span>
                {cls.isThreat && (
                  <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 6px", borderRadius: 4, animation: "adBlink 1s ease-in-out infinite" }}>THREAT</span>
                )}
                <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, color }}>{(cls.confidence * 100).toFixed(0)}%</span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "3px 10px", fontSize: 10, color: "var(--ad-text-muted)" }}>
                <span>Freq: <b style={{ color: "var(--ad-text)" }}>{t.frequency}</b></span>
                <span>DOA: <b style={{ color: "var(--ad-text)" }}>{t.doa.toFixed(0)}°</b></span>
                <span>Hops: <b style={{ color: t.hopCount > 3 ? "#fbbf24" : "var(--ad-text)" }}>{t.hopCount}</b></span>
                <span>Power: <b style={{ color: t.signalDbm > -70 ? "#4ade80" : "#fbbf24" }}>{t.signalDbm.toFixed(0)} dBm</b></span>
                <span>Move: <b style={{ color: t.doaDelta > 5 ? "#ef4444" : "#4ade80" }}>{t.doaDelta.toFixed(1)}°/s</b></span>
                <span>Burst: <b style={{ color: t.burstPattern ? "#fbbf24" : "#4ade80" }}>{t.burstPattern ? "YES" : "NO"}</b></span>
              </div>

              <div style={{ fontSize: 9, color: "var(--ad-text-muted)", fontStyle: "italic" }}>{cls.reason}</div>

              {/* Confidence bar */}
              <div style={{ height: 3, borderRadius: 2, background: "rgba(128,128,128,0.15)" }}>
                <div style={{ height: "100%", width: `${cls.confidence * 100}%`, background: color, borderRadius: 2, transition: "width 0.4s" }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
