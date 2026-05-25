/**
 * AIRecommendationPanel.tsx
 * AI-assisted EW Jam Recommendation Engine.
 * Threat classification, confidence meter, tactical analysis,
 * recommended jamming mode/frequency/power/antenna direction.
 */
import React, { useState, useEffect, useRef } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface AIRecommendation {
  threatType: string;
  threatProtocol: string;
  confidence: number;
  jammingMode: string;
  frequency: string;
  rfPower: number;
  antennaDir: string;
  tacticalResponse: string;
  threatClass: "HOSTILE" | "UNKNOWN" | "FRIENDLY";
  urgency: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  analysisNotes: string[];
}

const SCENARIOS: AIRecommendation[] = [
  {
    threatType: "DJI Mavic 3 Pro",
    threatProtocol: "DJI OcuSync 3.0",
    confidence: 94,
    jammingMode: "SMART JAM",
    frequency: "2.4 GHz + 5.8 GHz",
    rfPower: 85,
    antennaDir: "Directional Beam — AZ 047°",
    tacticalResponse: "Deploy directional smart jam on OcuSync channels. Activate GPS L1/L2 suppression. Enable GNSS spoofing fallback.",
    threatClass: "HOSTILE",
    urgency: "CRITICAL",
    analysisNotes: [
      "OcuSync 3.0 detected on 2.4/5.8 GHz dual-band",
      "Video downlink active — FPV reconnaissance mode",
      "GPS L1 signal correlation confirmed",
      "Operator uplink at 433 MHz secondary channel",
    ],
  },
  {
    threatType: "FPV Racing Drone",
    threatProtocol: "ELRS 2.4GHz",
    confidence: 87,
    jammingMode: "BARRAGE JAM",
    frequency: "2.4 GHz Wideband",
    rfPower: 100,
    antennaDir: "Omnidirectional — Full Coverage",
    tacticalResponse: "Activate barrage jamming across 2.4 GHz band. High-power continuous noise injection. Monitor for frequency hopping.",
    threatClass: "HOSTILE",
    urgency: "HIGH",
    analysisNotes: [
      "ELRS protocol signature detected",
      "High-speed maneuvering — FPV attack profile",
      "No GPS dependency — RF-only control",
      "Recommend immediate barrage response",
    ],
  },
  {
    threatType: "Fixed-Wing UAV",
    threatProtocol: "MAVLink / 900MHz",
    confidence: 72,
    jammingMode: "SPOT JAM",
    frequency: "900 MHz + 1.4 GHz",
    rfPower: 65,
    antennaDir: "Directional — AZ 215° EL 12°",
    tacticalResponse: "Precision spot jamming on MAVLink telemetry channel. Disrupt command uplink. GPS suppression secondary priority.",
    threatClass: "UNKNOWN",
    urgency: "MEDIUM",
    analysisNotes: [
      "MAVLink telemetry packets detected",
      "Long-range fixed-wing profile",
      "Autonomous waypoint navigation suspected",
      "Classification confidence moderate — continue monitoring",
    ],
  },
];

// ── Confidence Meter ──────────────────────────────────────────────────────────
function ConfidenceMeter({ value, color }: { value: number; color: string }) {
  const { t } = useJammerTheme();
  const segments = 20;
  const filled = Math.round((value / 100) * segments);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 8, color: t.muted, letterSpacing: "1px" }}>AI CONFIDENCE</span>
        <span style={{ fontSize: 12, fontWeight: 900, color, fontFamily: "monospace", textShadow: `0 0 10px ${color}60` }}>
          {value}%
        </span>
      </div>
      <div style={{ display: "flex", gap: 2 }}>
        {Array.from({ length: segments }, (_, i) => (
          <div
            key={i}
            style={{
              flex: 1, height: 8, borderRadius: 2,
              background: i < filled ? color : `${t.accent}15`,
              boxShadow: i < filled ? `0 0 4px ${color}60` : "none",
              transition: "all 0.3s",
            }}
          />
        ))}
      </div>
    </div>
  );
}

