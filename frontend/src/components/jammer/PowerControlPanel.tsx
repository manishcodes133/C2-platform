import React from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import type { FrequencyBand } from "../../services/jammer/jammerApi";
import { useJammerTheme } from "../../context/JammerThemeContext";

function VBar({ value, label, color, t }: { value: number; label: string; color: string; t: any }) {
  const SCALE = [100, 75, 50, 25, 0];
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: 100, paddingBottom: 3 }}>
          {SCALE.map((s) => (
            <span key={s} style={{ fontSize: 8, color: t.powerTickLabel, lineHeight: 1.2, fontWeight: 500, letterSpacing: "0.02em" }}>{s}</span>
          ))}
        </div>
        <div style={{ 
          width: 20, 
          height: 100, 
          background: t.powerTrackBg, 
          border: `1px solid ${t.powerTrackBorder}`, 
          borderRadius: 8, 
          position: "relative", 
          overflow: "hidden",
          transition: "all 0.25s ease"
        }}>
          {[25, 50, 75].map((tick) => (
            <div key={tick} style={{ 
              position: "absolute", 
              left: 0, 
              right: 0, 
              bottom: `${tick}%`, 
              height: 1, 
              background: t.powerTickColor 
            }} />
          ))}
          <div style={{ 
            position: "absolute", 
            bottom: 0, 
            left: 0, 
            right: 0, 
            height: `${value}%`, 
            background: `linear-gradient(180deg, ${t.powerBarFill0} 0%, ${t.powerBarFill100} 100%)`, 
            boxShadow: `0 0 12px ${color}40`,
            transition: "height 0.6s ease" 
          }} />
          <div style={{ 
            position: "absolute", 
            bottom: `${value}%`, 
            left: 0, 
            right: 0, 
            height: 3, 
            background: "#ffffff", 
            boxShadow: `0 0 10px rgba(0,217,255,0.18)`, 
            transition: "bottom 0.6s ease" 
          }} />
        </div>
      </div>
      <span style={{ 
        fontSize: 8, 
        color: t.powerTickLabel, 
        letterSpacing: "0.05em", 
        textTransform: "uppercase", 
        fontWeight: 600 
      }}>{label}</span>
    </div>
  );
}

