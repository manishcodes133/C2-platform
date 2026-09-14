import React, { useState } from "react";
import type { DroneTarget } from "../../useAntiDroneData";

const TYPE_COLOR: Record<string, string> = {
  DRONE: "#ef4444", WIFI: "#4ade80", BLUETOOTH: "#60a5fa", UNKNOWN: "#8ba3c0",
};

interface Props { targets: DroneTarget[]; lockedTarget: string | null }

function StatBox({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ background: "var(--ad-panel-alt)", borderRadius: 5, padding: "5px 8px", border: "1px solid var(--ad-border)" }}>
      <div style={{ fontSize: 8, color: "var(--ad-text-muted)", letterSpacing: "0.5px", marginBottom: 1 }}>{label}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: color ?? "var(--ad-text)", fontFamily: "monospace" }}>{value}</div>
    </div>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <div style={{ fontSize: 9, fontWeight: 700, color: "var(--ad-text-muted)", letterSpacing: "0.8px", marginBottom: 5, paddingLeft: 2, borderLeft: "2px solid var(--ad-accent)", paddingLeft: 6 }}>
      {children}
    </div>
  );
}

export default function TrackingPanel({ targets, lockedTarget }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const displayId = selectedId ?? lockedTarget ?? targets[0]?.id ?? null;
  const display   = targets.find((t) => t.id === displayId) ?? targets[0];
  const isLocked  = display?.id === lockedTarget;

  if (!targets.length) {
    return (
      <div style={{ background: "var(--ad-panel)", border: "1px solid var(--ad-border)", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
        <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-header-bg)", display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--ad-text-muted)" }} />
          <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>TARGET TRACKING</span>
        </div>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--ad-text-muted)", fontSize: 11 }}>
          No targets - waiting for detection
        </div>
      </div>
    );
  }

  const sigType = display.classification?.signalType ?? "UNKNOWN";
  const sigConf = display.classification?.confidence ?? 0;
  const tc = TYPE_COLOR[sigType] ?? "var(--ad-text-muted)";
  const azimuth = ((Math.atan2(display.lon - 77.5946, display.lat - 12.9716) * 180 / Math.PI) + 360) % 360;

  console.log("[TRACKING] id:", display.id, "| lat:", display.lat.toFixed(5), "lon:", display.lon.toFixed(5), "| class:", sigType, (sigConf * 100).toFixed(0) + "%");

  return (
    <div style={{ background: "var(--ad-panel)", border: "1px solid var(--ad-border)", borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>

      <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--ad-border)", background: "var(--ad-header-bg)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: isLocked ? "#ef4444" : "var(--ad-accent)", boxShadow: "0 0 6px " + (isLocked ? "#ef4444" : "var(--ad-accent)"), animation: isLocked ? "adBlink 0.8s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>TARGET TRACKING</span>
        {isLocked && (
          <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", padding: "1px 7px", borderRadius: 4 }}>LOCKED</span>
        )}
        <span style={{ marginLeft: "auto", fontSize: 9, color: "var(--ad-text-muted)" }}>{targets.length} ACTIVE</span>
      </div>

      {targets.length > 1 && (
        <div style={{ display: "flex", gap: 4, padding: "5px 10px", borderBottom: "1px solid var(--ad-border)", flexWrap: "wrap", flexShrink: 0 }}>
          {targets.map((t) => {
            const isActive = t.id === displayId;
            const btc = TYPE_COLOR[t.classification?.signalType ?? "UNKNOWN"] ?? "#8ba3c0";
            return (
              <button key={t.id} onClick={() => setSelectedId(t.id === selectedId ? null : t.id)} style={{ padding: "2px 8px", borderRadius: 4, fontSize: 9, fontWeight: 700, cursor: "pointer", border: "1px solid " + (isActive ? btc : "var(--ad-border)"), background: isActive ? btc + "22" : "transparent", color: isActive ? btc : "var(--ad-text-muted)", fontFamily: "monospace" }}>
                {t.id}
              </button>
            );
          })}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 14px" }}>

        <div style={{ fontSize: 13, fontWeight: 700, color: isLocked ? "#ef4444" : "var(--ad-accent)", marginBottom: 10, fontFamily: "monospace", display: "flex", alignItems: "center", gap: 8 }}>
          {display.id}
          <span style={{ fontSize: 9, color: tc, background: tc + "22", border: "1px solid " + tc + "50", padding: "1px 6px", borderRadius: 4 }}>{sigType}</span>
        </div>

        <SectionLabel>TRACKING</SectionLabel>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginBottom: 12 }}>
          <StatBox label="LAT"      value={display.lat.toFixed(5)} />
          <StatBox label="LON"      value={display.lon.toFixed(5)} />
          <StatBox label="SPEED"    value={display.speed.toFixed(0) + " km/h"} />
          <StatBox label="HEADING"  value={display.heading.toFixed(0) + " deg"} />
          <StatBox label="ALTITUDE" value={display.altitude.toFixed(0) + " m"} />
          <StatBox label="DISTANCE" value={display.distance.toFixed(2) + " km"} />
        </div>

        <SectionLabel>RADAR</SectionLabel>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginBottom: 12 }}>
          <StatBox label="RANGE"   value={display.distance.toFixed(2) + " km"} />
          <StatBox label="AZIMUTH" value={azimuth.toFixed(1) + " deg"} />
          <StatBox label="SOURCES" value={display.sources.join("+") || "---"} />
          <StatBox label="STATUS"  value={display.status} color={display.status === "LOCKED" ? "#ef4444" : undefined} />
        </div>

        <SectionLabel>RF SIGNAL</SectionLabel>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, marginBottom: 12 }}>
          <StatBox label="FREQUENCY" value={display.frequency} color="#fbbf24" />
          <StatBox label="POWER"     value={display.signalDbm.toFixed(0) + " dBm"} color={display.signalDbm > -70 ? "#4ade80" : "#fbbf24"} />
          <StatBox label="DOA"       value={display.doa.toFixed(0) + " deg"} />
          <StatBox label="DOA DELTA" value={display.doaDelta.toFixed(1) + " deg/s"} color={display.doaDelta > 5 ? "#ef4444" : "#4ade80"} />
          <StatBox label="HOPS"      value={String(display.hopCount)} color={display.hopCount > 3 ? "#fbbf24" : undefined} />
          <StatBox label="BURST"     value={display.burstPattern ? "YES" : "NO"} color={display.burstPattern ? "#fbbf24" : "#4ade80"} />
        </div>

        <SectionLabel>CLASSIFICATION</SectionLabel>
        <div style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid " + tc + "50", background: tc + "10", marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: tc }}>{sigType}</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: tc }}>{(sigConf * 100).toFixed(0)}%</span>
          </div>
          <div style={{ height: 4, borderRadius: 2, background: "rgba(128,128,128,0.15)" }}>
            <div style={{ height: "100%", width: (sigConf * 100) + "%", background: tc, borderRadius: 2, transition: "width 0.4s" }} />
          </div>
          {display.classification?.reason && (
            <div style={{ fontSize: 9, color: "var(--ad-text-muted)", fontStyle: "italic", marginTop: 5 }}>{display.classification.reason}</div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--ad-text-muted)", marginBottom: 3 }}>
          <span>OVERALL CONFIDENCE</span>
          <span style={{ fontWeight: 700, color: "var(--ad-text)" }}>{(display.confidence * 100).toFixed(0)}%</span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "rgba(128,128,128,0.15)" }}>
          <div style={{ height: "100%", width: (display.confidence * 100) + "%", background: display.confidence > 0.8 ? "#ef4444" : display.confidence > 0.6 ? "#fbbf24" : "#4ade80", borderRadius: 3, transition: "width 0.4s ease" }} />
        </div>
      </div>
    </div>
  );
}