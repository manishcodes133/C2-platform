import React, { useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";

type Action = "full-power" | "silent" | "emergency" | "default";

export default function QuickActionsPanel({ onAction }: { onAction: (a: Action) => void }) {
  const { t } = useJammerTheme();
  const [loading, setLoading] = useState<Action | null>(null);

  const ACTIONS: { id: Action; label: string; color: string; desc: string }[] = [
    { id: "full-power", label: "Full Power",     color: t.orange, desc: "Max output all bands"    },
    { id: "silent",     label: "Silent Mode",    color: t.accent, desc: "Suppress all emissions"  },
    { id: "emergency",  label: "Emergency Stop", color: t.red,    desc: "Halt system immediately" },
    { id: "default",    label: "Default Config", color: t.green,  desc: "Restore factory settings"},
  ];

  const handle = async (id: Action) => {
    setLoading(id);
    await onAction(id);
    setTimeout(() => setLoading(null), 800);
  };

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.panelBorder}`,
      borderRadius: t.panelRadius,
      padding: "12px 14px",
      display: "flex", flexDirection: "column", gap: 10,
      boxShadow: t.cardShadow,
      transition: "background 0.3s, border-color 0.3s",
    }}>
      <div style={{
        fontSize: 9, color: t.accent,
        letterSpacing: "2px", textTransform: "uppercase", fontWeight: 700,
      }}>
        Quick Actions
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        {ACTIONS.map(({ id, label, color, desc }) => (
          <button
            key={id}
            onClick={() => handle(id)}
            disabled={loading === id}
            style={{
              background: `${color}10`,
              border: `1px solid ${color}60`,
              borderRadius: 6,
              padding: "10px 8px",
              cursor: "pointer",
              color,
              fontSize: 10, fontWeight: 700,
              letterSpacing: "0.5px",
              transition: "all 0.2s",
              opacity: loading === id ? 0.6 : 1,
              boxShadow: loading === id ? `0 0 10px ${color}40` : "none",
              display: "flex", flexDirection: "column", gap: 4, alignItems: "center",
            }}
          >
            <span>{loading === id ? "…" : label}</span>
            <span style={{ fontSize: 8, color: `${color}88`, fontWeight: 400 }}>{desc}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
