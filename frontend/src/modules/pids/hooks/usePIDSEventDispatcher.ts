import { useCallback, useRef } from "react";
import { usePIDSStore } from "../store/pidsStore";
import type { PIDSWebSocketEvent } from "./usePIDSWebSocket";
import type { PIDSAlarm, PIDSRecentHistoryEvent } from "../api";

export function usePIDSEventDispatcher() {
  const pushLiveAlarm = usePIDSStore((s) => s.pushLiveAlarm);
  const markAlarmCleared = usePIDSStore((s) => s.markAlarmCleared);
  const markAlarmAcknowledged = usePIDSStore((s) => s.markAlarmAcknowledged);
  const pushTimelineEvent = usePIDSStore((s) => s.pushTimelineEvent);
  
  const seqRef = useRef(0);

  const dispatch = useCallback((evt: PIDSWebSocketEvent) => {
    const seq = ++seqRef.current;
    const ts = new Date().toISOString();
    
    // Log the event strictly for ordering verification
    console.log(`[FRONTEND TRACE] WebSocket event received: ${evt.type}`, evt.payload);

    switch (evt.type) {
      case "pids.alarm.raised":
      case "pids.alarm.updated":
        console.log(`[FRONTEND TRACE] Store updating: pushLiveAlarm`);
        pushLiveAlarm(evt.payload as PIDSAlarm);
        break;
      case "pids.alarm.cleared": {
        const id = evt.payload?.id as string | undefined;
        if (id) markAlarmCleared(id);
        break;
      }
      case "pids.sensor.alarm": {
        console.log(`[FRONTEND TRACE] LEGACY EVENT: pids.sensor.alarm received (debugging only). Frontend is now a pure renderer; data mutations are handled via pids.alarm.raised / cleared.`);
        break;
      }
      case "pids.alarm.acknowledged": {
        const id = evt.payload?.id as string | undefined;
        if (id) markAlarmAcknowledged(id);
        break;
      }
      case "pids.alarm.history":
        pushTimelineEvent(evt.payload as PIDSRecentHistoryEvent);
        break;
      case "pids.device.registered":
      case "pids.communication.changed":
      case "pids.nm.connected":
      case "pids.nm.disconnected":
      case "pids.device.db_version":
      case "pids.device.devc_smry":
      case "pids.device.devc_type":
        // For now, no specific store action for these, just verify they flow through
        break;
      default:
        console.log(`[FRONTEND TRACE] COMPONENT IGNORES EVENT: ${evt.type}`);
        console.warn(`[DISPATCHER] Unknown event type: ${evt.type}`);
        break;
    }
  }, [pushLiveAlarm, markAlarmCleared, markAlarmAcknowledged, pushTimelineEvent]);

  return dispatch;
}
