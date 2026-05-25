/**
 * JammerRadarSelector — Radar selection panel for Jammer EW Control System
 * 
 * Provides UI controls for selecting which radars to display in the multi-radar grid.
 * Supports SINGLE, MULTI, and ALL selection modes.
 * 
 * Features:
 *   ✓ Checkbox-based radar selection
 *   ✓ Mode selector (SINGLE/MULTI/ALL)
 *   ✓ Status indicators (LIVE/OFFLINE/STANDBY)
 *   ✓ Target count display
 *   ✓ Select All / Clear All buttons
 *   ✓ Jammer theme integration
 */

import React from "react";
import type { JammerRadarNode, JammerSelectionMode } from "./useJammerMultiRadar";
import { useJammerTheme } from "../../../context/JammerThemeContext";

interface JammerRadarSelectorProps {
  radars: JammerRadarNode[];
  selectedIds: Set<string>;
  selMode: JammerSelectionMode;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onSetMode: (m: JammerSelectionMode) => void;
  telemetry: any;
}

const STATUS_COLOR: Record<string, string> = {
  LIVE: "#00FF9C",
  OFFLINE: "#FF3B3B",
  STANDBY: "#FFD700",
  CONNECTING: "#00E5FF",
};

export default function JammerRadarSelector({
  radars,
  selectedIds,
  selMode,
  onToggle,
  onSelectAll,
  onClearAll,
  onSetMode,
  telemetry,
}: JammerRadarSelectorProps) {
  const { t, mode } = useJammerTheme();

  const panelStyle: React.CSSProperties = {
    background: t.panel,
    border: `1px solid ${t.border}`,
    borderRadius: 8,
    overflow: "hidden",
    flexShrink: 0,
    transition: "background 0.25s ease, border-color 0.25s ease",
  };

  const headerStyle: React.CSSProperties = {
    padding: "6px 12px",
    borderBottom: `1px solid ${t.border}`,
    background: "rgba(0,213,255,0.04)",
    display: "flex",
    alignItems: "center",
    gap: 8,
  };

  const dotStyle: React.CSSProperties = {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: t.accent,
    boxShadow: `0 0 6px ${t.accent}`,
  };

  const titleStyle: React.CSSProperties = {
    fontSize: 10,
    fontWeight: 700,
    color: t.text,
    letterSpacing: "1.2px",
  };

  const modeSelectorStyle: React.CSSProperties = {
    display: "flex",
    gap: 4,
    padding: "6px 10px",
    borderBottom: `1px solid ${t.border}`,
  };

  const modeButtonStyle = (isActive: boolean): React.CSSProperties => ({
    flex: 1,
    padding: "3px 0",
    borderRadius: 4,
    fontSize: 8,
    fontWeight: 700,
    cursor: "pointer",
    letterSpacing: "0.5px",
    border: `1px solid ${isActive ? t.accent + "80" : t.border}`,
    background: isActive ? "rgba(0,213,255,0.12)" : "transparent",
    color: isActive ? t.accent : t.muted,
    transition: "all 0.2s ease",
  });

  const radarListStyle: React.CSSProperties = {
    padding: "6px 10px",
  };

  const radarItemStyle = (isSelected: boolean, isOffline: boolean, color: string): React.CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "5px 4px",
    borderRadius: 5,
    marginBottom: 2,
    cursor: isOffline ? "not-allowed" : "pointer",
    background: isSelected ? `${color}12` : "transparent",
    border: `1px solid ${isSelected ? color + "40" : "transparent"}`,
    opacity: isOffline ? 0.45 : 1,
    transition: "all 0.2s ease",
  });

  const checkboxStyle = (isSelected: boolean, color: string): React.CSSProperties => ({
    width: 14,
    height: 14,
    borderRadius: 3,
    flexShrink: 0,
    border: `1.5px solid ${isSelected ? color : t.muted}`,
    background: isSelected ? color : "transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: isSelected ? `0 0 6px ${color}` : "none",
  });

  const radarNameStyle = (isSelected: boolean, color: string): React.CSSProperties => ({
    fontSize: 10,
    color: isSelected ? color : t.muted,
    fontWeight: isSelected ? 700 : 400,
    flex: 1,
  });

  const targetCountStyle = (isSelected: boolean, color: string): React.CSSProperties => ({
    fontSize: 8,
    color: isSelected ? color : t.muted,
    fontFamily: "monospace",
    marginRight: 4,
  });

  const statusBadgeStyle = (status: string): React.CSSProperties => ({
    fontSize: 7,
    fontWeight: 700,
    letterSpacing: "0.5px",
    color: STATUS_COLOR[status] ?? t.muted,
    background: (STATUS_COLOR[status] ?? t.muted) + "18",
    border: `1px solid ${(STATUS_COLOR[status] ?? t.muted)}40`,
    padding: "1px 5px",
    borderRadius: 3,
  });

  const actionButtonsStyle: React.CSSProperties = {
    display: "flex",
    gap: 4,
    padding: "4px 10px 8px",
  };

  const actionButtonStyle = (isPrimary: boolean): React.CSSProperties => ({
    flex: 1,
    padding: "4px 0",
    borderRadius: 4,
    fontSize: 8,
    fontWeight: 700,
    cursor: "pointer",
    border: isPrimary ? `1px solid ${t.accent}40` : `1px solid ${t.border}`,
    background: isPrimary ? "rgba(0,213,255,0.06)" : "transparent",
    color: isPrimary ? t.accent : t.muted,
    transition: "all 0.2s ease",
  });

  // Get threat count for each radar
  const getThreatCount = (radarId: string): number => {
    const threats = telemetry?.threats ?? [];
    // For jammer telemetry, all threats are shown on all radars
    // In a real implementation, you'd filter by radar_id
    return threats.length;
  };

  return (
    <div style={panelStyle}>
      {/* Header */}
      <div style={headerStyle}>
        <div style={dotStyle} />
        <span style={titleStyle}>RADAR SYSTEMS</span>
      </div>

      {/* Mode selector */}
      <div style={modeSelectorStyle}>
        {(["SINGLE", "MULTI", "ALL"] as JammerSelectionMode[]).map((m) => (
          <button
            key={m}
            onClick={() => onSetMode(m)}
            style={modeButtonStyle(selMode === m)}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Radar list */}
      <div style={radarListStyle}>
        {radars.map((r) => {
          const isSelected = selectedIds.has(r.id);
          const isOffline = r.status === "OFFLINE";
          const threatCount = getThreatCount(r.id);

          return (
            <div
              key={r.id}
              onClick={() => !isOffline && onToggle(r.id)}
              style={radarItemStyle(isSelected, isOffline, r.color)}
            >
              {/* Checkbox */}
              <div style={checkboxStyle(isSelected, r.color)}>
                {isSelected && (
                  <span style={{ fontSize: 9, color: "#061726", fontWeight: 900, lineHeight: 1 }}>
                    ✓
                  </span>
                )}
              </div>

              {/* Name */}
              <span style={radarNameStyle(isSelected, r.color)}>{r.name}</span>

              {/* Target count */}
              <span style={targetCountStyle(isSelected, r.color)}>{threatCount}</span>

              {/* Status badge */}
              <span style={statusBadgeStyle(r.status)}>{r.status}</span>
            </div>
          );
        })}
      </div>

      {/* Select All / Clear All */}
      <div style={actionButtonsStyle}>
        <button onClick={onSelectAll} style={actionButtonStyle(true)}>
          SELECT ALL
        </button>
        <button onClick={onClearAll} style={actionButtonStyle(false)}>
          CLEAR
        </button>
      </div>
    </div>
  );
}
