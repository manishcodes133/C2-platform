import { create } from "zustand";
import type {
  PopupAlert,
  PopupLimits,
  RestoreResponse,
} from "../../../types/mapPopup";
import { groupKey } from "../utils";

export const DEFAULT_LIMITS: PopupLimits = {
  max_popups: 10,
  max_live_streams: 4,
  min_severity: "HIGH",
  max_age_hours: 24,
};

const CLOSED_TTL_MS = 60_000;
const AUDIO_KEY = "mapPopup.audioCue";

const readAudioSetting = (): boolean => {
  try {
    return localStorage.getItem(AUDIO_KEY) === "1";
  } catch {
    return false;
  }
};

export interface NewAlertSignal {
  /** Increments on every batch containing a genuinely new alert. */
  seq: number;
  /** Group key of the newest new alert (map pans to it). */
  groupKey: string;
  /** Highest severity among the new alerts (drives the audio cue). */
  severity: string | null;
  /** False for the very first load / reconnect rebuild. */
  live: boolean;
}

interface MapPopupState {
  /** Pop-up alerts by alert id — the id is the dedupe key for every source. */
  alerts: Record<string, PopupAlert>;
  /** Every qualifying alert on the server; `alerts` only holds the capped list. */
  total: number;
  /** Alerts closed locally in the last minute: a restore that was already in
   *  flight must not resurrect them. */
  recentlyClosed: Record<string, number>;
  limits: PopupLimits;
  loaded: boolean;
  panelOpen: boolean;
  /** Group keys the operator expanded/collapsed by hand. */
  expandedOverride: Record<string, boolean>;
  /** Camera ids the operator asked to watch despite the stream cap. */
  forcedLive: string[];
  newAlertSignal: NewAlertSignal | null;
  /** Group the operator last selected (marker or panel click) — map pans to it. */
  focusRequest: { groupKey: string; seq: number } | null;
  audioEnabled: boolean;

  applySnapshot: (snapshot: RestoreResponse) => void;
  removeAlert: (alertId: string) => void;
  setPanelOpen: (open: boolean) => void;
  toggleExpanded: (key: string, current: boolean) => void;
  forceLive: (cameraId: string) => void;
  requestFocus: (groupKey: string) => void;
  setAudioEnabled: (enabled: boolean) => void;
  reset: () => void;
}

const severityRank = (s: string | null): number => {
  switch ((s ?? "").toUpperCase()) {
    case "CRITICAL":
      return 3;
    case "HIGH":
      return 2;
    case "MEDIUM":
      return 1;
    default:
      return 0;
  }
};

export const useMapPopupStore = create<MapPopupState>((set, get) => ({
  alerts: {},
  total: 0,
  recentlyClosed: {},
  limits: DEFAULT_LIMITS,
  loaded: false,
  panelOpen: true,
  expandedOverride: {},
  forcedLive: [],
  newAlertSignal: null,
  focusRequest: null,
  audioEnabled: readAudioSetting(),

  applySnapshot: (snapshot) => {
    const prev = get();
    const limits: PopupLimits = { ...prev.limits, ...snapshot.limits };
    const now = Date.now();
    const closed = Object.fromEntries(
      Object.entries(prev.recentlyClosed).filter(([, at]) => now - at < CLOSED_TTL_MS),
    );
    const incoming = snapshot.alerts.filter((a) => !(a.alert_id in closed));
    const incomingIds = new Set(incoming.map((a) => a.alert_id));
    const next: Record<string, PopupAlert> = {};
    const added: PopupAlert[] = [];

    for (const a of incoming) {
      const existing = prev.alerts[a.alert_id];
      // Refresh from the snapshot (cameras/location may have changed) but keep
      // the original firstSeen so ordering is stable.
      next[a.alert_id] = { ...a, firstSeen: existing?.firstSeen ?? now };
      if (!existing) added.push(next[a.alert_id]);
    }

    // The list is capped server-side. An alert missing from an uncapped list is
    // gone (acknowledged/resolved elsewhere, or no longer eligible). When capped,
    // only alerts newer than the oldest listed one can be judged absent.
    const capped = incoming.length >= limits.max_popups;
    const oldest = incoming.reduce((min, a) => {
      const t = a.created_at ? Date.parse(a.created_at) : Number.POSITIVE_INFINITY;
      return Math.min(min, t);
    }, Number.POSITIVE_INFINITY);

    for (const [id, existing] of Object.entries(prev.alerts)) {
      if (incomingIds.has(id)) continue;
      if (capped) {
        const t = existing.created_at ? Date.parse(existing.created_at) : 0;
        if (!(t > oldest)) next[id] = existing;
      }
    }

    let newAlertSignal = prev.newAlertSignal;
    if (added.length > 0) {
      const newest = added.reduce((best, a) => {
        const bt = best.created_at ? Date.parse(best.created_at) : 0;
        const at = a.created_at ? Date.parse(a.created_at) : 0;
        return at > bt ? a : best;
      });
      const top = added.reduce((s, a) => (severityRank(a.severity) > severityRank(s) ? (a.severity ?? "") : s), "");
      newAlertSignal = {
        seq: (prev.newAlertSignal?.seq ?? 0) + 1,
        groupKey: groupKey(newest),
        severity: top || null,
        live: prev.loaded,
      };
    }

    // Alerts closed locally in the last minute may still be counted by a response
    // that was already in flight, so subtract them from the server's total.
    const serverTotal = snapshot.total ?? incoming.length;
    const total = Math.max(Math.max(0, serverTotal - (snapshot.alerts.length - incoming.length)), Object.keys(next).length);

    set({ alerts: next, total, recentlyClosed: closed, limits, loaded: true, newAlertSignal });
  },

  removeAlert: (alertId) =>
    set((s) => {
      if (!s.alerts[alertId]) return s;
      const { [alertId]: _gone, ...rest } = s.alerts;
      return {
        alerts: rest,
        total: Math.max(0, s.total - 1),
        recentlyClosed: { ...s.recentlyClosed, [alertId]: Date.now() },
      };
    }),

  setPanelOpen: (open) => set({ panelOpen: open }),

  toggleExpanded: (key, current) =>
    set((s) => ({ expandedOverride: { ...s.expandedOverride, [key]: !current } })),

  forceLive: (cameraId) =>
    set((s) => (s.forcedLive.includes(cameraId) ? s : { forcedLive: [...s.forcedLive, cameraId] })),

  requestFocus: (key) =>
    set((s) => ({ focusRequest: { groupKey: key, seq: (s.focusRequest?.seq ?? 0) + 1 } })),

  setAudioEnabled: (enabled) => {
    try {
      localStorage.setItem(AUDIO_KEY, enabled ? "1" : "0");
    } catch {
      /* storage unavailable — keep the in-memory value only */
    }
    set({ audioEnabled: enabled });
  },

  reset: () =>
    set({
      alerts: {},
      total: 0,
      recentlyClosed: {},
      loaded: false,
      expandedOverride: {},
      forcedLive: [],
      newAlertSignal: null,
      focusRequest: null,
    }),
}));
