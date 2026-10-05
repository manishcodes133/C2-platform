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

  if (count <= 1) {
    return { cols: 1, rows: 1, radarIds, layoutClass: "ad-radar-grid--1" };
  }
  if (count === 2) {
    return { cols: 2, rows: 1, radarIds, layoutClass: "ad-radar-grid--2" };
  }
  if (count === 3) {
    return { cols: 2, rows: 2, radarIds, layoutClass: "ad-radar-grid--3" };
  }
  if (count === 4) {
    return { cols: 2, rows: 2, radarIds, layoutClass: "ad-radar-grid--4" };
  }
  if (count === 5) {
    return { cols: 2, rows: 3, radarIds, layoutClass: "ad-radar-grid--5" };
  }
  if (count === 6) {
    return { cols: 3, rows: 2, radarIds, layoutClass: "ad-radar-grid--6" };
  }
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  return { cols, rows, radarIds, layoutClass: `ad-radar-grid--${count}` };
}

function filterTargetsByRadar(targets: DroneTarget[], radar: RadarNode): DroneTarget[] {
  return targets.filter((t) => {
    const targetRadarId =
      (t as DroneTarget & { radarId?: string; radar_id?: string }).radarId
      ?? (t as DroneTarget & { radar_id?: string }).radar_id;
    if (targetRadarId) {
      return (
        targetRadarId === radar.id ||
        targetRadarId === radar.name ||
        (radar.port && targetRadarId === String(radar.port))
      );
    }
    const id = t.id ?? "";
    if (id.startsWith(`${radar.id}_`) || id.startsWith(`${radar.name}_`)) return true;
    return false;
  });
}

function resolveCellTargets(
  radar: RadarNode,
  targets: DroneTarget[],
  radarData?: Record<string, DroneTarget[]>,
): DroneTarget[] {
  const bucket =
    radarData?.[radar.id] ??
    radarData?.[radar.name] ??
    (radar.port ? radarData?.[String(radar.port)] : undefined);
  if (bucket && bucket.length > 0) {
    return bucket;
  }
  return filterTargetsByRadar(targets, radar);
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

  const radarsList = useMemo(
    () => layout.radarIds.map((id) => radars.find((r) => r.id === id)!).filter(Boolean),
    [layout.radarIds, radars],
  );

  const targetsByRadar = useMemo(() => {
    const result: Record<string, DroneTarget[]> = {};
    radarsList.forEach((radar) => {
      result[radar.id] = resolveCellTargets(radar, targets, radarData);
    });
    return result;
  }, [targets, radarsList, radarData]);

  const handleRangeChange = useCallback(
    (r: number) => onRangeChange(r),
    [onRangeChange],
  );

  const getCellClassName = (index: number): string => {
    if (layout.radarIds.length === 3 && index === 2) {
      return "ad-radar-cell ad-radar-cell--span-bottom";
    }
    if (layout.radarIds.length === 5 && index === 4) {
      return "ad-radar-cell ad-radar-cell--span-5";
    }
    return "ad-radar-cell";
  };

  return (
    <div
      className={`ad-radar-grid ${layout.layoutClass}`}
      style={{
        gridTemplateColumns: `repeat(${layout.cols}, 1fr)`,
        gridTemplateRows: `repeat(${layout.rows}, minmax(240px, 1fr))`,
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
            connectionStatus={radar.connection_status}
            ipAddress={radar.ip_address}
            port={radar.port}
            circleRangeKm={radar.circle_range_km}
            bearingDeg={radar.bearing_deg}
            fovDeg={radar.fov_deg}
            radarLat={radar.latitude}
            radarLon={radar.longitude}
            targets={radarTargets}
            lockedTarget={lockedTarget}
            onLock={onLock}
            display={display}
            mode={mode}
            rangeKm={radar.circle_range_km ?? rangeKm}
            onRangeChange={handleRangeChange}
            isDark={isDark}
          />
        );
      })}
    </div>
  );
});