function DonutChart({ jammerPct, t }: { jammerPct: number; t: any }) {
  const R = 34, STROKE = 8, circ = 2 * Math.PI * R;
  const jDash = (jammerPct / 100) * circ;
  const sDash = circ - jDash;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
      <div style={{ 
        position: "relative", 
        width: 84, 
        height: 84,
        transition: "transform 0.2s ease"
      }}>
        <svg width="84" height="84" viewBox="0 0 84 84" style={{ transform: "rotate(-90deg)" }}>
          <circle cx="42" cy="42" r={R} fill="none" stroke={t.powerGaugeTrack} strokeWidth={STROKE} />
          <circle cx="42" cy="42" r={R} fill="none" stroke={t.powerGaugeFill0} strokeWidth={STROKE}
            strokeDasharray={`${sDash} ${jDash}`} strokeDashoffset={-jDash}
            style={{ filter: `drop-shadow(${t.powerGaugeGlow})`, transition: "stroke-dasharray 0.6s ease" }} />
          <circle cx="42" cy="42" r={R} fill="none" stroke={t.powerGaugeFill100} strokeWidth={STROKE}
            strokeDasharray={`${jDash} ${sDash}`}
            style={{ filter: `drop-shadow(0 0 14px rgba(255,159,26,0.12))`, transition: "stroke-dasharray 0.6s ease" }} />
        </svg>
        <div style={{ 
          position: "absolute", 
          inset: 0, 
          display: "flex", 
          flexDirection: "column", 
          alignItems: "center", 
          justifyContent: "center",
          background: t.powerGaugeCenterBg,
          borderRadius: "50%"
        }}>
          <span style={{ 
            fontSize: 16, 
            fontWeight: 700, 
            color: t.powerValueWhite, 
            lineHeight: 1,
            letterSpacing: "0.04em"
          }}>{jammerPct.toFixed(0)}</span>
          <span style={{ fontSize: 8, color: t.powerLabelSecondary, fontWeight: 500 }}>%</span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
        {[
          { label: "JAMMER", color: t.powerDistJammer, pct: jammerPct }, 
          { label: "SYSTEM", color: t.powerDistSystem, pct: 100 - jammerPct }
        ].map(({ label, color, pct }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ 
              width: 6, 
              height: 6, 
              borderRadius: 2, 
              background: color, 
              flexShrink: 0, 
              boxShadow: `0 0 6px ${color}60` 
            }} />
            <span style={{ fontSize: 8, color: t.powerLabelSecondary, flex: 1, fontWeight: 500, letterSpacing: "0.03em" }}>{label}</span>
            <span style={{ fontSize: 9, fontWeight: 700, color: t.powerDistLabel }}>{pct.toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PowerControlPanel({ telemetry, bands }: { telemetry: JammerTelemetry | null; bands: FrequencyBand[] }) {
  const { t } = useJammerTheme();
  const power = telemetry?.power_output ?? 0;
  const safeBands = Array.isArray(bands) ? bands : [];
  const activeBands = safeBands.filter((b) => b.is_enabled);
  const avgBandPwr = activeBands.length > 0 ? activeBands.reduce((s, b) => s + b.power_percentage, 0) / activeBands.length : power;
  const jammerPct = Math.min(100, Math.max(0, avgBandPwr));

  return (
    <div style={{ 
      background: t.powerPanelBg, 
      border: `1px solid ${t.powerPanelBorder}`, 
      borderRadius: "14px", 
      padding: "14px 16px", 
      display: "flex", 
      flexDirection: "column", 
      gap: 14, 
      boxShadow: t.powerPanelShadow,
      transition: "background-color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease"
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ 
          fontSize: 10, 
          color: t.powerLabelPrimary, 
          letterSpacing: "0.12em", 
          textTransform: "uppercase", 
          fontWeight: 700 
        }}>Power Control</span>
        <span style={{ 
          fontSize: 9, 
          color: t.powerLabelSecondary, 
          fontWeight: 600,
          letterSpacing: "0.05em"
        }}>{activeBands.length} BANDS</span>
      </div>
      
      <div style={{ textAlign: "center" }}>
        <div style={{ 
          fontSize: "clamp(28px, 2vw, 42px)", 
          fontWeight: 700, 
          color: t.powerValueWhite, 
          lineHeight: 1, 
          letterSpacing: "0.04em",
          textShadow: "0 0 10px rgba(255,170,0,0.18)"
        }}>
          {power.toFixed(1)}<span style={{ fontSize: "clamp(14px, 1vw, 18px)", color: t.powerLabelSecondary, marginLeft: 4, fontWeight: 500 }}>%</span>
        </div>
        <div style={{ 
          fontSize: 9, 
          color: t.powerLabelSecondary, 
          letterSpacing: "0.1em", 
          marginTop: 4, 
          fontWeight: 600 
        }}>TOTAL POWER</div>
      </div>
      
      <div style={{ display: "flex", justifyContent: "space-around", alignItems: "flex-end", gap: 10 }}>
        <VBar value={power} label="RF OUT" color={t.powerDistJammer} t={t} />
        <VBar value={jammerPct} label="JAMMER" color={t.powerDistJammer} t={t} />
        <DonutChart jammerPct={jammerPct} t={t} />
      </div>
      
      <div style={{ 
        height: 5, 
        background: t.powerTrackBg, 
        borderRadius: 3, 
        overflow: "hidden",
        border: `1px solid ${t.powerTrackBorder}`
      }}>
        <div style={{ 
          height: "100%", 
          width: `${power}%`, 
          background: `linear-gradient(90deg, ${t.powerDistSystem}, ${t.powerDistJammer})`, 
          transition: "width 0.5s ease", 
          boxShadow: `0 0 10px rgba(0,180,255,0.08)` 
        }} />
      </div>
    </div>
  );
}