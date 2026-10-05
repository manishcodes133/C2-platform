/**
 * RadarPanelControls.tsx — Operator Radar workspace panel visibility controls popover
 * Allows independent toggling of the 6 right-side information workspace panels.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  RotateCcw,
  SlidersHorizontal,
  X,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  RADAR_PANEL_DEFS,
  type RadarPanelId,
  type RadarPanelVisibility,
} from "./radarPanelTypes";

interface RadarPanelControlsProps {
  panelVisibility: RadarPanelVisibility;
  onToggle: (id: RadarPanelId) => void;
  onShowAll: () => void;
  onHideAll: () => void;
  onResetDefaults: () => void;
  visibleCount: number;
  totalCount: number;
}

export default function RadarPanelControls({
  panelVisibility,
  onToggle,
  onShowAll,
  onHideAll,
  onResetDefaults,
  visibleCount,
  totalCount,
}: RadarPanelControlsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popover on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const allVisible = visibleCount === totalCount;
  const allHidden = visibleCount === 0;

  return (
    <div ref={containerRef} style={{ position: "relative", display: "inline-block" }}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Panel Controls: View or hide right-side operator panels"
        title="View or hide right-side operator workspace panels"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "5px 10px",
          borderRadius: 5,
          fontSize: 9,
          fontWeight: 700,
          cursor: "pointer",
          border: `1px solid ${isOpen ? "var(--ad-accent)" : "var(--ad-border)"}`,
          background: isOpen ? "rgba(0,229,255,0.12)" : "transparent",
          color: isOpen ? "var(--ad-accent)" : "var(--ad-text)",
          boxShadow: isOpen ? "0 0 10px rgba(0,229,255,0.2)" : "none",
          transition: "all 0.15s ease",
          lineHeight: 1,
        }}
      >
        <SlidersHorizontal size={13} style={{ color: "var(--ad-accent)" }} />
        <span>PANELS</span>
        <span
          style={{
            fontSize: 8,
            fontFamily: "monospace",
            fontWeight: 800,
            padding: "1px 5px",
            borderRadius: 3,
            background: allHidden
              ? "rgba(255,59,59,0.15)"
              : allVisible
              ? "rgba(0,255,156,0.15)"
              : "rgba(0,229,255,0.15)",
            color: allHidden
              ? "#FF3B3B"
              : allVisible
              ? "#00FF9C"
              : "var(--ad-accent)",
            border: `1px solid ${
              allHidden
                ? "rgba(255,59,59,0.3)"
                : allVisible
                ? "rgba(0,255,156,0.3)"
                : "rgba(0,229,255,0.3)"
            }`,
            letterSpacing: "0.4px",
          }}
        >
          {visibleCount}/{totalCount}
        </span>
      </button>

      {/* Popover Dropdown Menu */}
      {isOpen && (
        <div
          role="menu"
          aria-label="Panel Visibility Controls"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            width: 280,
            background: "var(--ad-panel)",
            border: "1px solid var(--ad-border)",
            borderRadius: 8,
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.5), 0 0 16px rgba(0, 229, 255, 0.08)",
            zIndex: 1200,
            overflow: "hidden",
            animation: "adFadeIn 0.15s ease-out",
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: "10px 12px",
              borderBottom: "1px solid var(--ad-border)",
              background: "linear-gradient(90deg, rgba(0,229,255,0.08) 0%, transparent 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "var(--ad-accent)",
                  boxShadow: "0 0 6px var(--ad-accent)",
                }}
              />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: "var(--ad-text)",
                  letterSpacing: "1px",
                }}
              >
                PANEL CONTROLS
              </span>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              aria-label="Close panel controls"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--ad-text-muted)",
                cursor: "pointer",
                padding: 2,
                display: "flex",
                alignItems: "center",
                lineHeight: 1,
              }}
            >
              <X size={13} />
            </button>
          </div>

          {/* List of Panels */}
          <div style={{ padding: "6px 0", maxHeight: 320, overflowY: "auto" }}>
            {RADAR_PANEL_DEFS.map((def) => {
              const isChecked = panelVisibility[def.id];
              return (
                <div
                  key={def.id}
                  onClick={() => onToggle(def.id)}
                  role="menuitemcheckbox"
                  aria-checked={isChecked}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggle(def.id);
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 12px",
                    cursor: "pointer",
                    transition: "background 0.12s ease",
                    background: isChecked ? "transparent" : "rgba(0,0,0,0.1)",
                    borderLeft: `3px solid ${isChecked ? (def.accent ?? "var(--ad-accent)") : "transparent"}`,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(0, 229, 255, 0.06)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = isChecked ? "transparent" : "rgba(0,0,0,0.1)";
                  }}
                >
                  {/* Checkbox box */}
                  <div
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: 3,
                      border: `1.5px solid ${
                        isChecked ? (def.accent ?? "var(--ad-accent)") : "var(--ad-border)"
                      }`,
                      background: isChecked
                        ? (def.accent ?? "var(--ad-accent)")
                        : "transparent",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      transition: "all 0.15s ease",
                    }}
                  >
                    {isChecked && <Check size={11} color="#05101a" strokeWidth={3.5} />}
                  </div>

                  {/* Label & Description */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: isChecked ? "var(--ad-text)" : "var(--ad-text-muted)",
                        letterSpacing: "0.5px",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span>{def.label}</span>
                    </div>
                    <div
                      style={{
                        fontSize: 8,
                        color: "var(--ad-text-muted)",
                        marginTop: 1,
                        lineHeight: 1.2,
                        textOverflow: "ellipsis",
                        overflow: "hidden",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {def.description}
                    </div>
                  </div>

                  {/* Status indicator */}
                  <div style={{ flexShrink: 0 }}>
                    {isChecked ? (
                      <Eye size={12} style={{ color: def.accent ?? "var(--ad-accent)", opacity: 0.8 }} />
                    ) : (
                      <EyeOff size={12} style={{ color: "var(--ad-text-muted)", opacity: 0.5 }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Actions Footer */}
          <div
            style={{
              padding: "8px 10px",
              borderTop: "1px solid var(--ad-border)",
              background: "rgba(0, 0, 0, 0.15)",
              display: "flex",
              gap: 6,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", gap: 4 }}>
              <button
                onClick={onShowAll}
                title="Show all right-side panels"
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 8,
                  fontWeight: 700,
                  cursor: "pointer",
                  border: "1px solid rgba(0, 255, 156, 0.4)",
                  background: "rgba(0, 255, 156, 0.1)",
                  color: "#00FF9C",
                }}
              >
                SHOW ALL
              </button>

              <button
                onClick={onHideAll}
                title="Hide all right-side panels (maximizes radar grid)"
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 8,
                  fontWeight: 700,
                  cursor: "pointer",
                  border: "1px solid rgba(255, 59, 59, 0.4)",
                  background: "rgba(255, 59, 59, 0.1)",
                  color: "#FF3B3B",
                }}
              >
                HIDE ALL
              </button>
            </div>

            <button
              onClick={onResetDefaults}
              title="Reset all panels to default visibility"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "4px 8px",
                borderRadius: 4,
                fontSize: 8,
                fontWeight: 700,
                cursor: "pointer",
                border: "1px solid var(--ad-border)",
                background: "transparent",
                color: "var(--ad-text-muted)",
              }}
            >
              <RotateCcw size={10} />
              <span>RESET</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
