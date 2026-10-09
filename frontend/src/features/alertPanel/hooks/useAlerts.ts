import { useEffect } from "react";
import { getAlerts } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";

export const useAlerts = () => {
  const setAlerts = useAlertStore((s) => s.setAlerts);

  useEffect(() => {
    getAlerts({ limit: 50, offset: 0 })
      .then((data) => {
        setAlerts(data.items);
      })
      .catch((err) => {
        console.error("❌ ERROR FETCHING ALERTS:", err);
      });
  }, [setAlerts]);
};