/**
 * useRadarFilter — single source of truth for range-filtered radar targets
 *
 * Filters DroneTarget[] by distance from base, ensuring every module
 * (Radar Scope, Target List, Mini Map, Alerts) sees the same data.
 *
 * Usage:
 *   const { filteredTargets, rangeKm, setRangeKm, RANGE_OPTIONS } = useRadarFilter(allTargets);
 */
import { useMemo, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

export const RANGE_OPTIONS = [5, 10, 15, 25] as const;
export type RangeKm = typeof RANGE_OPTIONS[number];

export function useRadarFilter(allTargets: DroneTarget[], defaultRange: RangeKm = 15) {
  const [rangeKm, setRangeKm] = useState<number>(defaultRange);

  const filteredTargets = useMemo(() => {
    const result = allTargets.filter((t) => t.distance <= rangeKm);
    console.log(
      `[RADAR FILTER] Range: ${rangeKm}km | Total: ${allTargets.length} | Filtered: ${result.length}`,
    );
    return result;
  }, [allTargets, rangeKm]);

  return { filteredTargets, rangeKm, setRangeKm };
}
