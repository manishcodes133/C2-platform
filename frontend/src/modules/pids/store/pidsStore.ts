/**
 * PIDS UI store (Zustand).
 *
 * Keeps ephemeral state that survives across page navigations within the
 * PIDS module: selected device, alarm filters, drawer open state, and the
 * current live alarm feed (fed by the WebSocket hook on the shell page).
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  PIDSAlarm,
  PIDSAlarmCategory,
  PIDSAlarmSeverity,
  PIDSAlarmStatus,
  PIDSAlarmFilters,
  PIDSRecentHistoryEvent,
} from "../api";

export interface FocusedPoint {
  id: string;
  latitude: number;
  longitude: number;
  altitude: number;
  pointNumbers: Set<number>;
  zones: Set<number>;
  pathNames: Set<string>;
  connectedPathCount: number;
}

export interface AlarmUIState {
  focusedAlarmId: string | null;
  focusedPoint: FocusedPoint | null;
  showAllAlarms: boolean;
}

export interface PIDSState {
  // Selection
  selectedDeviceId: string | null;
  setSelectedDeviceId: (id: string | null) => void;

  selectedPidsAssetIds: string[];
  setSelectedPidsAssetIds: (ids: string[]) => void;

  // Alarm UI State
  alarmUI: AlarmUIState;
  setAlarmUI: (patch: Partial<AlarmUIState>) => void;

  // Map Controls
  mapResetTrigger: number;
  triggerMapReset: () => void;

  // Live feed
  liveAlarms: PIDSAlarm[];
  realtimeAlarms: PIDSAlarm[];
  statusOverrides: Record<string, { status: PIDSAlarmStatus; acknowledged_at?: string | null; cleared_at?: string | null }>;
  setLiveAlarms: (alarms: PIDSAlarm[]) => void;
  pushLiveAlarm: (alarm: PIDSAlarm) => void;
  clearRealtimeAlarms: () => void;
  removeRealtimeAlarms: (ids: string[]) => void;
  markAlarmAcknowledged: (alarmId: string, acknowledgedAt?: string) => void;
  markAlarmCleared: (alarmId: string, clearedAt?: string) => void;

  // Timeline
  timelineEvents: PIDSRecentHistoryEvent[];
  setTimelineEvents: (events: PIDSRecentHistoryEvent[]) => void;
  pushTimelineEvent: (event: PIDSRecentHistoryEvent) => void;

  // Filters
  alarmFilters: PIDSAlarmFilters;
  setAlarmFilters: (patch: Partial<PIDSAlarmFilters>) => void;
  resetAlarmFilters: () => void;

  // Devices page filters
  deviceSearch: string;
  deviceFamily: string | null;
  deviceStatus: string | null;
  setDeviceSearch: (v: string) => void;
  setDeviceFamily: (v: string | null) => void;
  setDeviceStatus: (v: string | null) => void;
}

const DEFAULT_FILTERS: PIDSAlarmFilters = {
  status: "ACTIVE",
  severity: "ALL",
  category: "ALL",
  search: "",
};

export const usePIDSStore = create<PIDSState>()(
  persist(
    (set) => ({
      // ---------------------------------------------------------
      // Selection
      // ---------------------------------------------------------
      selectedDeviceId: null,

      setSelectedDeviceId: (id) =>
        set({
          selectedDeviceId: id,
        }),

      selectedPidsAssetIds: [],

      setSelectedPidsAssetIds: (ids) =>
        set({
          selectedPidsAssetIds: ids,
          realtimeAlarms: [],
          statusOverrides: {},
        }),

      // ---------------------------------------------------------
      // Alarm UI State
      // ---------------------------------------------------------
      alarmUI: {
        focusedAlarmId: null,
        focusedPoint: null,
        showAllAlarms: false,
      },

      setAlarmUI: (patch) =>
        set((s) => ({
          alarmUI: {
            ...s.alarmUI,
            ...patch,
          },
        })),

      // ---------------------------------------------------------
      // Map Controls
      // ---------------------------------------------------------
      mapResetTrigger: 0,

      triggerMapReset: () =>
        set((s) => ({
          mapResetTrigger: s.mapResetTrigger + 1,
        })),

      // ---------------------------------------------------------
      // Live Feed
      // ---------------------------------------------------------
      liveAlarms: [],
      realtimeAlarms: [],
      statusOverrides: {},

      setLiveAlarms: (alarms) =>
        set({
          liveAlarms: alarms,
        }),

      clearRealtimeAlarms: () =>
        set({
          realtimeAlarms: [],
        }),

      removeRealtimeAlarms: (ids) =>
        set((s) => {
          const idSet = new Set(ids);
          return {
            realtimeAlarms: s.realtimeAlarms.filter((a) => !idSet.has(a.id)),
          };
        }),

      pushLiveAlarm: (alarm) =>
        set((s) => {
          const othersLive = s.liveAlarms.filter((a) => a.id !== alarm.id);
          const othersRealtime = s.realtimeAlarms.filter((a) => a.id !== alarm.id);

          return {
            liveAlarms: [alarm, ...othersLive].slice(0, 200),
            realtimeAlarms: [alarm, ...othersRealtime].slice(0, 100),
          };
        }),

      markAlarmAcknowledged: (alarmId, acknowledgedAt) =>
        set((s) => {
          const now = acknowledgedAt || new Date().toISOString();
          const prevOverride = s.statusOverrides[alarmId];
          const newStatus = prevOverride?.status === "CLEARED" ? "CLEARED" : "ACKNOWLEDGED";

          return {
            liveAlarms: s.liveAlarms.map((a) =>
              a.id === alarmId
                ? {
                    ...a,
                    status: a.status === "CLEARED" ? "CLEARED" : "ACKNOWLEDGED",
                    acknowledged_at: now,
                  }
                : a,
            ),
            realtimeAlarms: s.realtimeAlarms.map((a) =>
              a.id === alarmId
                ? {
                    ...a,
                    status: a.status === "CLEARED" ? "CLEARED" : "ACKNOWLEDGED",
                    acknowledged_at: now,
                  }
                : a,
            ),
            statusOverrides: {
              ...s.statusOverrides,
              [alarmId]: {
                ...prevOverride,
                status: newStatus,
                acknowledged_at: now,
              },
            },
          };
        }),

      markAlarmCleared: (alarmId, clearedAt) =>
        set((s) => {
          const now = clearedAt || new Date().toISOString();
          const prevOverride = s.statusOverrides[alarmId];

          return {
            liveAlarms: s.liveAlarms.map((a) =>
              a.id === alarmId
                ? {
                    ...a,
                    status: "CLEARED",
                    cleared_at: now,
                  }
                : a,
            ),
            realtimeAlarms: s.realtimeAlarms.map((a) =>
              a.id === alarmId
                ? {
                    ...a,
                    status: "CLEARED",
                    cleared_at: now,
                  }
                : a,
            ),
            statusOverrides: {
              ...s.statusOverrides,
              [alarmId]: {
                ...prevOverride,
                status: "CLEARED",
                cleared_at: now,
              },
            },
          };
        }),

      // ---------------------------------------------------------
      // Timeline
      // ---------------------------------------------------------
      timelineEvents: [],

      setTimelineEvents: (events) =>
        set({
          timelineEvents: events,
        }),

      pushTimelineEvent: (event) =>
        set((s) => {
          // Deduplicate by ID
          if (
            s.timelineEvents.some(
              (e) => e.id === event.id,
            )
          ) {
            return s;
          }

          const next = [event, ...s.timelineEvents].sort(
            (a, b) =>
              new Date(b.at).getTime() -
              new Date(a.at).getTime(),
          );

          return {
            timelineEvents: next.slice(0, 100),
          };
        }),

      // ---------------------------------------------------------
      // Alarm Filters
      // ---------------------------------------------------------
      alarmFilters: DEFAULT_FILTERS,

      setAlarmFilters: (patch) =>
        set((s) => ({
          alarmFilters: {
            ...s.alarmFilters,
            ...patch,
          },
        })),

      resetAlarmFilters: () =>
        set({
          alarmFilters: DEFAULT_FILTERS,
        }),

      // ---------------------------------------------------------
      // Device Page Filters
      // ---------------------------------------------------------
      deviceSearch: "",

      deviceFamily: null,

      deviceStatus: null,

      setDeviceSearch: (v) =>
        set({
          deviceSearch: v,
        }),

      setDeviceFamily: (v) =>
        set({
          deviceFamily: v,
        }),

      setDeviceStatus: (v) =>
        set({
          deviceStatus: v,
        }),
    }),
    {
      name: "pids-store",

      partialize: (state) => ({
        alarmFilters: state.alarmFilters,
        deviceSearch: state.deviceSearch,
        deviceFamily: state.deviceFamily,
        deviceStatus: state.deviceStatus,
      }),
    },
  ),
);