// ── Urgency Badge ─────────────────────────────────────────────────────────────
function UrgencyBadge({ urgency }: { urgency: AIRecommendation["urgency"] }) {
  const { t } = useJammerTheme();
  const colors: Record<string, string> = {
    CRITICAL: "#ff00ff", HIGH: t.red, MEDIUM: t.orange, LOW: t.green,
  };
  const c = colors[urgency];
  return (
    <span style={{
      fontSize: 8, fontWeight: 800, padding: "2px 8px", borderRadius: 3,
      color: c, background: `${c}18`, border: `1px solid ${c}40`,
      letterSpacing: "1px",
      animation: urgency === "CRITICAL" ? "ai-blink 0.8s infinite" : "none",
    }}>{urgency}</span>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function AIRecommendationPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [rec, setRec] = useState<AIRecommendation>(SCENARIOS[0]);
  const [analyzing, setAnalyzing] = useState(false);
  const [applied, setApplied] = useState(false);
  const tickRef = useRef(0);

  // Rotate scenarios to simulate live AI analysis
  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 1;
      if (tickRef.current % 30 === 0) {
        setAnalyzing(true);
        setTimeout(() => {
          setScenarioIdx(i => (i + 1) % SCENARIOS.length);
          setRec(SCENARIOS[(scenarioIdx + 1) % SCENARIOS.length]);
          setAnalyzing(false);
        }, 1200);
      }
    }, 500);
    return () => clearInterval(id);
  }, [scenarioIdx]);

  const handleAutoOptimize = () => {
    setAnalyzing(true);
    setTimeout(() => {
      setRec({ ...rec, confidence: Math.min(99, rec.confidence + Math.floor(Math.random() * 5)) });
      setAnalyzing(false);
      setApplied(true);
      setTimeout(() => setApplied(false), 2000);
    }, 1500);
  };

  const handleApply = () => {
    setApplied(true);
    setTimeout(() => setApplied(false), 2000);
  };

  const urgencyColor: Record<string, string> = {
    CRITICAL: "#ff00ff", HIGH: t.red, MEDIUM: t.orange, LOW: t.green,
  };
  const classColor: Record<string, string> = {
    HOSTILE: t.red, UNKNOWN: t.orange, FRIENDLY: t.accent,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`
        @keyframes ai-blink { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes ai-scan  { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
        @keyframes ai-spin  { 0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)} }
      `}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.green}06`,
      }}>
        <span style={{ fontSize: 10, color: t.green, fontWeight: 800, letterSpacing: "2px" }}>🤖 AI JAM RECOMMENDATION ENGINE</span>
        {analyzing && (
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 10, height: 10, border: `2px solid ${t.green}`, borderTopColor: "transparent", borderRadius: "50%", animation: "ai-spin 0.8s linear infinite" }} />
            <span style={{ fontSize: 8, color: t.green }}>ANALYZING...</span>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <UrgencyBadge urgency={rec.urgency} />
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 10 }}>

        {/* Detected Threat */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: `${classColor[rec.threatClass]}08`,
          border: `1px solid ${classColor[rec.threatClass]}30`,
        }}>
          <div style={{ fontSize: 8, color: t.muted, letterSpacing: "1px", marginBottom: 6 }}>DETECTED THREAT</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 8,
              background: `${classColor[rec.threatClass]}15`,
              border: `1px solid ${classColor[rec.threatClass]}40`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 18,
            }}>🚁</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, color: classColor[rec.threatClass] }}>{rec.threatType}</div>
              <div style={{ fontSize: 9, color: t.muted, marginTop: 2 }}>{rec.threatProtocol}</div>
            </div>
            <div style={{ flex: 1 }} />
            <span style={{
              fontSize: 8, fontWeight: 700, padding: "2px 8px", borderRadius: 3,
              color: classColor[rec.threatClass], background: `${classColor[rec.threatClass]}18`,
              border: `1px solid ${classColor[rec.threatClass]}40`,
            }}>{rec.threatClass}</span>
          </div>
        </div>

        {/* Confidence Meter */}
        <ConfidenceMeter value={rec.confidence} color={urgencyColor[rec.urgency]} />

        {/* AI Recommendation */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: `${t.green}06`, border: `1px solid ${t.green}25`,
        }}>
          <div style={{ fontSize: 8, color: t.green, letterSpacing: "1px", marginBottom: 8, fontWeight: 800 }}>AI RECOMMENDATION</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { label: "JAMMING MODE", value: rec.jammingMode, color: t.orange, icon: "⚡" },
              { label: "FREQUENCY",    value: rec.frequency,   color: "#a78bfa", icon: "〜" },
              { label: "RF POWER",     value: `${rec.rfPower}%`, color: t.red,  icon: "📡" },
              { label: "ANTENNA DIR",  value: rec.antennaDir,  color: t.accent, icon: "↑" },
            ].map(({ label, value, color, icon }) => (
              <div key={label} style={{
                padding: "7px 9px", borderRadius: 6,
                background: `${color}08`, border: `1px solid ${color}25`,
              }}>
                <div style={{ fontSize: 7, color: t.muted, letterSpacing: "0.5px", marginBottom: 3 }}>{icon} {label}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color }}>{value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Tactical Response */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: `${t.accent}06`, border: `1px solid ${t.accent}20`,
        }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", marginBottom: 6, fontWeight: 800 }}>TACTICAL RESPONSE</div>
          <div style={{ fontSize: 9, color: t.text, lineHeight: 1.6 }}>{rec.tacticalResponse}</div>
        </div>

        {/* Analysis Notes */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: `${t.panel}`, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.muted, letterSpacing: "1px", marginBottom: 6, fontWeight: 800 }}>AI ANALYSIS NOTES</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {rec.analysisNotes.map((note, i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                <span style={{ color: t.green, fontSize: 8, marginTop: 1, flexShrink: 0 }}>▸</span>
                <span style={{ fontSize: 8, color: t.text }}>{note}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={handleApply}
            style={{
              flex: 1, padding: "8px 0", borderRadius: 6, fontSize: 9, fontWeight: 800,
              border: `1px solid ${t.green}60`, background: applied ? `${t.green}30` : `${t.green}15`,
              color: t.green, cursor: "pointer", letterSpacing: "1px",
              transition: "all 0.2s",
            }}
          >{applied ? "✓ APPLIED" : "⚡ APPLY RECOMMENDATION"}</button>
          <button
            onClick={handleAutoOptimize}
            style={{
              padding: "8px 14px", borderRadius: 6, fontSize: 9, fontWeight: 800,
              border: `1px solid ${t.accent}60`, background: `${t.accent}10`,
              color: t.accent, cursor: "pointer", letterSpacing: "1px",
            }}
          >🔄 AUTO OPTIMIZE</button>
        </div>

        {/* Scenario selector */}
        <div style={{ display: "flex", gap: 4 }}>
          {SCENARIOS.map((s, i) => (
            <button
              key={i}
              onClick={() => { setScenarioIdx(i); setRec(SCENARIOS[i]); }}
              style={{
                flex: 1, padding: "4px 0", borderRadius: 4, fontSize: 7, fontWeight: 700,
                border: `1px solid ${scenarioIdx === i ? t.accent + "60" : t.darkBorder}`,
                background: scenarioIdx === i ? `${t.accent}15` : "transparent",
                color: scenarioIdx === i ? t.accent : t.muted, cursor: "pointer",
              }}
            >SCENARIO {i + 1}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
