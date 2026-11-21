export const ASSET_TYPE_OPTIONS = [
  { label: "Radar",            value: "RADAR"            },
  { label: "C2 Node",          value: "C2_NODE"          },
  { label: "Direction Finder", value: "DIRECTION_FINDER" },
  { label: "Jammer",           value: "JAMMER"           },
  { label: "Electric Fence",   value: "ELECTRIC_FENCE"   },
  { label: "Vehicle",          value: "VEHICLE"          },
  { label: "Signal Analyzer",  value: "SIGNAL_ANALYZER"  },
  { label: "VMS",              value: "VMS"              },
  { label: "PIDS Node",        value: "PIDS_NODE"        },
  { label: "Camera",           value: "CAMERA"           },
  { label: "Sand Box",         value: "SAND_BOX"         },
  { label: "Light",            value: "LIGHT"            },
  { label: "Access Control",   value: "ACCESS_CONTROL"   },
    { label: "APU Configuration", value: "APU"             },
    { label: "HPM",              value: "HPM"             },

] as const;

export type AssetTypeOption = (typeof ASSET_TYPE_OPTIONS)[number]["value"];

// Generic asset access alone must not expose every licensed module.
export const ASSET_TYPE_FEATURES: Record<AssetTypeOption, string> = {
  RADAR: "radar",
  C2_NODE: "tactical",
  DIRECTION_FINDER: "direction_finder",
  JAMMER: "jammer",
  ELECTRIC_FENCE: "electric_fence",
  VEHICLE: "vehicle",
  SIGNAL_ANALYZER: "signal_analyzer",
  VMS: "vms",
  PIDS_NODE: "pids",
  CAMERA: "vms",
  SAND_BOX: "flood_light",
  LIGHT: "flood_light",
  ACCESS_CONTROL: "access_control",
  APU: "jammer",
  // HPM is its own asset type and license feature, separate from the jammer.
  HPM: "hpm",
};

export const licensedAssetTypeOptions = (canFeature: (feature: string) => boolean) =>
  ASSET_TYPE_OPTIONS.filter(option => canFeature(ASSET_TYPE_FEATURES[option.value]));

export const normalizeAssetType = (value: string | null | undefined) => {
  const normalized = (value ?? "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  const condensed = normalized.replace(/_/g, "");

  if (condensed === "DF" || condensed === "DIRECTIONFINDER") {
    return "DIRECTION_FINDER";
  }
  if (condensed === "C2" || condensed === "C2NODE") {
    return "C2_NODE";
  }
  if (condensed === "JAMMER") {
    return "JAMMER";
  }
  if (condensed === "RADAR") {
    return "RADAR";
  }
  if (condensed === "ENERZIZER" || condensed === "ELECTRIC_FENCE") {
    return "ELECTRIC_FENCE";
  }
  if (condensed === "VMS") {
    return "VMS";
  }
  // Any VEHICLE_* type maps to the "VEHICLE" tab
  if (normalized.startsWith("VEHICLE")) {
    return "VEHICLE";
  }
  if (condensed === "PIDS" || condensed === "PIDSNODE") {
    return "PIDS_NODE";
  }
  if (condensed === "CAMERA") {
    return "CAMERA";
  }
  if (condensed === "SANDBOX" || condensed === "SAND_BOX") {
    return "SAND_BOX";
  }
  if (condensed === "LIGHT") {
    return "LIGHT";
  }
  if (condensed === "ACCESSCONTROL") {
    return "ACCESS_CONTROL";
  }

    if (condensed === "APU" || condensed === "APUCONFIGURATION") {
    return "APU";
  }
  return normalized;

};

export const metersToKmInput = (value: number | null | undefined) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "";
  }
  const kmValue = value / 1000;
  return Number.isInteger(kmValue) ? String(kmValue) : String(Number(kmValue.toFixed(3)));
};

export const kmInputToMeters = (value: string) => {
  const trimmed = value.trim(); 
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }
  return parsed * 1000;
};

export const validateRequired = (values: string[]) => values.every((value) => value.trim() !== "");

export const mapProfilesByAssetId = <T extends { asset_id: string }>(
  profiles: T[]
): Record<string, T> => {
  return profiles.reduce((acc, profile) => {
    acc[profile.asset_id] = profile;
    return acc;
  }, {} as Record<string, T>);
};
