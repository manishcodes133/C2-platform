import { useCallback } from "react";
import { usePIDSStore } from "../store/pidsStore";
import type { PIDSWebSocketEvent } from "./usePIDSWebSocket";
import type { PIDSAlarm, PIDSRecentHistoryEvent } from "../api";

export function usePIDSEventDispatcher() {
  const pushLiveAlarm = usePIDSStore((s) => s.pushLiveAlarm);
  const markAlarmCleared = usePIDSStore((s) => s.markAlarmCleared);
  const markAlarmAcknowledged = usePIDSStore((s) => s.markAlarmAcknowledged);
  const pushTimelineEvent = usePIDSStore((s) => s.pushTimelineEvent);

  const dispatch = useCallback((evt: PIDSWebSocketEvent) => {
    switch (evt.type) {
      case "pids.alarm.raised":
      case "pids.alarm.updated":
      case "pids.alarm":
        if (evt.payload) {
          pushLiveAlarm(evt.payload as PIDSAlarm);
        }
        break;
      case "pids.alarm.cleared": {
        const id = evt.payload?.id as string | undefined;
        const clearedAt = evt.payload?.cleared_at as string | undefined;
        if (id) markAlarmCleared(id, clearedAt);
        break;
      }
      case "pids.sensor.alarm":
        break;
      case "pids.alarm.acknowledged": {
        const id = evt.payload?.id as string | undefined;
        const ackedAt = evt.payload?.acknowledged_at as string | undefined;
        if (id) markAlarmAcknowledged(id, ackedAt);
        break;
      }
      case "pids.alarm.history":
        pushTimelineEvent(evt.payload as PIDSRecentHistoryEvent);
        break;
      case "pids.device.registered":
      case "pids.device.updated":
      case "pids.device.comm_stat":
      case "pids.communication.changed":
      case "pids.nm.connected":
      case "pids.nm.disconnected":
      case "pids.device.db_version":
      case "pids.device.devc_smry":
      case "pids.device.devc_type":
      case "pids.sensor.trouble":
      case "pids.device.sensor_inuse":
      case "pids.device.control_inuse":
      case "pids.device.smry_inuse":
      case "pids.device.desc_updated":
        break;
      default:
        console.warn(`[PIDS DISPATCHER] Unhandled event type: ${evt.type}`);
        break;
    }
  }, [pushLiveAlarm, markAlarmCleared, markAlarmAcknowledged, pushTimelineEvent]);

  return dispatch;
}

