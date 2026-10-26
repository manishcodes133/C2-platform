/** One configured authority for HTTP and WebSocket traffic. */
export function getApiBaseUrl(): string {
  const configured = (import.meta as any).env?.VITE_API_BASE_URL;
  if (configured) return String(configured).replace(/\/$/, "");
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:${window.location.protocol === "https:" ? "8443" : "8000"}`;
  }
  return "http://localhost:8000";
}
export function getWsBaseUrl(): string {
  return getApiBaseUrl().replace(/^http/, "ws");
}
