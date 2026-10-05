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

import { useCallback, useState, useMemo, useEffect } from "react";
import { getAssets } from "../../../api/assets";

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

const PALETTE = ["#00E5FF", "#FFD700", "#FF3B3B", "#00FF9C", "#B388FF", "#FF9100"];

export function useJammerMultiRadar() {
  const [radars, setRadars] = useState<JammerRadarNode[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selMode, setSelMode] = useState<JammerSelectionMode>("SINGLE");

  // Load dynamic radar assets from DB
  useEffect(() => {
    let cancelled = false;
    const fetchRadarAssets = async () => {
      try {
        const res = await getAssets();
        if (cancelled) return;
        const radarAssets = res.data.filter(
          (a) => (a.type ?? "").toUpperCase() === "RADAR" && a.status !== "DELETED"
        );
        if (radarAssets.length > 0) {
          setRadars((prev) => {
            return radarAssets.map((asset, index) => {
              const prevNode = prev.find((p) => p.id === asset.id || p.name === asset.name);
              const color = PALETTE[index % PALETTE.length];
              JAMMER_RADAR_COLORS[asset.id] = color;
              JAMMER_RADAR_COLORS[asset.name] = color;
              return {
                id: asset.id,
                name: asset.name,
                status: prevNode?.status ?? (asset.status === "ACTIVE" ? "STANDBY" : "OFFLINE"),
                color,
                port: asset.tcp_port ?? 0,
              };
            });
          });
          setSelectedIds((prev) => {
            if (prev.size === 0 && radarAssets.length > 0) {
              return new Set([radarAssets[0].id]);
            }
            return prev;
          });
        }
      } catch {
        // Fallback: keep existing state if fetch fails
      }
    };

    fetchRadarAssets();
    const interval = setInterval(fetchRadarAssets, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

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
      return next;
    });
  }, [selMode]);

  // Select all radars
  const selectAll = useCallback(() => {
    setSelectedIds(new Set(radars.map((r) => r.id)));
    setSelMode("ALL");
  }, [radars]);

  // Clear all except first
  const clearAll = useCallback(() => {
    if (radars.length > 0) {
      setSelectedIds(new Set([radars[0].id]));
    } else {
      setSelectedIds(new Set());
    }
    setSelMode("SINGLE");
  }, [radars]);

  // Set selection mode
  const setMode = useCallback((m: JammerSelectionMode) => {
    setSelMode(m);
    if (m === "ALL") {
      setSelectedIds(new Set(radars.map((r) => r.id)));
    } else if (m === "SINGLE") {
      setSelectedIds((prev) => {
        const first = [...prev][0] ?? (radars[0]?.id || "");
        return first ? new Set([first]) : new Set();
      });
    }
  }, [radars]);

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
