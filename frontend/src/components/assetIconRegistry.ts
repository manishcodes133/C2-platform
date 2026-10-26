export const ASSET_ICON_FILES: Record<string, string> = {
  CAMERA: "camera.svg",
  VEHICLE_ARMORED: "vehicle-armored.svg",
  VEHICLE_PATROL: "vehicle-patrol.svg",
  VEHICLE_TRUCK: "vehicle-truck.svg",
  VEHICLE_MEDICAL: "vehicle-medical.svg",
  VEHICLE_CONVOY: "vehicle-convoy.svg",
  RADAR: "radar.svg",
  JAMMER: "jammer.svg",
  DIRECTION_FINDER: "direction-finder.svg",
  C2_NODE: "c2-node.svg",
  RELAY: "relay.svg",
  EO_SENSOR: "eo-sensor.svg",
  SENSOR: "sensor.svg",
  ELECTRIC_FENCE: "electric-fence.svg",
  PIDS_NODE: "pids.svg",
  SIGNAL_ANALYZER: "signal-analyzer.svg",
  SAND_BOX: "sand-box.svg",
  LIGHT: "light.svg",
  ACCESS_POINT: "access-point.svg",
};

const iconCache: Record<string, string> = {};

const iconModules = import.meta.glob("./assetIcons/*.svg", { as: "raw", eager: true }) as Record<string, string>;

export function getRawIconSvg(assetType: string): string | null {
  const normalized = assetType.trim().toUpperCase();
  const fileName = ASSET_ICON_FILES[normalized];
  if (!fileName) return null;

  if (iconCache[fileName]) return iconCache[fileName];

  const path = `./assetIcons/${fileName}`;
  const raw = iconModules[path];
  if (raw) {
    iconCache[fileName] = raw;
  }
  return raw ?? null;
}