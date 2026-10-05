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
    id: "map",
    label: "TACTICAL MAP",
    description: "Geospatial radar asset positions and live target tracks",
    defaultVisible: true,
    accent: "var(--ad-accent)",
  },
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
    id: "systemInfo",
    label: "SYSTEM INFO",
    description: "Radar operational subsystems and environmental telemetry",
    defaultVisible: true,
    accent: "#00FF9C",
  },
  {
    id: "systemHealth",
    label: "SYSTEM HEALTH",
    description: "Hardware resource utilization (CPU, RAM, Disk, Network)",
    defaultVisible: true,
    accent: "#007BFF",
  },
  {
    id: "alerts",
    label: "ALERTS",
    description: "Real-time threat and classification event feed",
    defaultVisible: true,
    accent: "#FF3B3B",
  },
];

export const DEFAULT_RADAR_PANEL_VISIBILITY: RadarPanelVisibility = {
  map: true,
  targetList: true,
  radarTelemetry: true,
  systemInfo: true,
  systemHealth: true,
  alerts: true,
};

export const RADAR_PANEL_STORAGE_KEY = "radarOperatorPanelVisibility";
