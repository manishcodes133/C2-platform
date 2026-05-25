import React from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";

export default function JammerStatusCard({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.panelBorder}`,
      borderRadius: t.panelRadius,
      padding: "12px 14px",
      display: "flex", flexDirection: "column", gap: 10,
      position: "relative", overflow: "hidden",
      boxShadow: t.cardShadow,
      transition: "background 0.3s, border-color 0.3s",
    }}>
      <style>{`
        @keyframes j-status-pulse {
          0%,100% { box-shadow: 0 0 8px ${t.green}, 0 0 16px ${t.green}30; }
          50%      { box-shadow: 0 0 14px ${t.green}, 0 0 28px ${t.green}50; }
        }
      `}</style>

      {/* Background glow orb */}
      <div style={{
        position: "absolute", top: -30, right: -30,
        width: 80, height: 80, borderRadius: "50%",
        background: `radial-gradient(circle, ${t.accent}12 0%, transparent 70%)`,
        pointerEvents: "none",
      }} />

      {/* Section label */}
      <div style={{
        fontSize: 9, color: t.accent,
        letterSpacing: "2px", textTransform: "uppercase", fontWeight: 700,
      }}>
        System Status
      </div>

      {/* Status ring */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}>
        <div style={{
          width: 44, height: 44, borderRadius: "50%",
          border: `2px solid ${t.green}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          animation: "j-status-pulse 2s infinite",
          background: `${t.green}10`,
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={t.green} strokeWidth="2.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <div style={{ fontSize: 14, fontWeight: 800, color: t.green, letterSpacing: "3px" }}>
          ACTIVE
        </div>
        <div style={{ fontSize: 9, color: t.green, opacity: 0.75 }}>
          OPERATIONAL · NO ERRORS
        </div>
      </div>

      {/* Metrics grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
        {[
          { label: "Power", value: `${telemetry?.power_output?.toFixed(1) ?? "—"}%`,  color: t.orange },
          { label: "Temp",  value: `${telemetry?.system_temp?.toFixed(1)  ?? "—"}°C`, color: t.accent },
        ].map(({ label, value, color }) => (
          <div key={label} style={{
            background: t.panelSecondary,
            borderRadius: 5, padding: "5px 8px",
            textAlign: "center",
            border: `1px solid ${t.darkBorder}`,
            transition: "background 0.3s, border-color 0.3s",
          }}>
            <div style={{
              fontSize: 8, color: t.muted,
              letterSpacing: "1px", textTransform: "uppercase",
            }}>
              {label}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color }}>{value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
