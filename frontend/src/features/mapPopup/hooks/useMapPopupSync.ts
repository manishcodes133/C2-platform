import { useEffect } from "react";
import { getUnacknowledgedPopups } from "../../../api/mapPopup";
import { connectPopupSocket } from "../services/mapPopupSocket";
import { useMapPopupStore } from "../store/mapPopupStore";
import { playAlertCue } from "../audio";
import { showRuleAlertToast } from "../ruleAlertToast";
import { SEVERITY_RANK, normalizeSeverity } from "../utils";

/** Safety-net poll for sources that never send alert_created (CRFS, Decodio, polygon geofence, DF triangulation). */
export const RESTORE_POLL_MS = 30_000;
/** At most one socket-triggered restore fetch per this interval; bursts coalesce into one. */
export const RESTORE_MIN_INTERVAL_MS = 1_000;

/**
 * Keeps the pop-up store in step with the backend. Mount once, only while a
 * user is logged in.
 *
 *  - alert_created / tracking_alert  -> re-fetch the restore list (the server
 *    owns the volume filter, exclusions, caps, location fallback and cameras,
 *    so live and restored pop-ups can never disagree). Alerts below the pop-up
 *    minimum severity never trigger a fetch, and the rest are throttled to one
 *    fetch per RESTORE_MIN_INTERVAL_MS (first one immediate, bursts coalesced).
 *  - alert_acknowledged / cleared    -> close that alert
 *  - socket reconnect, page load, 30 s poll -> rebuild from the restore list
 */
export const useMapPopupSync = (): void => {
  useEffect(() => {
    const store = useMapPopupStore;
    let disposed = false;
    let inFlight = false;
    let pending = false;
    let lastStart = 0;
    let throttleTimer: number | undefined;

    const restore = async (): Promise<void> => {
      if (disposed) return;
      if (inFlight) {
        pending = true;
        return;
      }
      inFlight = true;
      lastStart = Date.now();
      try {
        const { data } = await getUnacknowledgedPopups();
        if (disposed) return;
        const wasLoaded = store.getState().loaded;
        store.getState().applySnapshot(data);
        const signal = store.getState().newAlertSignal;
        if (wasLoaded && signal?.live && store.getState().audioEnabled) {
          const sev = (signal.severity ?? "").toUpperCase();
          if (sev === "HIGH" || sev === "CRITICAL") playAlertCue(sev);
        }
      } catch {
        // Transient failure — the next poll or socket event retries.
      } finally {
        inFlight = false;
        if (pending && !disposed) {
          pending = false;
          void restore();
        }
      }
    };

    /** Socket-triggered restore: immediate when idle, otherwise coalesced to the interval. */
    const scheduleRestore = () => {
      if (disposed || throttleTimer !== undefined) return;
      const wait = lastStart + RESTORE_MIN_INTERVAL_MS - Date.now();
      if (wait <= 0) {
        void restore();
        return;
      }
      throttleTimer = window.setTimeout(() => {
        throttleTimer = undefined;
        void restore();
      }, wait);
    };

    /** Below the pop-up minimum severity there is nothing to show, so no request. */
    const meetsMinimum = (severity: string | null): boolean => {
      if (severity === null) return true; // unknown: let the server decide
      const min = SEVERITY_RANK[normalizeSeverity(store.getState().limits.min_severity)];
      return SEVERITY_RANK[normalizeSeverity(severity)] >= min;
    };

    void restore();
    const poll = window.setInterval(() => void restore(), RESTORE_POLL_MS);

    const socket = connectPopupSocket((event) => {
      switch (event.kind) {
        case "alert_created":
        case "tracking_alert":
          if (meetsMinimum(event.severity)) scheduleRestore();
          break;
        case "reconnected":
          void restore();
          break;
        case "closed":
          store.getState().removeAlert(event.alertId);
          break;
        case "rule_alert":
          // A rule's notify action: toast only, for every severity. No pop-up.
          showRuleAlertToast(event);
          break;
      }
    });

    return () => {
      disposed = true;
      window.clearInterval(poll);
      window.clearTimeout(throttleTimer);
      socket.close();
      store.getState().reset();
    };
  }, []);
};
