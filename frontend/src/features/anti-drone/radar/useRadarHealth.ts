import { useEffect, useState } from "react";
import axios from "../../../api/axios";

export interface RadarHealthInfo {
  status: "CONNECTED" | "DISCONNECTED";
  connection: string;
  targetCount: number;
  updateRateHz: number;
  lastPacket: string | null;
  timestamp: string;
}

export function useRadarHealth(pollIntervalMs = 2000): RadarHealthInfo {
  const [health, setHealth] = useState<RadarHealthInfo>({
    status: "DISCONNECTED",
    connection: "",
    targetCount: 0,
    updateRateHz: 0,
    lastPacket: null,
    timestamp: new Date().toISOString(),
  });

  useEffect(() => {
    let cancelled = false;

    const checkHealth = async () => {
      try {
        const res = await axios.get("/anti-drone/radar-health");
        if (cancelled) return;
        const d = res.data;
        setHealth({
          status: d.radar_tcp === "CONNECTED" ? "CONNECTED" : "DISCONNECTED",
          connection: d.connection || "",
          targetCount: Number(d.targets ?? d.target_count ?? 0),
          updateRateHz: Number(d.messages_per_sec ?? d.update_rate_hz ?? 0),
          lastPacket: d.last_packet ?? null,
          timestamp: d.timestamp ?? new Date().toISOString(),
        });
      } catch {
        if (!cancelled) {
          setHealth((prev) => ({
            ...prev,
            status: "DISCONNECTED",
            updateRateHz: 0,
          }));
        }
      }
    };

    checkHealth();
    const timer = setInterval(checkHealth, pollIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollIntervalMs]);

  return health;
}
