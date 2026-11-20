export type DockZone = "left" | "center" | "right" | "bottom";
export type DockItem = { title: string; zone: DockZone };
export const DOCK_ZONES: DockZone[] = ["left", "center", "right", "bottom"];
export function readHiddenPanels(value: string | null): Set<string> {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0 && item.length <= 100) : []);
  } catch { return new Set(); }
}
export function resizeDockPair(first: number, second: number, delta: number, minimum = 160): [number, number] {
  const total = first + second;
  const limit = Math.min(minimum, total / 2);
  const next = Math.max(limit, Math.min(total - limit, first + delta));
  return [next, total - next];
}
export function visibleDockZones(items: DockItem[], hidden: ReadonlySet<string>, mounted: ReadonlySet<string>): Set<DockZone> {
  return new Set(items.filter(item => mounted.has(item.title) && !hidden.has(item.title)).map(item => item.zone));
}
export function defaultDockZone(title: string): DockZone {
  if (title === "Signal Filters") return "left";
  if (["Receiver Locations", "Location List", "Signal Details", "Signal Waveform"].includes(title)) return "right";
  if (["Band Utilization", "Top Active Frequencies", "Signal Classification", "Incidents", "Signal Statistics", "Signal Source"].includes(title)) return "bottom";
  return "center";
}
export function moveDockPanel(items: DockItem[], title: string, zone: DockZone, before?: string): DockItem[] {
  const next = items.filter(item => item.title !== title);
  const index = before ? next.findIndex(item => item.title === before && item.zone === zone) : -1;
  next.splice(index < 0 ? next.length : index, 0, { title, zone });
  return next;
}
export function readDockLayout(value: string | null): DockItem[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter((item): item is DockItem => {
      if (!item || typeof item.title !== "string" || !DOCK_ZONES.includes(item.zone) || seen.has(item.title)) return false;
      seen.add(item.title); return true;
    });
  } catch { return []; }
}
