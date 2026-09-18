import { create } from "zustand";
import { Alert } from "../types/alert.types";

export type LiveAlertEvent = {
  alert: Alert;
  timestamp: number;
  sequence: number;
};

type AlertState = {
  alerts: Alert[];
  pendingNotifications: Alert[];
  selected?: Alert;
  liveAlertEvent: LiveAlertEvent | null;

  setAlerts: (alerts: Alert[]) => void;
  addAlert: (alert: Alert) => void;
  updateAlert: (id: string, updates: Partial<Alert>) => void;
  dispatchLiveAlert: (alert: Alert) => void;
  dismissPendingNotification: (id: string) => void;
  selectAlert: (alert: Alert) => void;
};

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  pendingNotifications: [],
  selected: undefined,
  liveAlertEvent: null,

  setAlerts: (alerts) =>
    set({
      alerts,
    }),

  addAlert: (alert) =>
    set((state) => ({
      alerts: [
        alert,
        ...state.alerts.filter((a) => a.id !== alert.id),
      ],
    })),

  updateAlert: (id, updates) =>
    set((state) => {
      const updatedAlerts = state.alerts.map((alert) =>
        alert.id === id
          ? {
              ...alert,
              ...updates,
            }
          : alert
      );

      const updatedPendingNotifications =
        state.pendingNotifications.map((alert) =>
          alert.id === id
            ? {
                ...alert,
                ...updates,
              }
            : alert
        );

      const updatedSelected =
        state.selected?.id === id
          ? {
              ...state.selected,
              ...updates,
            }
          : state.selected;

      const updatedLiveAlertEvent =
        state.liveAlertEvent?.alert.id === id
          ? {
              ...state.liveAlertEvent,
              alert: {
                ...state.liveAlertEvent.alert,
                ...updates,
              },
            }
          : state.liveAlertEvent;

      return {
        alerts: updatedAlerts,
        pendingNotifications: updatedPendingNotifications,
        selected: updatedSelected,
        liveAlertEvent: updatedLiveAlertEvent,
      };
    }),

  dispatchLiveAlert: (alert) =>
    set((state) => {
      const now = Date.now();

      const eventTime = alert.timestamp
        ? new Date(alert.timestamp).getTime()
        : now;

      const validPending = state.pendingNotifications.filter(
        (a) =>
          a.id !== alert.id &&
          now -
            (a.timestamp
              ? new Date(a.timestamp).getTime()
              : now) <
            12000
      );

      return {
        liveAlertEvent: {
          alert,
          timestamp: now,
          sequence: (state.liveAlertEvent?.sequence ?? 0) + 1,
        },

        pendingNotifications:
          Number.isFinite(eventTime) && now - eventTime < 12000
            ? [alert, ...validPending]
            : validPending,

        alerts: [
          alert,
          ...state.alerts.filter((a) => a.id !== alert.id),
        ],
      };
    }),

  dismissPendingNotification: (id) =>
    set((state) => ({
      pendingNotifications:
        state.pendingNotifications.filter(
          (a) => a.id !== id
        ),
    })),

  selectAlert: (alert) =>
    set({
      selected: alert,
    }),
}));