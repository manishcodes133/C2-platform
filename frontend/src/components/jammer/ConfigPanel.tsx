import React, { useState, useEffect } from "react";
import type { JammerConfig } from "../../services/jammer/jammerApi";
import { useJammerTheme } from "../../context/JammerThemeContext";

export default function ConfigPanel({
  config,
  onSave,
}: {
  config: JammerConfig | null;
  onSave: (cfg: Partial<JammerConfig>) => void;
}) {
  const { t } = useJammerTheme();
  const [local, setLocal] = useState<Partial<JammerConfig>>({});

  useEffect(() => {
    if (config) setLocal(config);
  }, [config]);

  if (!config) return null;

  const fieldStyle: React.CSSProperties = {
    display: "flex", flexDirection: "column", gap: 4,
    padding: "8px 12px",
    background: "var(--j-config-field-bg, rgba(0,0,0,0.3))",
    borderRadius: 6,
    border: `1px solid ${t.darkBorder}`,
    transition: "background 0.3s, border-color 0.3s",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 9, color: t.muted,
    letterSpacing: "1px", textTransform: "uppercase",
  };

  const inputStyle: React.CSSProperties = {
    background: "transparent",
    border: "none",
    color: t.text,
    fontSize: 12, fontWeight: 600,
    outline: "none",
  };

  const selectStyle: React.CSSProperties = {
    background: "var(--j-config-field-bg, transparent)",
    border: "none",
    color: t.text,
    fontSize: 12, fontWeight: 600,
    outline: "none",
    cursor: "pointer",
  };

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.panelBorder}`,
      borderRadius: t.panelRadius,
      padding: 20,
      display: "flex", flexDirection: "column", gap: 12,
      boxShadow: t.cardShadow,
      transition: "background 0.3s, border-color 0.3s",
    }}>
      <div style={{
        fontSize: 10, color: t.accent,
        letterSpacing: "2px", textTransform: "uppercase", fontWeight: 700,
      }}>
        Jammer Configuration
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {/* Frequency Hopping toggle */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          ...fieldStyle,
        }}>
          <span style={{ fontSize: 11, color: t.text }}>Frequency Hopping</span>
          <button
            onClick={() => setLocal({ ...local, frequency_hopping: !local.frequency_hopping })}
            style={{
              width: 36, height: 20, borderRadius: 10,
              border: `1px solid ${local.frequency_hopping ? t.accent + "60" : t.darkBorder}`,
              cursor: "pointer",
              background: local.frequency_hopping ? `${t.accent}25` : "var(--j-toggle-off-bg)",
              position: "relative",
              transition: "background 0.3s, border-color 0.3s",
            }}
          >
            <span style={{
              position: "absolute", top: 2,
              left: local.frequency_hopping ? 18 : 2,
              width: 14, height: 14, borderRadius: "50%",
              background: local.frequency_hopping ? t.accent : "var(--j-toggle-dot-off)",
              transition: "left 0.3s, background 0.3s",
              display: "block",
              boxShadow: local.frequency_hopping ? `0 0 6px ${t.accent}` : "none",
            }} />
          </button>
        </div>

        {/* Hop Rate */}
        <div style={fieldStyle}>
          <label style={labelStyle}>Hop Rate (hops/s)</label>
          <input
            type="number"
            value={local.hop_rate ?? 100}
            onChange={(e) => setLocal({ ...local, hop_rate: Number(e.target.value) })}
            style={inputStyle}
          />
        </div>

        {/* Dwell Time */}
        <div style={fieldStyle}>
          <label style={labelStyle}>Dwell Time (ms)</label>
          <input
            type="number"
            value={local.dwell_time ?? 10}
            onChange={(e) => setLocal({ ...local, dwell_time: Number(e.target.value) })}
            style={inputStyle}
          />
        </div>

        {/* Amplitude */}
        <div style={fieldStyle}>
          <label style={labelStyle}>Amplitude (%)</label>
          <input
            type="number"
            value={local.amplitude ?? 75}
            onChange={(e) => setLocal({ ...local, amplitude: Number(e.target.value) })}
            style={inputStyle}
          />
        </div>

        {/* Modulation */}
        <div style={fieldStyle}>
          <label style={labelStyle}>Modulation</label>
          <select
            value={local.modulation ?? "FM"}
            onChange={(e) => setLocal({ ...local, modulation: e.target.value })}
            style={selectStyle}
          >
            {["FM", "AM", "PM", "QAM", "PSK"].map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {/* Polarization */}
        <div style={fieldStyle}>
          <label style={labelStyle}>Polarization</label>
          <select
            value={local.polarization ?? "LINEAR"}
            onChange={(e) => setLocal({ ...local, polarization: e.target.value })}
            style={selectStyle}
          >
            {["LINEAR", "CIRCULAR", "ELLIPTICAL"].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      <button
        onClick={() => onSave(local)}
        style={{
          padding: "10px 16px", borderRadius: 7,
          border: `1px solid ${t.accent}`,
          background: `${t.accent}15`,
          color: t.accent,
          fontSize: 12, fontWeight: 700,
          cursor: "pointer",
          transition: "all 0.2s",
          letterSpacing: "1px",
          boxShadow: `0 0 8px ${t.accent}20`,
        }}
      >
        SAVE CONFIGURATION
      </button>
    </div>
  );
}
