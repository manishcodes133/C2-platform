import React, { useState } from "react";
import { Layers } from "lucide-react";
import { BASE_MAP_OPTIONS } from "./mapViewConfig";

/**
 * Small dropdown control for picking a base map source, backed by the same
 * BASE_MAP_OPTIONS catalog used on the main Operator Map. A controlled
 * component (parent owns baseMapId) so it can be dropped into any map
 * without pulling in the rest of the Operator Map's toolbar.
 *
 * `isDark` defaults to true so every existing caller keeps its current
 * dark-glass look unchanged; pass `isDark={false}` to blend into a
 * light-themed page instead.
 */
interface BaseMapSelectorProps {
  baseMapId: string;
  onChange: (id: string) => void;
  style?: React.CSSProperties;
  isDark?: boolean;
}

export const BaseMapSelector: React.FC<BaseMapSelectorProps> = ({ baseMapId, onChange, style, isDark = true }) => {
  const [open, setOpen] = useState(false);
  const selected = BASE_MAP_OPTIONS.find((option) => option.id === baseMapId) ?? BASE_MAP_OPTIONS[0];

  return (
    <div style={{ position: "relative", ...style }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Change base map"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 12px",
          borderRadius: 8,
          border: isDark ? "1px solid rgba(55, 65, 81, 0.8)" : "1px solid rgba(203, 213, 225, 0.9)",
          background: isDark ? "rgba(17, 24, 39, 0.88)" : "rgba(255, 255, 255, 0.92)",
          backdropFilter: "blur(8px)",
          color: isDark ? "#f1f5f9" : "#1e293b",
          fontSize: 12,
          fontWeight: 500,
          cursor: "pointer",
          boxShadow: isDark ? "0 4px 12px rgba(0, 0, 0, 0.3)" : "0 4px 12px rgba(15, 23, 42, 0.12)",
          whiteSpace: "nowrap",
        }}
      >
        <Layers size={13} /> {selected.label}
      </button>

      {open && (
        <>
          {/* Click-away backdrop */}
          <div
            onClick={() => setOpen(false)}
            style={{ position: "fixed", inset: 0, zIndex: 999 }}
          />
          <div
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              right: 0,
              zIndex: 1000,
              minWidth: 190,
              background: isDark ? "rgba(15, 23, 42, 0.97)" : "rgba(255, 255, 255, 0.98)",
              backdropFilter: "blur(14px)",
              padding: 6,
              borderRadius: 10,
              border: isDark ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid rgba(56, 189, 248, 0.35)",
              boxShadow: isDark ? "0 10px 25px rgba(0,0,0,0.5)" : "0 10px 25px rgba(15, 23, 42, 0.15)",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: "uppercase",
                color: isDark ? "#38bdf8" : "#0284c7",
                padding: "4px 8px 2px",
                letterSpacing: "0.5px",
              }}
            >
              Base Map
            </div>
            {BASE_MAP_OPTIONS.map((opt) => {
              const isSelected = baseMapId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onChange(opt.id);
                    setOpen(false);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    borderRadius: 6,
                    background: isSelected
                      ? (isDark ? "rgba(56, 189, 248, 0.2)" : "rgba(2, 132, 199, 0.12)")
                      : "transparent",
                    border: isSelected
                      ? (isDark ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid rgba(2, 132, 199, 0.35)")
                      : "1px solid transparent",
                    color: isSelected ? (isDark ? "#38bdf8" : "#0284c7") : (isDark ? "#f1f5f9" : "#1e293b"),
                    fontSize: 12,
                    fontWeight: isSelected ? 600 : 400,
                    cursor: "pointer",
                    textAlign: "left",
                    whiteSpace: "nowrap",
                    transition: "all 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.background = isDark
                        ? "rgba(255, 255, 255, 0.08)"
                        : "rgba(15, 23, 42, 0.06)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) e.currentTarget.style.background = "transparent";
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default BaseMapSelector;
