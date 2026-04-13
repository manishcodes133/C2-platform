import type { ProtocolTheme, NormalizedFieldMap, RecentMessage } from "../../types/signalAnalyzer";

// -----------------------------------------------------------------------------
// Protocol theme map
// -----------------------------------------------------------------------------
export const PROTOCOL_THEME_MAP: Record<ProtocolTheme["key"], ProtocolTheme> = {
  tetrA: {
    key: "tetrA",
    label: "TETRA",
    textColor: "#9a3412",
    background: "#ffedd5",
    borderColor: "#fdba74",
  },
  dmr: {
    key: "dmr",
    label: "DMR",
    textColor: "#1d4ed8",
    background: "#dbeafe",
    borderColor: "#93c5fd",
  },
  p25: {
    key: "p25",
    label: "P25",
    textColor: "#14532d",
    background: "#dcfce7",
    borderColor: "#86efac",
  },
  nxdn: {
    key: "nxdn",
    label: "NXDN",
    textColor: "#5b21b6",
    background: "#ede9fe",
    borderColor: "#c4b5fd",
  },
  satcom: {
    key: "satcom",
    label: "SATCOM",
    textColor: "#0f766e",
    background: "#ccfbf1",
    borderColor: "#99f6e4",
  },
  unknown: {
    key: "unknown",
    label: "UNKNOWN",
    textColor: "#334155",
    background: "#e2e8f0",
    borderColor: "#cbd5e1",
  },
};

export const resolveProtocolTheme = (
  standard: string | null | undefined,
  protocol: string | null | undefined,
): ProtocolTheme => {
  const haystack = `${standard ?? ""} ${protocol ?? ""}`.toLowerCase();
  if (haystack.includes("tetra")) return PROTOCOL_THEME_MAP.tetrA;
  if (haystack.includes("dmr")) return PROTOCOL_THEME_MAP.dmr;
  if (haystack.includes("p25") || haystack.includes("project 25")) return PROTOCOL_THEME_MAP.p25;
  if (haystack.includes("nxdn")) return PROTOCOL_THEME_MAP.nxdn;
  if (haystack.includes("satcom") || haystack.includes("satellite")) return PROTOCOL_THEME_MAP.satcom;
  return PROTOCOL_THEME_MAP.unknown;
};

export const buildNormalizedFieldMap = (message: RecentMessage): NormalizedFieldMap => {
  const normalized: NormalizedFieldMap = {};
  const fields = message.parsed_fields ?? {};
  for (const [key, value] of Object.entries(fields)) {
    normalized[key.toLowerCase().replace(/[^a-z0-9]/g, "_")] = value;
  }
  return normalized;
};

// -----------------------------------------------------------------------------
// Format utils
// -----------------------------------------------------------------------------
export const formatBytes = (bytes: number | null | undefined): string => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
};

export const formatDuration = (seconds: number | null | undefined): string => {
  if (!seconds) return "0s";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}m ${remainingSeconds}s`;
};