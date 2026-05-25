/**
 * useJammerMultiRadar — Multi-radar selection for Jammer EW Control System
 * 
 * Manages radar selection state for the jammer dashboard's multi-radar grid.
 * Each radar (RADAR_1 through RADAR_4) represents an independent radar source.
 * 
 * Features:
 *   ✓ Radar selection (SINGLE/MULTI/ALL modes)
 *   ✓ Per-radar status tracking
 *   ✓ Color-coded radar identification
 *   ✓ Integration with jammer telemetry
 */

import { useCallback, useState, useMemo } from "react";

export type JammerRadarStatus = "LIVE" | "OFFLINE" | "STANDBY" | "CONNECTING";

export interface JammerRadarNode {
  id: string;
  name: string;
  status: JammerRadarStatus;
  color: string;
  port: number;
}

export type JammerSelectionMode = "SINGLE" | "MULTI" | "ALL";

// Per-radar color palette (military tactical colors)
export const JAMMER_RADAR_COLORS: Record<string, string> = {
  RADAR_1: "#00E5FF",  // cyan   — Alpha
  RADAR_2: "#FFD700",  // gold   — Bravo
  RADAR_3: "#FF3B3B",  // red    — Charlie
  RADAR_4: "#00FF9C",  // green  — Delta
};

// Default radar registry
const DEFAULT_JAMMER_RADARS: JammerRadarNode[] = [
  { id: "RADAR_1", name: "Radar Alpha",   status: "STANDBY", color: JAMMER_RADAR_COLORS.RADAR_1, port: 9100 },
  { id: "RADAR_2", name: "Radar Bravo",   status: "STANDBY", color: JAMMER_RADAR_COLORS.RADAR_2, port: 9101 },
  { id: "RADAR_3", name: "Radar Charlie", status: "STANDBY", color: JAMMER_RADAR_COLORS.RADAR_3, port: 9102 },
  { id: "RADAR_4", name: "Radar Delta",   status: "STANDBY", color: JAMMER_RADAR_COLORS.RADAR_4, port: 9103 },
];

export function useJammerMultiRadar() {
  const [radars, setRadars] = useState<JammerRadarNode[]>(DEFAULT_JAMMER_RADARS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(["RADAR_1"]));
  const [selMode, setSelMode] = useState<JammerSelectionMode>("SINGLE");

  // Toggle radar selection
  const toggleRadar = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selMode === "SINGLE") {
        next.clear();
        next.add(id);
      } else {
        if (next.has(id)) { 
          next.delete(id); 
        } else { 
          next.add(id); 
        }
        if (next.size === 0) next.add(id); // always keep at least one
      }
      console.log("[JAMMER MULTI-RADAR] Selected:", [...next]);
      return next;
    });
  }, [selMode]);

  // Select all radars
  const selectAll = useCallback(() => {
    setSelectedIds(new Set(DEFAULT_JAMMER_RADARS.map((r) => r.id)));
    setSelMode("ALL");
  }, []);

  // Clear all except first
  const clearAll = useCallback(() => {
    setSelectedIds(new Set([DEFAULT_JAMMER_RADARS[0].id]));
    setSelMode("SINGLE");
  }, []);

  // Set selection mode
  const setMode = useCallback((m: JammerSelectionMode) => {
    setSelMode(m);
    if (m === "ALL") {
      setSelectedIds(new Set(DEFAULT_JAMMER_RADARS.map((r) => r.id)));
    } else if (m === "SINGLE") {
      setSelectedIds((prev) => {
        const first = [...prev][0] ?? DEFAULT_JAMMER_RADARS[0].id;
        return new Set([first]);
      });
    }
  }, []);

  // Update radar status (called from telemetry updates)
  const updateRadarStatus = useCallback((radarId: string, status: JammerRadarStatus) => {
    setRadars((prev) => prev.map((r) => 
      r.id === radarId ? { ...r, status } : r
    ));
  }, []);

  // Get selected radar count for layout calculation
  const selectedCount = useMemo(() => selectedIds.size, [selectedIds.size]);

  return {
    radars,
    selectedIds,
    selMode,
    selectedCount,
    toggleRadar,
    selectAll,
    clearAll,
    setMode,
    updateRadarStatus,
  };
}
