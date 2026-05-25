/**
 * RadarGrid — Dynamic multi-radar tactical grid layout
 *
 * Layout:
 *   1 radar  → 1×1 full scope
 *   2 radars → 1×2 side-by-side
 *   3 radars → 2×2 with bottom radar centered
 *   4 radars → 2×2 command grid
 */
import React, { useMemo, useCallback } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import RadarCell from "./RadarCell";
import type { RadarNode } from "./useMultiRadar";
import { RADAR_COLORS } from "./useMultiRadar";
import "./radar-grid.css";

export interface RadarGridProps {
  selectedRadarIds: Set<string>;
  radars: RadarNode[];
  targets: DroneTarget[];
  radarData?: Record<string, DroneTarget[]>;
  lockedTarget: string | null;
  onLock: (id: string) => void;
  display: {
    grid: boolean;
    rings: boolean;
    tracks: boolean;
    weather: boolean;
    is3D: boolean;
    history: boolean;
  };
  mode: string;
  rangeKm: number;
  onRangeChange: (r: number) => void;
  isDark: boolean;
}

interface GridLayout {
  cols: number;
  rows: number;
  radarIds: string[];
  layoutClass: string;
}

function calculateLayout(selectedIds: Set<string>): GridLayout {
  const count = selectedIds.size;
  const radarIds = Array.from(selectedIds);

  if (count === 1) {
    return { cols: 1, rows: 1, radarIds, layoutClass: "ad-radar-grid--1" };
  }
  if (count === 2) {
    return { cols: 2, rows: 1, radarIds, layoutClass: "ad-radar-grid--2" };
  }
  if (count === 3) {
    return { cols: 2, rows: 2, radarIds, layoutClass: "ad-radar-grid--3" };
  }
  return { cols: 2, rows: 2, radarIds, layoutClass: "ad-radar-grid--4" };
}

function filterTargetsByRadar(targets: DroneTarget[], radarId: string): DroneTarget[] {
  return targets.filter((t) => {
    const targetRadarId =
      (t as DroneTarget & { radarId?: string; radar_id?: string }).radarId
      ?? (t as DroneTarget & { radar_id?: string }).radar_id;
    if (targetRadarId) {
      return targetRadarId === radarId;
    }
    const id = t.id ?? "";
    if (radarId === "RADAR_1" && (id.startsWith("RADAR_1_") || id.startsWith("R1_"))) return true;
    if (radarId === "RADAR_2" && (id.startsWith("RADAR_2_") || id.startsWith("R2_"))) return true;
    if (radarId === "RADAR_3" && (id.startsWith("RADAR_3_") || id.startsWith("R3_"))) return true;
    if (radarId === "RADAR_4" && (id.startsWith("RADAR_4_") || id.startsWith("R4_"))) return true;
    return radarId === "RADAR_1" && !id.match(/^RADAR_[234]_|^R[234]_/);
  });
}

function resolveCellTargets(
  radarId: string,
  targets: DroneTarget[],
  radarData?: Record<string, DroneTarget[]>,
): DroneTarget[] {
  const bucket = radarData?.[radarId];
  if (bucket && bucket.length > 0) {
    return bucket;
  }
  return filterTargetsByRadar(targets, radarId);
}

export default React.memo(function RadarGrid({
  selectedRadarIds,
  radars,
  targets,
  radarData,
  lockedTarget,
  onLock,
  display,
  mode,
  rangeKm,
  onRangeChange,
  isDark,
}: RadarGridProps) {
  const layout = useMemo(
    () => calculateLayout(selectedRadarIds),
    [selectedRadarIds],
  );

  const targetsByRadar = useMemo(() => {
    const result: Record<string, DroneTarget[]> = {};
    layout.radarIds.forEach((radarId) => {
      result[radarId] = resolveCellTargets(radarId, targets, radarData);
    });
    return result;
  }, [targets, layout.radarIds, radarData]);

  const radarsList = useMemo(
    () => layout.radarIds.map((id) => radars.find((r) => r.id === id)!).filter(Boolean),
    [layout.radarIds, radars],
  );

  const handleRangeChange = useCallback(
    (r: number) => onRangeChange(r),
    [onRangeChange],
  );

  const getCellClassName = (index: number): string => {
    if (layout.radarIds.length === 3 && index === 2) {
      return "ad-radar-cell ad-radar-cell--span-bottom";
    }
    return "ad-radar-cell";
  };

  return (
    <div
      className={`ad-radar-grid ${layout.layoutClass}`}
      style={{
        gridTemplateColumns: `repeat(${layout.cols}, 1fr)`,
        gridTemplateRows: `repeat(${layout.rows}, 1fr)`,
      }}
    >
      {radarsList.map((radar, idx) => {
        const radarId = layout.radarIds[idx];
        const radarTargets = targetsByRadar[radarId] ?? [];
        const color = RADAR_COLORS[radarId] ?? radar.color ?? "#00E5FF";

        return (
          <RadarCell
            key={radarId}
            className={getCellClassName(idx)}
            radarId={radarId}
            radarName={radar.name}
            radarColor={color}
            radarStatus={radar.status}
            targets={radarTargets}
            lockedTarget={lockedTarget}
            onLock={onLock}
            display={display}
            mode={mode}
            rangeKm={rangeKm}
            onRangeChange={handleRangeChange}
            isDark={isDark}
          />
        );
      })}
    </div>
  );
});
