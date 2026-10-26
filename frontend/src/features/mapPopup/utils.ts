import type {
  PopupAlert,
  PopupGroup,
  PopupSeverity,
  RestoreAlert,
} from "../../types/mapPopup";

export const SEVERITY_RANK: Record<PopupSeverity, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export const SEVERITY_COLOR: Record<PopupSeverity, string> = {
  LOW: "#22c55e",
  MEDIUM: "#eab308",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};

export const normalizeSeverity = (value: string | null | undefined): PopupSeverity => {
  const upper = (value ?? "").toUpperCase();
  return upper === "CRITICAL" || upper === "HIGH" || upper === "MEDIUM" ? upper : "LOW";
};

const timeOf = (a: { created_at: string | null; firstSeen: number }): number => {
  const t = a.created_at ? Date.parse(a.created_at) : NaN;
  return Number.isNaN(t) ? a.firstSeen : t;
};

/** Same type + name + (rounded) location => one pop-up with a counter. */
export const groupKey = (a: RestoreAlert): string => {
  const loc =
    a.location && a.location.lat !== null && a.location.lon !== null
      ? `${a.location.lat.toFixed(4)},${a.location.lon.toFixed(4)}`
      : "unknown";
  return `${a.source}|${a.alert_type ?? ""}|${a.alert_name ?? ""}|${loc}`;
};

/** Groups ordered most severe first, then newest first. */
export const buildGroups = (alerts: Record<string, PopupAlert>): PopupGroup[] => {
  const byKey = new Map<string, PopupAlert[]>();
  for (const alert of Object.values(alerts)) {
    const key = groupKey(alert);
    const list = byKey.get(key);
    if (list) list.push(alert);
    else byKey.set(key, [alert]);
  }

  const groups: PopupGroup[] = [];
  for (const [key, list] of byKey) {
    list.sort((a, b) => timeOf(b) - timeOf(a));
    const severity = list.reduce<PopupSeverity>((best, a) => {
      const s = normalizeSeverity(a.severity);
      return SEVERITY_RANK[s] > SEVERITY_RANK[best] ? s : best;
    }, "LOW");
    groups.push({ key, latest: list[0], alerts: list, count: list.length, severity });
  }

  groups.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      timeOf(b.latest) - timeOf(a.latest),
  );
  return groups;
};

export const formatDistance = (m: number | null): string => {
  if (m === null) return "";
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
};

export const formatTime = (iso: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString();
};
