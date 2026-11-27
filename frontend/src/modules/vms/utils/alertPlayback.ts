/**
 * Open recorded playback for an alert.
 *
 * Shows a 3-hour window on the Playback timeline and starts playing at the
 * alert time, so the play marker sits on the alert. Used by the Live View
 * alert cards and the operator Alerts page so both behave the same.
 */

import { useVmsStore } from "../store/vmsStore";

const WINDOW_MS = 3 * 60 * 60 * 1000;

/**
 * Switch the VMS workspace to Playback for `cameraId` (C2 camera UUID).
 * With a valid `alertTime`, the window is centred on the alert; if that would
 * extend past "now", it is the 3 hours ending now (the alert stays inside).
 * Without a valid time it just opens Playback for the camera, as before.
 */
export function openAlertPlayback(cameraId: string, alertTime?: string, title?: string): void {
  const store = useVmsStore.getState();
  const alertMs = alertTime ? new Date(alertTime).getTime() : NaN;
  if (!isNaN(alertMs)) {
    const endMs = Math.min(alertMs + WINDOW_MS / 2, Date.now());
    const startMs = Math.min(endMs - WINDOW_MS, alertMs);
    store.setPlaybackTargetBookmark({
      cameraId,
      time: new Date(alertMs).toISOString(),
      start: new Date(startMs).toISOString(),
      end: new Date(Math.max(endMs, alertMs + 60_000)).toISOString(),
      header: title,
      source: "alert",
    });
  }
  store.openPlayback(cameraId);
}
