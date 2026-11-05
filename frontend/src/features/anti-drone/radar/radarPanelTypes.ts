/**
 * radarPanelTypes.ts — Panel visibility models and configuration for Operator Radar workspace
 */

export interface RadarPanelVisibility {
  map: boolean;
  targetList: boolean;
  radarTelemetry: boolean;
  systemInfo: boolean;
  systemHealth: boolean;
  alerts: boolean;
}

export type RadarPanelId = keyof RadarPanelVisibility;

export interface RadarPanelDef {
  id: RadarPanelId;
  label: string;
  description: string;
  defaultVisible: boolean;
  accent?: string;
}

export const RADAR_PANEL_DEFS: RadarPanelDef[] = [
  {
    id: "targetList",
    label: "TARGET LIST",
    description: "Sortable telemetry list of detected tracks and threats",
    defaultVisible: true,
    accent: "#FFD700",
  },
  {
    id: "radarTelemetry",
    label: "RADAR TELEMETRY",
    description: "Individual radar status, ranges, ports, and health",
    defaultVisible: true,
    accent: "var(--ad-accent)",
  },
  {
    id: "map",
    label: "TACTICAL MAP",
    description: "Geospatial radar asset positions and live target tracks",
    defaultVisible: false,
    accent: "var(--ad-accent)",
  },
  {
    id: "systemInfo",
    label: "SYSTEM INFO",
    description: "Radar operational subsystems and environmental telemetry",
    defaultVisible: false,
    accent: "#00FF9C",
  },
  {
    id: "systemHealth",
    label: "SYSTEM HEALTH",
    description: "Hardware resource utilization (CPU, RAM, Disk, Network)",
    defaultVisible: false,
    accent: "#007BFF",
  },
  {
    id: "alerts",
    label: "ALERTS",
    description: "Real-time threat and classification event feed",
    defaultVisible: false,
    accent: "#FF3B3B",
  },
];

export const DEFAULT_RADAR_PANEL_VISIBILITY: RadarPanelVisibility = {
  map: false,
  targetList: true,
  radarTelemetry: true,
  systemInfo: false,
  systemHealth: false,
  alerts: false,
};

export const RADAR_PANEL_STORAGE_KEY = "radarOperatorPanelVisibility";
