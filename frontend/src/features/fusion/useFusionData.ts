/**
 * useFusionData — combines anti-drone + tracking data through the fusion engine.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAntiDroneData } from "../anti-drone/useAntiDroneData";
import { useTrackingData }  from "../tracking/useTrackingData";
import { fuseTargets, type FusedTarget, type FusionEvent } from "./fusionEngine";
import type { TargetHistory } from "./aiEngine";

export interface FusionState {
  fused:          FusedTarget[];
  events:         FusionEvent[];
  jammerActive:   boolean;
  jammerFreq:     string;
  autoJammer:     boolean;
}

export function useFusionData() {
  const { state: adState, activateJammer, stopJammer, lockTarget } = useAntiDroneData();
  const { state: tkState, triggerSOS, clearSOS }                   = useTrackingData();

  const [fusionState, setFusionState] = useState<FusionState>({
    fused: [], events: [], jammerActive: false, jammerFreq: "2.4GHz", autoJammer: false,
  });

  const prevFusedRef    = useRef<FusedTarget[]>([]);
  const aiHistoriesRef  = useRef<Record<string, TargetHistory>>({});

  useEffect(() => {
    const { fused, events, updatedHistories } = fuseTargets(
      adState.targets,
      tkState.vehicles,
      tkState.people,
      tkState.assets,
      prevFusedRef.current,
      aiHistoriesRef.current,
    );
    prevFusedRef.current   = fused;
    aiHistoriesRef.current = updatedHistories;

    setFusionState((prev) => {
      const newEvents = [...events, ...prev.events].slice(0, 100);

      // Auto-jammer: activate if CONFIRMED DRONE + HIGH/CRITICAL + autoJammer enabled
      let jammerActive = prev.jammerActive;
      let jammerFreq   = prev.jammerFreq;
      if (prev.autoJammer) {
        const threat = fused.find((f) => f.confidence >= 80 && (f.threatLevel === "CRITICAL" || f.threatLevel === "HIGH"));
        if (threat && !jammerActive) {
          jammerActive = true;
          jammerFreq   = threat.frequency ?? "2.4GHz";
          activateJammer(jammerFreq);
        }
      }

      return { ...prev, fused, events: newEvents, jammerActive, jammerFreq };
    });
  }, [adState.targets, tkState.vehicles, tkState.people, tkState.assets]);

  const toggleAutoJammer = useCallback(() => {
    setFusionState((prev) => ({ ...prev, autoJammer: !prev.autoJammer }));
  }, []);

  const manualJammer = useCallback((freq: string) => {
    activateJammer(freq);
    setFusionState((prev) => ({ ...prev, jammerActive: true, jammerFreq: freq }));
  }, [activateJammer]);

  const stopJammerFn = useCallback(() => {
    stopJammer();
    setFusionState((prev) => ({ ...prev, jammerActive: false }));
  }, [stopJammer]);

  return {
    fusionState,
    adState,
    tkState,
    lockTarget,
    triggerSOS,
    clearSOS,
    toggleAutoJammer,
    manualJammer,
    stopJammer: stopJammerFn,
  };
}
