import { useEffect } from "react";
import { connectAlertSocket } from "../services/alertSocket";
import { useAlertStore } from "../store/alertStore";

export const useAlertSocket = () => {
  const addAlert = useAlertStore((s) => s.addAlert);

  useEffect(() => {
    const socket = connectAlertSocket(addAlert);
    return () => {
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  }, [addAlert]);
};