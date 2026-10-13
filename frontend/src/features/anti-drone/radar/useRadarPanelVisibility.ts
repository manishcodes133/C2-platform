/**
 * useRadarPanelVisibility.ts — Custom hook managing Operator Radar workspace panel visibility
 * Persists UI preferences in localStorage under 'radarOperatorPanelVisibility'.
 * Does not touch or persist operational/radar data.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_RADAR_PANEL_VISIBILITY,
  RADAR_PANEL_DEFS,
  RADAR_PANEL_STORAGE_KEY,
  type RadarPanelId,
  type RadarPanelVisibility,
} from "./radarPanelTypes";

function loadSavedVisibility(): RadarPanelVisibility {
  if (typeof window === "undefined") {
    return DEFAULT_RADAR_PANEL_VISIBILITY;
  }
  try {
    const raw = window.localStorage.getItem(RADAR_PANEL_STORAGE_KEY);
    if (!raw) return DEFAULT_RADAR_PANEL_VISIBILITY;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_RADAR_PANEL_VISIBILITY;

    // Migrate from v1 if not explicitly tagged with _v2
    if (!parsed._v2) {
      return DEFAULT_RADAR_PANEL_VISIBILITY;
    }

    return {
      map: typeof parsed.map === "boolean" ? parsed.map : false,
      targetList: typeof parsed.targetList === "boolean" ? parsed.targetList : true,
      radarTelemetry: typeof parsed.radarTelemetry === "boolean" ? parsed.radarTelemetry : true,
      systemInfo: typeof parsed.systemInfo === "boolean" ? parsed.systemInfo : false,
      systemHealth: typeof parsed.systemHealth === "boolean" ? parsed.systemHealth : false,
      alerts: typeof parsed.alerts === "boolean" ? parsed.alerts : false,
    };
  } catch (err) {
    console.warn("[RADAR_PANELS] Failed to load panel visibility from localStorage:", err);
    return DEFAULT_RADAR_PANEL_VISIBILITY;
  }
}

function saveVisibility(vis: RadarPanelVisibility): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RADAR_PANEL_STORAGE_KEY, JSON.stringify({ ...vis, _v2: true }));
  } catch (err) {
    console.warn("[RADAR_PANELS] Failed to persist panel visibility to localStorage:", err);
  }
}

export function useRadarPanelVisibility() {
  const [panelVisibility, setPanelVisibilityState] = useState<RadarPanelVisibility>(loadSavedVisibility);

  // Synchronize state changes to localStorage
  const updateVisibility = useCallback((updater: (prev: RadarPanelVisibility) => RadarPanelVisibility) => {
    setPanelVisibilityState((prev) => {
      const next = updater(prev);
      saveVisibility(next);
      return next;
    });
  }, []);

  const togglePanel = useCallback(
    (id: RadarPanelId) => {
      updateVisibility((prev) => ({
        ...prev,
        [id]: !prev[id],
      }));
    },
    [updateVisibility]
  );

  const setPanel = useCallback(
    (id: RadarPanelId, visible: boolean) => {
      updateVisibility((prev) => ({
        ...prev,
        [id]: visible,
      }));
    },
    [updateVisibility]
  );

  const showAll = useCallback(() => {
    updateVisibility(() => ({
      map: true,
      targetList: true,
      radarTelemetry: true,
      systemInfo: true,
      systemHealth: true,
      alerts: true,
    }));
  }, [updateVisibility]);

  const hideAll = useCallback(() => {
    updateVisibility(() => ({
      map: false,
      targetList: false,
      radarTelemetry: false,
      systemInfo: false,
      systemHealth: false,
      alerts: false,
    }));
  }, [updateVisibility]);

  const resetDefaults = useCallback(() => {
    updateVisibility(() => DEFAULT_RADAR_PANEL_VISIBILITY);
  }, [updateVisibility]);

  const visibleCount = useMemo(
    () => Object.values(panelVisibility).filter(Boolean).length,
    [panelVisibility]
  );

  const totalCount = RADAR_PANEL_DEFS.length;

  const allPanelsHidden = visibleCount === 0;

  return {
    panelVisibility,
    togglePanel,
    setPanel,
    showAll,
    hideAll,
    resetDefaults,
    visibleCount,
    totalCount,
    allPanelsHidden,
  };
}
