/**
 * Dynamic URL Resolution Utilities
 * Resolves URLs dynamically based on the current window location to support LAN and multi-system deployments.
 */

export const getWsUrl = (path: string): string => {
  const configuredWsUrl = (import.meta as any).env?.VITE_WS_URL as string | undefined;
  // Ensure we strip trailing slash from env variable if present
  let base = configuredWsUrl && configuredWsUrl.trim().length > 0
    ? configuredWsUrl.trim().replace(/\/+$/, "")
    : "";

  if (!base && typeof window !== "undefined") {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    base = `${protocol}//${window.location.hostname}:8000`;
  }

  if (!base) {
    base = "ws://localhost:8000";
  }

  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${cleanPath}`;
};

export const getHttpUrl = (path: string): string => {
  const configuredBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  let base = configuredBaseUrl && configuredBaseUrl.trim().length > 0
    ? configuredBaseUrl.trim().replace(/\/+$/, "")
    : "";

  if (!base && typeof window !== "undefined") {
    base = `${window.location.protocol}//${window.location.hostname}:8000`;
  }

  if (!base) {
    base = "http://localhost:8000";
  }

  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${cleanPath}`;
};