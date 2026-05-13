import React from "react";
import type { FusedTarget } from "../fusionEngine";
import type { Vehicle, Person } from "../../tracking/useTrackingData";

const THREAT_COLOR: Record<string, string> = { CRITICAL: "#ef4444", HIGH: "#f97316", MEDIUM: "#fbbf24", LOW: "#4ade80" };

interface Props {
  fused:        FusedTarget[];
  vehicles:     Vehicle[];
  people:       Person[];
  jammerActive: boolean;
  autoJammer:   boolean;
  onToggleAutoJammer: () => void;
  onExportPDF:  () => void;
}

export default function FusionStatusBar({ fused, vehicles, people, jammerActive, autoJammer, onToggleAutoJammer, onExportPDF }: Props) {
  const confirmed  = fused.filter((t) => t.confidence >= 80).length;
  const suspected  = fused.filter((t) => t.confidence >= 50 && t.confidence < 80).length;
  const sos        = people.filter((p) => p.sosActive).length;
  const overspeed  = vehicles.filter((v) => v.status === "OVERSPEED").length;
  const topThreat  = fused.reduce<string>((acc, t) => {
    const order = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
    return order.indexOf(t.threatLevel) < order.indexOf(acc) ? t.threatLevel : acc;
  }, "LOW");
  const tc = THREAT_COLOR[topThreat];

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "9px 16px", background: "#060d1a", border: "1px solid #0e2a45", borderRadius: 10, flexShrink: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 8px #4ade80" }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: "#00e5ff", letterSpacing: "1px" }}>C2 FUSION SYSTEM</span>
        <span style={{ fontSize: 11, color: "#8ba3c0", fontWeight: 500 }}>MULTI-SENSOR INTELLIGENCE</span>
      </div>

      <div style={{ display: "flex", gap: 18, marginLeft: "auto", flexWrap: "wrap" }}>
        {([
          { label: "CONFIRMED",  value: String(confirmed),  color: "#ef4444" },
          { label: "SUSPECTED",  value: String(suspected),  color: "#fbbf24" },
          { label: "VEHICLES",   value: String(vehicles.length), color: "#4ade80" },
          { label: "PERSONNEL",  value: String(people.length),   color: "#60a5fa" },
          { label: "SOS",        value: String(sos),        color: sos > 0 ? "#ef4444" : "#4ade80" },
          { label: "OVERSPEED",  value: String(overspeed),  color: overspeed > 0 ? "#ef4444" : "#4ade80" },
        ] as { label: string; value: string; color: string }[]).map(({ label, value, color }) => (
          <div key={label} style={{ textAlign: "center" }}>
            <div style={{ fontSize: 15, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
            <div style={{ fontSize: 9, color: "#8ba3c0", marginTop: 2 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Auto-jammer toggle */}
      <button onClick={onToggleAutoJammer} style={{ padding: "4px 12px", borderRadius: 6, fontSize: 10, fontWeight: 700, cursor: "pointer", border: `1px solid ${autoJammer ? "#ef444480" : "#0e2a45"}`, background: autoJammer ? "rgba(239,68,68,0.12)" : "transparent", color: autoJammer ? "#ef4444" : "#8ba3c0" }}>
        AUTO-JAMMER {autoJammer ? "ON" : "OFF"}
      </button>

      {jammerActive && (
        <div style={{ padding: "4px 12px", borderRadius: 20, background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.5)", fontSize: 10, color: "#ef4444", fontWeight: 700, animation: "adBlink 0.5s ease-in-out infinite" }}>
          JAMMING ACTIVE
        </div>
      )}

      <button onClick={onExportPDF} style={{ padding: "5px 14px", borderRadius: 7, border: "1px solid rgba(251,191,36,0.4)", background: "rgba(251,191,36,0.1)", color: "#fbbf24", fontSize: 10, fontWeight: 700, cursor: "pointer" }}>
        Export PDF
      </button>

      <div style={{ padding: "5px 14px", borderRadius: 20, background: `${tc}15`, border: `1px solid ${tc}40`, fontSize: 11, color: tc, fontWeight: 700 }}>
        THREAT: {topThreat}
      </div>
    </div>
  );
}
