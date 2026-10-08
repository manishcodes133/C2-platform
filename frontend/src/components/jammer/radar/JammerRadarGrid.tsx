/**
 * JammerRadarGrid — Dynamic multi-radar tactical grid layout for Jammer EW Control System
 * 
 * Responsive grid logic:
 *   1 radar  → 1x1 (full-size single scope)
 *   2 radars → 1x2 (side-by-side)
 *   3 radars → 2x2 balanced (top: 2 radars, bottom: 1 radar centered)
 *   4 radars → 2x2 (full grid)
 * 
 * Features:
 *   ✓ Dynamic layout calculation
 *   ✓ Independent radar rendering per cell
 *   ✓ Independent sweep + animation
 *   ✓ Shared telemetry data
 *   ✓ Performance optimized (useMemo, React.memo)
 *   ✓ Jammer theme integration
 */

import React, { useMemo } from "react";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";
import JammerRadarCell from "./JammerRadarCell";
import type { JammerRadarNode } from "./useJammerMultiRadar";
import { JAMMER_RADAR_COLORS } from "./useJammerMultiRadar";
import { useJammerTheme } from "../../../context/JammerThemeContext";

export interface JammerRadarGridProps {
  selectedRadarIds: Set<string>;
  radars: JammerRadarNode[];
  telemetry: JammerTelemetry | null;
}

interface GridLayout {
  cols: number;
  rows: number;
  radarIds: string[];
}

/**
 * Calculate responsive grid layout based on selected radar count
 */
function calculateLayout(selectedIds: Set<string>): GridLayout {
  const count = selectedIds.size;
  const radarIds = Array.from(selectedIds);

  if (count === 1) {
    return { cols: 1, rows: 1, radarIds };
  }
  if (count === 2) {
    return { cols: 2, rows: 1, radarIds };
  }
  if (count === 3) {
    // 2x2 with centered bottom radar
    return { cols: 2, rows: 2, radarIds };
  }
  // 4 radars → 2x2 grid
  return { cols: 2, rows: 2, radarIds };
}

export default React.memo(function JammerRadarGrid({
  selectedRadarIds,
  radars,
  telemetry,
}: JammerRadarGridProps) {
  const { t, mode } = useJammerTheme();

  // Calculate responsive layout
  const layout = useMemo(() => calculateLayout(selectedRadarIds), [selectedRadarIds]);

  // Get radar info for each selected radar
  const radarsList = useMemo(() => {
    return layout.radarIds.map((id) => radars.find((r) => r.id === id)!).filter(Boolean);
  }, [layout.radarIds, radars]);

  // CSS grid responsive sizing
  const containerStyle: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: `repeat(${layout.cols}, 1fr)`,
    gridTemplateRows: `repeat(${layout.rows}, 1fr)`,
    gap: "10px",
    flex: 1,
    overflow: "hidden",
    padding: "10px",
    background: t.panel,
    borderRadius: 8,
    border: `1px solid ${t.border}`,
    minHeight: 0,
    transition: "background 0.25s ease, border-color 0.25s ease",
  };

  // Special centering for 3-radar layout
  const getCellStyle = (index: number): React.CSSProperties | undefined => {
    if (layout.radarIds.length === 3 && index === 2) {
      // Center the 3rd radar in a 2x2 grid
      return {
        gridColumn: "1 / 2",
        gridRow: "2 / 3",
      };
    }
    return undefined;
  };

  return (
    <div style={containerStyle}>
      {radarsList.map((radar, idx) => {
        const radarId = layout.radarIds[idx];
        const color = JAMMER_RADAR_COLORS[radarId] ?? "#00E5FF";

        return (
          <JammerRadarCell
            key={radarId}
            radarId={radarId}
            radarName={radar.name}
            radarColor={color}
            telemetry={telemetry}
            isDark={mode === "dark"}
            style={getCellStyle(idx)}
          />
        );
      })}
    </div>
  );
});
