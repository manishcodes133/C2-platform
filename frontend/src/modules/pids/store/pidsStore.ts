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
} from "../api";

export interface PIDSAlarmFilters {
  status: PIDSAlarmStatus | "ALL";
  severity: PIDSAlarmSeverity | "ALL";
  category: PIDSAlarmCategory | "ALL";
  search: string;
}

interface PIDSState {
  // Selection
  selectedDeviceId: string | null;
  setSelectedDeviceId: (id: string | null) => void;

  selectedAlarmId: string | null;
  setSelectedAlarmId: (id: string | null) => void;

  // Live feed
  liveAlarms: PIDSAlarm[];
  pushLiveAlarm: (alarm: PIDSAlarm) => void;
  markAlarmCleared: (alarmId: string) => void;
  markAlarmAcknowledged: (alarmId: string) => void;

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
      selectedDeviceId: null,
      setSelectedDeviceId: (id) => set({ selectedDeviceId: id }),

      selectedAlarmId: null,
      setSelectedAlarmId: (id) => set({ selectedAlarmId: id }),

      liveAlarms: [],
      pushLiveAlarm: (alarm) =>
        set((s) => {
          const others = s.liveAlarms.filter((a) => a.id !== alarm.id);
          return { liveAlarms: [alarm, ...others].slice(0, 200) };
        }),
      markAlarmCleared: (alarmId) =>
        set((s) => ({
          liveAlarms: s.liveAlarms.map((a) =>
            a.id === alarmId
              ? { ...a, status: "CLEARED", cleared_at: new Date().toISOString() }
              : a,
          ),
        })),
      markAlarmAcknowledged: (alarmId) =>
        set((s) => ({
          liveAlarms: s.liveAlarms.map((a) =>
            a.id === alarmId
              ? {
                  ...a,
                  status: "ACKNOWLEDGED",
                  acknowledged_at: new Date().toISOString(),
                }
              : a,
          ),
        })),

      alarmFilters: DEFAULT_FILTERS,
      setAlarmFilters: (patch) =>
        set((s) => ({ alarmFilters: { ...s.alarmFilters, ...patch } })),
      resetAlarmFilters: () => set({ alarmFilters: DEFAULT_FILTERS }),

      deviceSearch: "",
      deviceFamily: null,
      deviceStatus: null,
      setDeviceSearch: (v) => set({ deviceSearch: v }),
      setDeviceFamily: (v) => set({ deviceFamily: v }),
      setDeviceStatus: (v) => set({ deviceStatus: v }),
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
