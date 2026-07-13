import React, { useState } from "react";

export interface TopologyDebugOptions {
  showPoints: boolean;
  showLabels: boolean;
}

interface Props {
  options: TopologyDebugOptions;
  onChange: (options: TopologyDebugOptions) => void;
}

export default function TopologyDebugControl({ options, onChange }: Props) {
  const [collapsed, setCollapsed] = useState(false);

  const toggle = (key: keyof TopologyDebugOptions) => {
    onChange({ ...options, [key]: !options[key] });
  };

  return (
    <div
      style={{
        position: "absolute",
        top: 20,
        left: 20,
        zIndex: 1000,
        background: "rgba(18, 25, 38, 0.85)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: "1px solid #1e88e5",
        borderRadius: 8,
        boxShadow: "0 4px 12px rgba(0,0,0,0.5)",
        color: "#fff",
        fontSize: 13,
        minWidth: 200,
        fontFamily: "'Inter', 'Segoe UI', sans-serif",
        overflow: "hidden",
        pointerEvents: "auto", // prevent map drag
      }}
      onClick={(e) => e.stopPropagation()} // prevent map click
      onDoubleClick={(e) => e.stopPropagation()} // prevent map double click zoom
      onWheel={(e) => e.stopPropagation()} // prevent map zoom
    >
      {/* Header / Toggle Button */}
      <div 
        onClick={() => setCollapsed(!collapsed)}
        style={{ 
          display: "flex", 
          alignItems: "center", 
          padding: "12px 16px",
          cursor: "pointer",
          fontWeight: 600,
          color: "#00e5ff",
          userSelect: "none",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          fontSize: 12,
        }}
      >
        <span style={{ marginRight: 8, display: "flex", alignItems: "center", width: 12, fontSize: 10 }}>
          {collapsed ? "▶" : "▼"}
        </span>
        Topology Debug
      </div>

      {/* Expandable Content */}
      <div 
        style={{ 
          maxHeight: collapsed ? 0 : 120,
          opacity: collapsed ? 0 : 1,
          transition: "max-height 250ms ease-in-out, opacity 250ms ease-in-out",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "0 16px 16px 36px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", color: "#e2e8f0" }}>
            <input 
              type="checkbox" 
              checked={options.showPoints} 
              onChange={() => toggle("showPoints")} 
              style={{ cursor: "pointer", accentColor: "#1e88e5" }}
            />
            Show Point Numbers
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", color: "#e2e8f0" }}>
            <input 
              type="checkbox" 
              checked={options.showLabels} 
              onChange={() => toggle("showLabels")} 
              style={{ cursor: "pointer", accentColor: "#1e88e5" }}
            />
            Show Zone Labels
          </label>
        </div>
      </div>
    </div>
  );
}
