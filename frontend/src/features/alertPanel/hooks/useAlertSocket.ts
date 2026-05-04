import { useEffect } from "react";
import { connectAlertSocket } from "../services/alertSocket";
import { useAlertStore } from "../store/alertStore";

export const useAlertSocket = () => {
  const addAlert = useAlertStore((s) => s.addAlert);

  useEffect(() => {
    connectAlertSocket(addAlert);
  }, []);
};