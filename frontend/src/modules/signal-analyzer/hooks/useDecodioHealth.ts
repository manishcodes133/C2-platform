import { useEffect, useState } from "react";
import { getDecodioHealth, type DecodioHealth } from "../../../api/signalAnalyzer";

export default function useDecodioHealth() {
  const [health, setHealth] = useState<DecodioHealth | null>(null);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const check = async () => {
      if (pending) return;
      pending = true;
      try {
        const response = await getDecodioHealth();
        if (!disposed) setHealth(response.data);
      } catch {
        if (!disposed) setHealth(null);
      } finally {
        pending = false;
      }
    };
    void check();
    const timer = window.setInterval(check, 5000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);
  return health;
}
