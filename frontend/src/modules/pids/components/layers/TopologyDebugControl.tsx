import React, { useState, useRef, useEffect } from "react";

export interface TopologyDebugOptions {
  showPoints: boolean;
  showLabels: boolean;
}

interface Props {
  options: TopologyDebugOptions;
  onChange: (options: TopologyDebugOptions) => void;
  style?: React.CSSProperties;
}

export default function TopologyDebugControl({ options, onChange, style }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const toggle = (key: keyof TopologyDebugOptions) => {
    onChange({ ...options, [key]: !options[key] });
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        display: "inline-block",
        ...style,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "3px 8px",
          background: isOpen ? "rgba(30, 136, 229, 0.25)" : "rgba(30, 41, 59, 0.7)",
          border: `1px solid ${isOpen ? "#00e5ff" : "rgba(30, 136, 229, 0.4)"}`,
          borderRadius: 5,
          color: "#00e5ff",
          fontSize: 10,
          fontWeight: 600,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          cursor: "pointer",
          userSelect: "none",
          transition: "all 150ms ease",
          boxShadow: isOpen ? "0 0 8px rgba(0, 229, 255, 0.3)" : "none",
        }}
        title="Toggle Topology Debug Options"
      >
        <span>Topology Debug</span>
        <span style={{ fontSize: 8, opacity: 0.8 }}>{isOpen ? "▲" : "▼"}</span>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            zIndex: 1200,
            background: "rgba(15, 23, 42, 0.95)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            border: "1px solid rgba(30, 136, 229, 0.5)",
            borderRadius: 6,
            padding: "8px 12px",
            minWidth: 170,
            boxShadow: "0 8px 24px rgba(0,0,0,0.6)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              color: "#e2e8f0",
              fontSize: 11,
              fontWeight: 500,
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={options.showPoints}
              onChange={() => toggle("showPoints")}
              style={{ cursor: "pointer", accentColor: "#1e88e5" }}
            />
            <span>Show Point Numbers</span>
          </label>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              color: "#e2e8f0",
              fontSize: 11,
              fontWeight: 500,
              userSelect: "none",
            }}
          >
            <input
              type="checkbox"
              checked={options.showLabels}
              onChange={() => toggle("showLabels")}
              style={{ cursor: "pointer", accentColor: "#1e88e5" }}
            />
            <span>Show Zone Labels</span>
          </label>
        </div>
      )}
    </div>
  );
}
