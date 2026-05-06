import { create } from "zustand";
import { Alert } from "../types/alert.types";

type AlertState = {
  alerts: Alert[];
  selected?: Alert;
  setAlerts: (alerts: Alert[]) => void;
  addAlert: (alert: Alert) => void;
  selectAlert: (alert: Alert) => void;
};

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  selected: undefined,

  setAlerts: (alerts) => set({ alerts }),

  addAlert: (alert) =>
    set((state) => ({
      alerts: [alert, ...state.alerts],
    })),

  selectAlert: (alert) => set({ selected: alert }),
}));