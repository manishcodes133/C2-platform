export type FeedStatus = "live" | "waiting" | "stale" | "offline" | "server-disconnected";
export function controlFeedActive(connected: boolean, lastMessage: string | null, now = Date.now()): boolean {
  if (!connected || !lastMessage) return false;
  const age = now - Date.parse(lastMessage);
  return Number.isFinite(age) && age >= -5000 && age <= 60000;
}

export function signalFeedStatus(serverConnected: boolean, deviceConnected: boolean | null, hasFrame: boolean, stale: boolean): FeedStatus {
  if (!serverConnected) return "server-disconnected";
  if (deviceConnected === false) return "offline";
  if (!hasFrame) return "waiting";
  return stale ? "stale" : "live";
}
