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

export function useRadarFilter(allTargets: DroneTarget[], defaultRange: RangeKm = 25) {
  const [rangeKm, setRangeKm] = useState<number>(defaultRange);

  const filteredTargets = useMemo(() => {
    const result = allTargets.filter((t) => {
      // Handle both field names: DroneTarget uses 'distance' (km), WS tracks use 'distance_m' (metres)
      const raw = t as DroneTarget & { distance_m?: number };
      let distKm: number;
      if (typeof t.distance === "number" && t.distance > 0) {
        distKm = t.distance;
      } else if (typeof raw.distance_m === "number" && raw.distance_m > 0) {
        distKm = raw.distance_m / 1000;
      } else {
        // No distance info — pass through (fail-open, don't drop valid targets)
        return true;
      }
      return distKm <= rangeKm;
    });
    console.log(
      `[RADAR FILTER] Range: ${rangeKm}km | Total: ${allTargets.length} | Filtered: ${result.length}`,
    );
    return result;
  }, [allTargets, rangeKm]);

  return { filteredTargets, rangeKm, setRangeKm };
}
