import { getWsBaseUrl } from "../../../api/endpoints";
import React, { useState } from "react";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", red: "#ef4444", muted: "var(--ad-text-muted)" };
const FREQS = [
  { label: "2.4 GHz", value: "2.4GHz", color: "#fbbf24", desc: "WiFi / Drone" },
  { label: "5.8 GHz", value: "5.8GHz", color: "#f97316", desc: "FPV Drone" },
  { label: "900 MHz", value: "900MHz", color: "#a78bfa", desc: "Long Range" },
  { label: "ALL BANDS", value: "ALL BANDS", color: "#ef4444", desc: "Full Spectrum" },
];

interface Props { jammerActive: boolean; jammerFreq: string; onActivate: (freq: string) => void; onStop: () => void; mode?: string }

export default function JammerPanel({ jammerActive, jammerFreq, onActivate, onStop, mode }: Props) {
  const [selectedFreq, setSelectedFreq] = useState("2.4GHz");
  const [confirming, setConfirming] = useState(false);
  const [power, setPower] = useState(85);

  const handleActivate = () => {
    if (!confirming) { setConfirming(true); return; }
    onActivate(selectedFreq);
    setConfirming(false);
    // Live mode: send command to backend
    if (mode === "LIVE") {
      try {
        const ws = new WebSocket(`${getWsBaseUrl()}/ws/rf`);
        ws.onopen = () => {
          ws.send(JSON.stringify({ action: "jam", frequency: selectedFreq, power }));
          console.log("[JAMMER] Sent jam command:", selectedFreq, "power:", power);
          ws.close();
        };
      } catch (e) { console.warn("[JAMMER] Could not send live command:", e); }
    }
  };

  const selectedInfo = FREQS.find((f) => f.value === selectedFreq);

  return (
    <div style={{ background: C.bg, border: "1px solid " + (jammerActive ? "#ef444440" : C.border), borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: jammerActive ? "0 0 24px rgba(239,68,68,0.18)" : "none" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: jammerActive ? "rgba(239,68,68,0.06)" : "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: jammerActive ? C.red : "#fbbf24", boxShadow: "0 0 6px " + (jammerActive ? C.red : "#fbbf24"), animation: jammerActive ? "adBlink 0.5s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "var(--ad-text)", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>JAMMER CONTROL</span>
        <span style={{ marginLeft: "auto", fontSize: 10, fontWeight: 700, color: jammerActive ? C.red : "#fbbf24" }}>{jammerActive ? "JAMMING" : "READY"}</span>
      </div>

      <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>

        {/* Frequency selector */}
        <div>
          <div style={{ fontSize: 9, color: C.muted, letterSpacing: "0.5px", marginBottom: 6 }}>TARGET FREQUENCY</div>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {FREQS.map((f) => {
              const isActive = jammerActive && jammerFreq === f.value;
              const isSelected = selectedFreq === f.value;
              return (
                <button key={f.value} onClick={() => !jammerActive && setSelectedFreq(f.value)} style={{ padding: "5px 10px", borderRadius: 6, fontSize: 10, fontWeight: 600, cursor: jammerActive ? "not-allowed" : "pointer", border: "1px solid " + (isActive ? "#ef444480" : isSelected ? f.color + "80" : C.border), background: isActive ? "rgba(239,68,68,0.15)" : isSelected ? f.color + "18" : "transparent", color: isActive ? C.red : isSelected ? f.color : C.muted, opacity: jammerActive && !isActive ? 0.4 : 1, transition: "all 0.15s" }}>
                  <div style={{ fontWeight: 700 }}>{f.label}</div>
                  <div style={{ fontSize: 8, opacity: 0.7 }}>{f.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Power slider */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.muted, marginBottom: 4 }}>
            <span>JAMMING POWER</span>
            <span style={{ color: power > 80 ? C.red : "#fbbf24", fontWeight: 700 }}>{power}%</span>
          </div>
          <input type="range" min={20} max={100} value={power} onChange={(e) => !jammerActive && setPower(Number(e.target.value))} disabled={jammerActive} style={{ width: "100%", accentColor: C.red, cursor: jammerActive ? "not-allowed" : "pointer" }} />
          <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,0.06)", marginTop: 4 }}>
            <div style={{ height: "100%", width: power + "%", background: "linear-gradient(90deg, #fbbf24, " + C.red + ")", borderRadius: 2, transition: "width 0.3s" }} />
          </div>
        </div>

        {/* Active display */}
        {jammerActive && (
          <div style={{ padding: "8px 12px", borderRadius: 7, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.35)", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.red, animation: "adBlink 0.5s ease-in-out infinite" }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: C.red, fontFamily: "monospace" }}>JAMMING {jammerFreq}</span>
            </div>
            <div style={{ fontSize: 9, color: "#f87171" }}>Power: {power}% | Suppressing RF signals on {jammerFreq}</div>
            <div style={{ fontSize: 9, color: "#f87171" }}>Effect: -10 to -30 dBm | Confidence -30%</div>
          </div>
        )}

        {/* Confirmation */}
        {confirming && !jammerActive && (
          <div style={{ padding: "8px 12px", borderRadius: 7, background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.3)", fontSize: 11, color: "#fbbf24" }}>
            WARNING: Activating EW jammer on {selectedFreq} at {power}% power. Confirm?
          </div>
        )}

        {/* Buttons */}
        <div style={{ display: "flex", gap: 8 }}>
          {!jammerActive ? (
            <button onClick={handleActivate} style={{ flex: 1, padding: "9px 0", borderRadius: 7, border: "1px solid " + (confirming ? "#ef444480" : "#fbbf2480"), background: confirming ? "rgba(239,68,68,0.15)" : "rgba(251,191,36,0.12)", color: confirming ? C.red : "#fbbf24", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Inter', system-ui" }}>
              {confirming ? "CONFIRM ACTIVATE" : "ACTIVATE JAMMER"}
            </button>
          ) : (
            <button onClick={onStop} style={{ flex: 1, padding: "9px 0", borderRadius: 7, border: "1px solid rgba(74,222,128,0.4)", background: "rgba(74,222,128,0.1)", color: "#4ade80", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Inter', system-ui" }}>
              STOP JAMMER
            </button>
          )}
          {confirming && !jammerActive && (
            <button onClick={() => setConfirming(false)} style={{ padding: "9px 14px", borderRadius: 7, border: "1px solid " + C.border, background: "transparent", color: C.muted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
          )}
        </div>
      </div>
    </div>
  );
}