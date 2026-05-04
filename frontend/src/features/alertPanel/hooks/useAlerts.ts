import { useEffect } from "react";
import { getAlerts } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";

export const useAlerts = () => {
  const setAlerts = useAlertStore((s) => s.setAlerts);

  useEffect(() => {
    getAlerts().then(setAlerts);
  }, []);
};