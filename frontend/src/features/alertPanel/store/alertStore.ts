import { create } from "zustand";
import { Alert } from "../types/alert.types";

export interface AlertState {
  alerts: Alert[];
  selected?: Alert;

  setAlerts: (alerts: Alert[]) => void;
  addAlert: (alert: Alert) => void;
  selectAlert: (alert: Alert) => void;
  updateAlert: (id: string, data: Partial<Alert>) => void;
}

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  selected: undefined,

  setAlerts: (alerts: Alert[]) =>
    set(() => ({ alerts })),

  addAlert: (alert: Alert) =>
    set((state: AlertState) => ({
      alerts: [alert, ...state.alerts],
    })),

  selectAlert: (alert: Alert) =>
    set(() => ({ selected: alert })),

  updateAlert: (id: string, data: Partial<Alert>) =>
    set((state: AlertState) => ({
      alerts: state.alerts.map((a: Alert) =>
        a.id === id ? { ...a, ...data } : a
      ),
    })),
}));