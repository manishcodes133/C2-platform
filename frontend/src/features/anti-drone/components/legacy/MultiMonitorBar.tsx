/**
 * MultiMonitorBar — launches individual modules in separate browser windows.
 * Each window gets its own full-screen route with live data.
 * "Command Center" button opens all 4 screens at once.
 */
import React, { useCallback } from "react";

interface Screen {
  id:    string;
  label: string;
  route: string;
  color: string;
}

const SCREENS: Screen[] = [
  { id: "radar",  label: "RADAR",  route: "/screen/radar",  color: "#00e5ff" },
  { id: "map",    label: "MAP",    route: "/screen/map",    color: "#4ade80" },
  { id: "events", label: "EVENTS", route: "/screen/events", color: "#a78bfa" },
  { id: "threat", label: "THREAT", route: "/screen/threat", color: "#ef4444" },
];

const WIN_FEATURES = "width=1920,height=1080,resizable=yes,scrollbars=no,toolbar=no,menubar=no";

interface Props {
  border: string;
  muted:  string;
}

export default function MultiMonitorBar({ border, muted }: Props) {
  const openScreen = useCallback((route: string) => {
    window.open(route, `c4i_${route.replace("/", "_")}`, WIN_FEATURES);
  }, []);

  const launchAll = useCallback(() => {
    SCREENS.forEach((s, i) => {
      // Stagger opens slightly so browsers don't block them as a popup burst
      setTimeout(() => window.open(s.route, `c4i_${s.id}`, WIN_FEATURES), i * 150);
    });
  }, []);

  return (
    <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
      <span style={{ fontSize: 8, color: muted, fontWeight: 700, letterSpacing: "0.5px", marginRight: 2 }}>
        SCREENS:
      </span>
      {SCREENS.map((s) => (
        <button
          key={s.id}
          onClick={() => openScreen(s.route)}
          title={`Open ${s.label} in new window`}
          style={{
            padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700,
            cursor: "pointer",
            border: `1px solid ${s.color}40`,
            background: s.color + "10",
            color: s.color,
          }}
        >
          {s.label} ⧉
        </button>
      ))}
      <button
        onClick={launchAll}
        title="Launch all screens (Command Center mode)"
        style={{
          padding: "2px 9px", borderRadius: 4, fontSize: 8, fontWeight: 700,
          cursor: "pointer",
          border: `1px solid rgba(251,191,36,0.5)`,
          background: "rgba(251,191,36,0.1)",
          color: "#fbbf24",
          marginLeft: 2,
        }}
      >
        ⊞ C2 LAUNCH
      </button>
    </div>
  );
}
