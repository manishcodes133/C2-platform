import { useEffect, useState } from "react";
import axios from "../../../api/axios";

export interface RadarHealthInfo {
  status: "CONNECTED" | "DEGRADED" | "DISCONNECTED";
  connection: string;
  targetCount: number;
  updateRateHz: number;
  lastPacket: string | null;
  connectedRadars: number;
  totalRadars: number;
  radars?: any[];
  timestamp: string;
}

export function useRadarHealth(pollIntervalMs = 2000): RadarHealthInfo {
  const [health, setHealth] = useState<RadarHealthInfo>({
    status: "DISCONNECTED",
    connection: "",
    targetCount: 0,
    updateRateHz: 0,
    lastPacket: null,
    connectedRadars: 0,
    totalRadars: 0,
    timestamp: new Date().toISOString(),
  });

  useEffect(() => {
    let cancelled = false;

    const checkHealth = async () => {
      try {
        const res = await axios.get("/anti-drone/radar-health");
        if (cancelled) return;
        const d = res.data;
        const connRadars = Number(d.connected_radars ?? (d.radar_tcp === "CONNECTED" ? 1 : 0));
        const totRadars = Number(d.total_radars ?? 1);
        const isDegraded = connRadars > 0 && connRadars < totRadars;
        const statusVal: "CONNECTED" | "DEGRADED" | "DISCONNECTED" =
          connRadars === 0
            ? "DISCONNECTED"
            : isDegraded
              ? "DEGRADED"
              : "CONNECTED";

        setHealth({
          status: statusVal,
          connection: d.connection || (d.radars?.[0]?.ip_address ? `${d.radars[0].ip_address}:${d.radars[0].tcp_port}` : "127.0.0.1:5001"),
          targetCount: Number(d.targets ?? d.target_count ?? 0),
          updateRateHz: Number(d.messages_per_sec ?? d.update_rate_hz ?? 0),
          lastPacket: d.last_packet ?? null,
          connectedRadars: connRadars,
          totalRadars: totRadars,
          radars: d.radars ?? [],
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
