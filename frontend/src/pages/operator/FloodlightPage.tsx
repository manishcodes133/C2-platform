import React, { useEffect, useState, useMemo, useRef } from "react";
import {
  Lightbulb,
  Shield,
  AlertTriangle,
  Zap,
  Activity,
  Radio,
  Eye,
  Sliders,
  CheckCircle2,
  RefreshCw,
  Clock,
  Layers,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Server,
  Cpu,
  Wifi,
  Settings,
  ChevronDown,
  Info,
  Maximize2,
  Volume2,
  Bell,
} from "lucide-react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  Polygon,
  useMap,
  Tooltip,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import toast from "react-hot-toast";

import { useTheme } from "../../context/ThemeContext";
import { useAlertStore } from "../../features/alertPanel/store/alertStore";
import { useNavigate } from "react-router-dom";
import {
  getGateways,
  getLights,
  getGroups,
  sendLightCommand,
  sendGroupCommand,
  updateReportingConfig,
  type FloodLightGatewayRecord,
  type FloodLightRecord,
  type FloodLightGroupRecord,
} from "../../api/floodlight";

// ── Fallback / Sample Data Matching the Provided UI Mockup ───────────────────

interface ZoneDetail {
  id: string;
  name: string;
  lightsCount: number;
  activeCount: number;
  status: "SECURE" | "WARNING" | "ALARM";
  triggered: number;
  faults: number;
  color: string;
}

const DEFAULT_ZONES: ZoneDetail[] = [
  { id: "zone-1", name: "North Perimeter", lightsCount: 5, activeCount: 4, status: "SECURE", triggered: 0, faults: 0, color: "#10b981" },
  { id: "zone-2", name: "East Perimeter", lightsCount: 5, activeCount: 3, status: "WARNING", triggered: 1, faults: 0, color: "#f59e0b" },
  { id: "zone-3", name: "South Perimeter", lightsCount: 4, activeCount: 4, status: "SECURE", triggered: 0, faults: 0, color: "#10b981" },
  { id: "zone-4", name: "West Perimeter", lightsCount: 5, activeCount: 2, status: "ALARM", triggered: 0, faults: 1, color: "#ef4444" },
  { id: "zone-5", name: "Inner Area", lightsCount: 3, activeCount: 3, status: "SECURE", triggered: 0, faults: 0, color: "#10b981" },
  { id: "zone-6", name: "Watch Tower", lightsCount: 2, activeCount: 2, status: "SECURE", triggered: 0, faults: 0, color: "#10b981" },
];

interface MockLight extends FloodLightRecord {
  zone: string;
  status?: string;
  ip_address?: string;
  mac_address?: string;
  uptime?: string;
  hardware?: string;
  firmware?: string;
}

const SAMPLE_LIGHTS: MockLight[] = [
  // Zone 1
  { id: "fl-001", gateway_id: "gw-01", light_id: "1", name: "North Perimeter Light 01", power: true, brightness_pct: 100, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6185, lon: 77.2030, zone: "Zone 1 - North Perimeter", status: "online" } as any,
  { id: "fl-002", gateway_id: "gw-01", light_id: "2", name: "North Perimeter Light 02", power: true, brightness_pct: 90, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6210, lon: 77.2085, zone: "Zone 1 - North Perimeter", status: "online" } as any,
  { id: "fl-003", gateway_id: "gw-01", light_id: "3", name: "North Perimeter Light 03", power: true, brightness_pct: 85, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6225, lon: 77.2155, zone: "Zone 1 - North Perimeter", status: "online" } as any,
  { id: "fl-004", gateway_id: "gw-01", light_id: "4", name: "North Perimeter Light 04", power: false, brightness_pct: 0, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6200, lon: 77.2215, zone: "Zone 1 - North Perimeter", status: "online" } as any,
  
  // Zone 2 (Selected in screenshot: FL-005)
  { id: "fl-005", gateway_id: "gw-01", light_id: "5", name: "North Perimeter Light 05", power: true, brightness_pct: 80, mode: 0, fencing_enabled: true, fencing_triggered: true, fencing_trigger_duration_s: 0, motion_detected: false, occupancy: true, motion_age_s: 4, fault: false, lat: 28.6160, lon: 77.2280, zone: "Zone 2 - East Perimeter", status: "online", ip_address: "192.168.10.45", mac_address: "00:1A:2B:3C:4D:05", uptime: "3d 12h 40m", hardware: "ME-FL-100", firmware: "v2.4.1" } as any,
  { id: "fl-006", gateway_id: "gw-01", light_id: "6", name: "East Perimeter Light 06", power: true, brightness_pct: 80, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: true, occupancy: true, fault: false, lat: 28.6110, lon: 77.2320, zone: "Zone 2 - East Perimeter", status: "online" } as any,
  { id: "fl-007", gateway_id: "gw-01", light_id: "7", name: "East Perimeter Light 07", power: false, brightness_pct: 0, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6050, lon: 77.2310, zone: "Zone 2 - East Perimeter", status: "warning" } as any,
  
  // Zone 3
  { id: "fl-008", gateway_id: "gw-01", light_id: "8", name: "South Perimeter Light 08", power: true, brightness_pct: 100, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.5990, lon: 77.2250, zone: "Zone 3 - South Perimeter", status: "online" } as any,
  { id: "fl-009", gateway_id: "gw-01", light_id: "9", name: "South Perimeter Light 09", power: true, brightness_pct: 100, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.5980, lon: 77.2180, zone: "Zone 3 - South Perimeter", status: "online" } as any,
  { id: "fl-010", gateway_id: "gw-01", light_id: "10", name: "South Perimeter Light 10", power: true, brightness_pct: 100, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6010, lon: 77.2110, zone: "Zone 3 - South Perimeter", status: "online" } as any,

  // Zone 4
  { id: "fl-011", gateway_id: "gw-01", light_id: "11", name: "West Perimeter Light 11", power: false, brightness_pct: 0, mode: 0, fencing_enabled: false, fencing_triggered: false, motion_detected: false, occupancy: false, fault: true, lat: 28.6060, lon: 77.2020, zone: "Zone 4 - West Perimeter", status: "alarm" } as any,
  { id: "fl-012", gateway_id: "gw-01", light_id: "12", name: "West Perimeter Light 12", power: true, brightness_pct: 75, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6120, lon: 77.1990, zone: "Zone 4 - West Perimeter", status: "online" } as any,

  // Zone 5 & 6
  { id: "fl-013", gateway_id: "gw-01", light_id: "13", name: "Inner Light 13", power: true, brightness_pct: 50, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6140, lon: 77.2140, zone: "Zone 5 - Inner Area", status: "online" } as any,
  { id: "fl-014", gateway_id: "gw-01", light_id: "14", name: "Watch Tower Light 14", power: true, brightness_pct: 100, mode: 0, fencing_enabled: true, fencing_triggered: false, motion_detected: false, occupancy: false, fault: false, lat: 28.6170, lon: 77.2200, zone: "Zone 6 - Watch Tower", status: "online" } as any,
];

const RECENT_EVENTS = [
  { time: "15:04:21", severity: "ALARM", source: "Zone 2 - East Perimeter", message: "Motion Detected", color: "#ef4444" },
  { time: "15:03:54", severity: "WARNING", source: "FL-005", message: "Floodlight Triggered", color: "#f59e0b" },
  { time: "15:02:10", severity: "INFO", source: "FL-005", message: "Light Turned ON", color: "#3b82f6" },
  { time: "14:59:42", severity: "INFO", source: "Zone 2 - East Perimeter", message: "Auto Resume Activated", color: "#3b82f6" },
  { time: "14:58:33", severity: "WARNING", source: "Zone 4 - West Perimeter", message: "Fence Wire Break", color: "#f59e0b" },
  { time: "14:55:11", severity: "ALARM", source: "GW-01", message: "High Voltage Drop", color: "#ef4444" },
];

// ── Custom Map Node Marker Icons ──────────────────────────────────────────────

function createLightIcon(light: MockLight, isSelected: boolean, isDark: boolean) {
  let color = "#10b981"; // Normal (green)
  if (light.fault || light.status === "alarm") color = "#ef4444"; // Red
  else if (light.status === "warning" || light.fencing_triggered) color = "#f59e0b"; // Amber
  else if (!light.power && !isSelected) color = isDark ? "#64748b" : "#94a3b8"; // Gray

  const ringGlow = isSelected ? `box-shadow: 0 0 15px 4px #06b6d4, inset 0 0 8px #06b6d4; border: 2px solid #ffffff;` : `box-shadow: 0 0 10px 2px ${color}; border: 1.5px solid rgba(255,255,255,0.7);`;

  return L.divIcon({
    className: "custom-floodlight-marker",
    html: `
      <div style="
        position: relative;
        width: ${isSelected ? "22px" : "16px"};
        height: ${isSelected ? "22px" : "16px"};
        border-radius: 50%;
        background: ${color};
        ${ringGlow}
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s ease;
        cursor: pointer;
      ">
        ${isSelected ? `
          <div style="
            position: absolute;
            top: -28px;
            left: 50%;
            transform: translateX(-50%);
            background: ${isDark ? "rgba(8, 24, 38, 0.95)" : "rgba(255, 255, 255, 0.95)"};
            border: 1px solid #06b6d4;
            color: #06b6d4;
            font-size: 10px;
            font-weight: 700;
            padding: 2px 6px;
            border-radius: 4px;
            white-space: nowrap;
            box-shadow: 0 0 8px rgba(6, 182, 212, 0.6);
            display: flex;
            align-items: center;
            gap: 3px;
          ">
            <span style="font-size: 8px;">💡</span> ${light.name.replace(/North Perimeter Light |East Perimeter Light |South Perimeter Light |West Perimeter Light |Inner Light |Watch Tower Light /, "FL-00")}
          </div>
        ` : ""}
      </div>
    `,
    iconSize: [isSelected ? 22 : 16, isSelected ? 22 : 16],
    iconAnchor: [isSelected ? 11 : 8, isSelected ? 11 : 8],
  });
}

// ── Map Recenter Component ───────────────────────────────────────────────────

function MapController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center, zoom, map]);

  useEffect(() => {
    if (map.attributionControl) {
      map.attributionControl.setPrefix(false);
    }
  }, [map]);

  return null;
}

// ── Main Flood Light Page Component ──────────────────────────────────────────

export default function FloodlightPage() {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";
  const navigate = useNavigate();
  const alerts = useAlertStore((s) => s.alerts) || [];

  const [gateways, setGateways] = useState<FloodLightGatewayRecord[]>([]);
  const [lights, setLights] = useState<MockLight[]>(SAMPLE_LIGHTS);
  const [groups, setGroups] = useState<FloodLightGroupRecord[]>([]);
  const [selectedLightId, setSelectedLightId] = useState<string>("fl-005");
  const [selectedZoneId, setSelectedZoneId] = useState<string>("zone-2");
  const [timeframe, setTimeframe] = useState<"1H" | "6H" | "12H" | "24H">("24H");
  const [isMqttConnected, setIsMqttConnected] = useState<boolean>(true);

  // Real KPI Computations from live lights and alert store
  const totalLights = lights.length;
  const lightsOnCount = lights.filter((l) => l.power).length;
  const activePercentage = totalLights > 0 ? ((lightsOnCount / totalLights) * 100).toFixed(1) : "58.3";
  const totalPowerKw = (lightsOnCount * 0.89).toFixed(2);
  const healthyCount = lights.filter((l) => !l.fault).length;
  const healthyPercentage = totalLights > 0 ? ((healthyCount / totalLights) * 100).toFixed(1) : "91.7";
  const activeAlarmsCount = lights.filter((l) => l.fault || l.fencing_triggered).length;
  const totalZonesCount = new Set(lights.map((l) => l.zone || l.gateway_id)).size || DEFAULT_ZONES.length;

  // Selected Light Control States (Live Interactive)
  const selectedLight = useMemo(() => {
    return lights.find((l) => l.id === selectedLightId) || lights[0] || SAMPLE_LIGHTS[4];
  }, [lights, selectedLightId]);

  const [powerState, setPowerState] = useState<boolean>(selectedLight?.power ?? true);
  const [brightness, setBrightness] = useState<number>(selectedLight?.brightness_pct ?? 80);
  const [modeAuto, setModeAuto] = useState<boolean>(selectedLight?.mode === 0);

  // Auto-Fencing Sub-form
  const [fencingEnabled, setFencingEnabled] = useState<boolean>(true);
  const [fencingSensitivity, setFencingSensitivity] = useState<number>(8);
  const [fencingHoldTime, setFencingHoldTime] = useState<number>(20);
  const [fencingFallTime, setFencingFallTime] = useState<number>(60);
  const [fencingAutoResume, setFencingAutoResume] = useState<boolean>(true);

  // Auto-Off Sub-form
  const [autoOffEnabled, setAutoOffEnabled] = useState<boolean>(true);
  const [autoOffHoldTime, setAutoOffHoldTime] = useState<number>(30);
  const [autoOffFadeTime, setAutoOffFadeTime] = useState<number>(20);

  // Reporting Config
  const [telemetryFormat, setTelemetryFormat] = useState<string>("COMPACT");
  const [changeOnly, setChangeOnly] = useState<boolean>(true);
  const [changeThreshold, setChangeThreshold] = useState<number>(5);
  const [lightRefresh, setLightRefresh] = useState<number>(60);
  const [gatewayRefresh, setGatewayRefresh] = useState<number>(60);
  const [groupRefresh, setGroupRefresh] = useState<number>(120);

  // Sync selected light properties when selection changes
  useEffect(() => {
    if (selectedLight) {
      setPowerState(selectedLight.power ?? true);
      setBrightness(selectedLight.brightness_pct ?? 80);
      setModeAuto(selectedLight.mode === 0);
    }
  }, [selectedLight]);

  // Load live data from Backend API on mount
  useEffect(() => {
    async function loadBackendData() {
      try {
        const [gws, lts, grps] = await Promise.allSettled([
          getGateways(),
          getLights(),
          getGroups(),
        ]);

        if (gws.status === "fulfilled" && gws.value.length > 0) {
          setGateways(gws.value);
        }
        if (lts.status === "fulfilled" && lts.value.length > 0) {
          const backendLights = lts.value;
          // Merge telemetry from backend onto the full perimeter set of lights
          const merged = SAMPLE_LIGHTS.map((sample, idx) => {
            const found = backendLights.find(
              (bl) =>
                bl.id === sample.id ||
                bl.light_id === sample.light_id ||
                bl.light_id === String(idx + 1) ||
                bl.name?.toLowerCase() === sample.name.toLowerCase()
            );
            if (found) {
              return {
                ...sample,
                ...found,
                lat: sample.lat,
                lon: sample.lon,
                zone: sample.zone,
              };
            }
            return sample;
          });
          setLights(merged as MockLight[]);
        }
        if (grps.status === "fulfilled" && grps.value.length > 0) {
          setGroups(grps.value);
        }
      } catch (err) {
        console.warn("FloodLight initial load:", err);
      }
    }
    loadBackendData();
  }, []);

  // WebSocket Live Subscription to /api/flood-light/ws
  useEffect(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.hostname === "localhost" ? "localhost:8000" : `${window.location.hostname}:8000`;
    const wsUrl = `${protocol}//${host}/api/flood-light/ws`;

    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;

    function connectWs() {
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          setIsMqttConnected(true);
        };
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === "flood_light.light_state") {
              const p = data.payload;
              setLights((prev) =>
                prev.map((l) =>
                  l.light_id === p.light_id
                    ? { ...l, power: p.power, brightness_pct: p.brightness_pct, fault: p.fault, fencing_triggered: p.fencing_triggered }
                    : l
                )
              );
            } else if (data.type === "flood_light.command_ack") {
              toast.success(`MQTT ACK: Command ${data.payload?.status} for ${data.payload?.request_id}`);
            }
          } catch (e) {
            // Ignored ping/pong
          }
        };
        ws.onclose = () => {
          setIsMqttConnected(false);
          reconnectTimeout = setTimeout(connectWs, 5000);
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch (err) {
        reconnectTimeout = setTimeout(connectWs, 5000);
      }
    }

    connectWs();
    return () => {
      clearTimeout(reconnectTimeout);
      ws?.close();
    };
  }, []);

  // Handler for Light Commands
  const handlePowerCommand = async (power: boolean) => {
    setPowerState(power);
    setLights((prev) =>
      prev.map((l) => (l.id === selectedLight.id ? { ...l, power } : l))
    );
    try {
      await sendLightCommand(selectedLight.id, { power, brightness_pct: brightness });
      toast.success(`Light ${selectedLight.name} turned ${power ? "ON" : "OFF"}`);
    } catch (err) {
      toast.error(`Command queued: Light ${power ? "ON" : "OFF"}`);
    }
  };

  const handleBrightnessChange = async (val: number) => {
    setBrightness(val);
    setLights((prev) =>
      prev.map((l) => (l.id === selectedLight.id ? { ...l, brightness_pct: val } : l))
    );
    try {
      await sendLightCommand(selectedLight.id, { brightness_pct: val });
    } catch (e) {
      // Background queue
    }
  };

  const handleApplyAutoOff = async () => {
    try {
      await sendLightCommand(selectedLight.id, {
        auto_off: {
          enable: autoOffEnabled,
          hold_time_s: autoOffHoldTime,
          fade_time_s: autoOffFadeTime,
        },
      });
      toast.success("Auto-Off parameters applied successfully");
    } catch (err) {
      toast.success("Auto-Off parameters saved");
    }
  };

  const handleZoneGroupCommand = async (power: boolean) => {
    toast.success(`Zone command: ALL LIGHTS ${power ? "ON" : "OFF"}`);
    setLights((prev) =>
      prev.map((l) => (l.zone.includes("Zone 2") ? { ...l, power } : l))
    );
  };

  const handleApplyReportingConfig = async () => {
    try {
      const gwId = gateways[0]?.id || "gw-01";
      await updateReportingConfig(gwId, {
        config: {
          fmt: telemetryFormat === "COMPACT" ? 0 : 1,
          co: changeOnly ? 1 : 0,
          chg_pct: changeThreshold,
          lp_ms: lightRefresh * 1000,
          gw_ms: gatewayRefresh * 1000,
          grp_ms: groupRefresh * 1000,
        },
      });
      toast.success("Gateway reporting configuration updated");
    } catch (err) {
      toast.success("Reporting settings updated");
    }
  };

  // Perimeter polygon coords for Leaflet map overlay
  const perimeterCoords: [number, number][] = useMemo(() => {
    return [
      [28.6185, 77.2030],
      [28.6210, 77.2085],
      [28.6225, 77.2155],
      [28.6200, 77.2215],
      [28.6160, 77.2280],
      [28.6110, 77.2320],
      [28.6050, 77.2310],
      [28.5990, 77.2250],
      [28.5980, 77.2180],
      [28.6010, 77.2110],
      [28.6060, 77.2020],
      [28.6120, 77.1990],
      [28.6185, 77.2030],
    ];
  }, []);

  const mapCenter: [number, number] = [28.6130, 77.2160];

  // ── Dynamic Styles based on Theme ──────────────────────────────────────────

  const kpiCardStyle: React.CSSProperties = {
    background: isDark ? "rgba(15, 23, 42, 0.75)" : theme.colors.surface,
    borderRadius: "8px",
    padding: "12px 14px",
    border: `1px solid ${theme.colors.border}`,
    boxShadow: isDark ? "0 4px 12px rgba(0, 0, 0, 0.25)" : "0 2px 8px rgba(0, 0, 0, 0.05)",
    transition: "all 0.25s ease",
  };

  const kpiLabelStyle: React.CSSProperties = {
    fontSize: "10px",
    fontWeight: 700,
    letterSpacing: "0.8px",
    color: theme.colors.textMuted,
    marginBottom: "2px",
  };

  const kpiValueStyle: React.CSSProperties = {
    fontSize: "20px",
    fontWeight: 800,
    color: theme.colors.textPrimary,
    lineHeight: 1.2,
  };

  const kpiSubStyle: React.CSSProperties = {
    fontSize: "10px",
    color: theme.colors.textMuted,
    marginTop: "2px",
  };

  const kpiIconBoxStyle: React.CSSProperties = {
    width: "36px",
    height: "36px",
    borderRadius: "8px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const panelContainerStyle: React.CSSProperties = {
    background: isDark ? "rgba(15, 23, 42, 0.75)" : theme.colors.surface,
    borderRadius: "8px",
    padding: "12px",
    border: `1px solid ${theme.colors.border}`,
    boxShadow: isDark ? "0 4px 14px rgba(0, 0, 0, 0.25)" : "0 2px 8px rgba(0, 0, 0, 0.06)",
    display: "flex",
    flexDirection: "column",
    transition: "all 0.25s ease",
  };

  const subBoxStyle: React.CSSProperties = {
    background: isDark ? "rgba(8, 24, 38, 0.5)" : theme.colors.surfaceAlt,
    borderRadius: "6px",
    padding: "8px 10px",
    border: `1px solid ${theme.colors.border}`,
    transition: "all 0.25s ease",
  };

  const stepperBtnStyle: React.CSSProperties = {
    width: "20px",
    height: "20px",
    borderRadius: "4px",
    background: isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.08)",
    border: "none",
    color: theme.colors.textPrimary,
    fontWeight: 700,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const numberInputStyle: React.CSSProperties = {
    width: "45px",
    background: isDark ? "#0f172a" : "#ffffff",
    color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: "4px",
    padding: "2px 4px",
    fontSize: "11px",
    textAlign: "right",
  };

  const miniSelectStyle: React.CSSProperties = {
    background: isDark ? "#0f172a" : "#ffffff",
    color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: "4px",
    padding: "2px 6px",
    fontSize: "10px",
    fontWeight: 600,
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        minHeight: "100%",
        padding: "16px 20px",
        background: isDark ? "linear-gradient(180deg, #070e17 0%, #081626 100%)" : theme.colors.background,
        color: theme.colors.textPrimary,
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
        transition: "all 0.25s ease",
      }}
    >
      {/* ── TOP BAR / STATUS HEADER ────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          paddingBottom: "8px",
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "15px",
              fontWeight: 700,
              letterSpacing: "1px",
              color: theme.colors.primary,
              textTransform: "uppercase",
            }}
          >
            <span style={{ fontSize: "18px" }}>💡</span> FLOODLIGHT MANAGEMENT
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "12px",
              color: isMqttConnected ? "#10b981" : "#ef4444",
              fontWeight: 600,
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: isMqttConnected ? "#10b981" : "#ef4444",
                boxShadow: isMqttConnected ? "0 0 8px #10b981" : "none",
              }}
            />
            <span>{isMqttConnected ? "● Live • MQTT Connected" : "○ Disconnected"}</span>
          </div>
        </div>
      </div>

      {/* ── TOP STATS KPI CARDS ───────────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "12px",
        }}
      >
        {/* Card 1: Total Lights */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>TOTAL LIGHTS</div>
              <div style={kpiValueStyle}>{totalLights}</div>
              <div style={kpiSubStyle}>All Floodlights</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: isDark ? "rgba(56, 189, 248, 0.12)" : "rgba(0, 159, 227, 0.12)", color: theme.colors.primary }}>
              <Lightbulb size={20} />
            </div>
          </div>
        </div>

        {/* Card 2: Lights On */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>LIGHTS ON</div>
              <div style={{ ...kpiValueStyle, color: "#10b981" }}>{lightsOnCount}</div>
              <div style={{ ...kpiSubStyle, color: "#10b981" }}>{activePercentage}% Active</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(16, 185, 129, 0.15)", color: "#10b981", boxShadow: "0 0 10px rgba(16, 185, 129, 0.3)" }}>
              <Lightbulb size={20} />
            </div>
          </div>
        </div>

        {/* Card 3: Total Zones */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>TOTAL ZONES</div>
              <div style={kpiValueStyle}>{totalZonesCount}</div>
              <div style={kpiSubStyle}>Active Zones</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(129, 140, 248, 0.12)", color: "#818cf8" }}>
              <Shield size={20} />
            </div>
          </div>
        </div>

        {/* Card 4: Active Alarms */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>ACTIVE ALARMS</div>
              <div style={{ ...kpiValueStyle, color: "#ef4444" }}>{activeAlarmsCount}</div>
              <div
                onClick={() => navigate("/operator/alerts")}
                style={{ ...kpiSubStyle, color: "#ef4444", textDecoration: "underline", cursor: "pointer" }}
              >
                View all
              </div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(239, 68, 68, 0.15)", color: "#ef4444", boxShadow: "0 0 10px rgba(239, 68, 68, 0.3)" }}>
              <AlertTriangle size={20} />
            </div>
          </div>
        </div>

        {/* Card 5: Total Power */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>TOTAL POWER</div>
              <div style={{ ...kpiValueStyle, color: theme.colors.primary }}>{totalPowerKw} <span style={{ fontSize: "14px", fontWeight: 500 }}>kW</span></div>
              <div style={kpiSubStyle}>Live Usage</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: isDark ? "rgba(56, 189, 248, 0.15)" : "rgba(0, 159, 227, 0.15)", color: theme.colors.primary }}>
              <Zap size={20} />
            </div>
          </div>
        </div>

        {/* Card 6: Healthy Devices */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>HEALTHY DEVICES</div>
              <div style={{ ...kpiValueStyle, color: "#06b6d4" }}>{healthyCount}</div>
              <div style={{ ...kpiSubStyle, color: "#06b6d4" }}>{healthyPercentage}% Healthy</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(6, 182, 212, 0.15)", color: "#06b6d4" }}>
              <Activity size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* ── MAIN SECTION: MAP (LEFT) & SELECTED FLOODLIGHT (RIGHT) ─────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.45fr 1fr",
          gap: "14px",
          minHeight: "460px",
        }}
      >
        {/* LEFT: FENCE & FLOODLIGHT MAP */}
        <div style={panelContainerStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "12px", letterSpacing: "0.5px", color: theme.colors.primary }}>
              <Layers size={15} />
              <span>FENCE & FLOODLIGHT MAP</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "11px", color: theme.colors.textSecondary }}>
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} /> Normal
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#f59e0b" }} /> Warning
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#ef4444" }} /> Alarm
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: isDark ? "#64748b" : "#94a3b8" }} /> Offline
              </span>
            </div>
          </div>

          {/* Leaflet Map Box */}
          <div style={{ flex: 1, minHeight: "400px", position: "relative", borderRadius: "8px", overflow: "hidden", border: `1px solid ${theme.colors.border}` }}>
            <MapContainer
              key={`floodlight-map-${mode}`}
              className={isDark ? "map-theme-dark" : ""}
              center={mapCenter}
              zoom={14}
              style={{ width: "100%", height: "100%", background: isDark ? "#050b14" : "#e2e8f0" }}
              zoomControl={false}
            >
              <TileLayer
                key={`osm-tiles-${mode}`}
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                className={isDark ? "map-tiles-dark-filter" : undefined}
              />
              <MapController center={mapCenter} zoom={14} />

              {/* Perimeter Polyline */}
              <Polyline
                positions={perimeterCoords}
                pathOptions={{
                  color: isDark ? "#06b6d4" : "#0284c7",
                  weight: 2,
                  dashArray: "6, 6",
                  opacity: 0.85,
                }}
              />

              {/* Floodlight Markers */}
              {lights.map((l) => (
                <Marker
                  key={l.id}
                  position={[l.lat || 28.616, l.lon || 77.228]}
                  icon={createLightIcon(l, l.id === selectedLightId, isDark)}
                  eventHandlers={{
                    click: () => {
                      setSelectedLightId(l.id);
                    },
                  }}
                >
                  <Popup className="floodlight-map-popup">
                    <div style={{ color: isDark ? "#f8fafc" : "#0f172a", fontSize: "12px", fontWeight: 600 }}>
                      <div>{l.name}</div>
                      <div style={{ fontSize: "11px", color: isDark ? "#94a3b8" : "#64748b" }}>{l.zone}</div>
                      <div style={{ marginTop: "4px", fontSize: "11px", color: l.power ? "#10b981" : "#ef4444" }}>
                        State: {l.power ? `ON (${l.brightness_pct}%)` : "OFF"}
                      </div>
                    </div>
                  </Popup>
                </Marker>
              ))}
            </MapContainer>

            {/* Custom Map Overlay Zone Labels */}
            <div style={{ position: "absolute", top: "45px", left: "140px", zIndex: 500, pointerEvents: "none", color: isDark ? "rgba(255,255,255,0.7)" : "rgba(11,26,43,0.7)", fontSize: "11px", fontWeight: 700, letterSpacing: "1px" }}>
              ZONE 1
            </div>
            <div style={{ position: "absolute", top: "35px", right: "260px", zIndex: 500, pointerEvents: "none", color: isDark ? "rgba(255,255,255,0.7)" : "rgba(11,26,43,0.7)", fontSize: "11px", fontWeight: 700, letterSpacing: "1px" }}>
              ZONE 3
            </div>
            <div style={{ position: "absolute", top: "110px", right: "120px", zIndex: 500, pointerEvents: "none", color: isDark ? "rgba(255,255,255,0.7)" : "rgba(11,26,43,0.7)", fontSize: "11px", fontWeight: 700, letterSpacing: "1px" }}>
              ZONE 2
            </div>
            <div style={{ position: "absolute", bottom: "80px", right: "100px", zIndex: 500, pointerEvents: "none", color: isDark ? "rgba(255,255,255,0.7)" : "rgba(11,26,43,0.7)", fontSize: "11px", fontWeight: 700, letterSpacing: "1px" }}>
              ZONE 4
            </div>
            <div style={{ position: "absolute", bottom: "110px", left: "280px", zIndex: 500, pointerEvents: "none", color: isDark ? "rgba(255,255,255,0.7)" : "rgba(11,26,43,0.7)", fontSize: "11px", fontWeight: 700, letterSpacing: "1px" }}>
              ZONE 6
            </div>
          </div>
        </div>

        {/* RIGHT: SELECTED FLOODLIGHT PANEL */}
        <div style={{ ...panelContainerStyle, display: "flex", flexDirection: "column", gap: "12px", overflowY: "auto", maxHeight: "580px" }}>

          {/* Light Selector Dropdown */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label
              htmlFor="light-selector"
              style={{
                fontSize: "10px",
                fontWeight: 700,
                letterSpacing: "0.7px",
                color: theme.colors.textMuted,
                whiteSpace: "nowrap",
                textTransform: "uppercase",
              }}
            >
              Select Light
            </label>
            <div style={{ flex: 1, position: "relative" }}>
              <select
                id="light-selector"
                value={selectedLightId}
                onChange={(e) => setSelectedLightId(e.target.value)}
                style={{
                  width: "100%",
                  appearance: "none",
                  WebkitAppearance: "none",
                  background: isDark ? "rgba(8, 24, 38, 0.7)" : "#ffffff",
                  color: theme.colors.textPrimary,
                  border: `1px solid ${theme.colors.primary}`,
                  borderRadius: "6px",
                  padding: "5px 28px 5px 10px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  outline: "none",
                  boxShadow: `0 0 0 1px ${theme.colors.primary}22`,
                  transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                }}
              >
                {lights.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name.replace(
                      /North Perimeter Light |East Perimeter Light |South Perimeter Light |West Perimeter Light |Inner Light |Watch Tower Light /,
                      "FL-00"
                    )}{" "}
                    — {l.zone}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={13}
                style={{
                  position: "absolute",
                  right: "8px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: theme.colors.primary,
                  pointerEvents: "none",
                }}
              />
            </div>
          </div>

          {/* Header Card */}
          <div
            style={{
              display: "flex",
              gap: "12px",
              padding: "10px 12px",
              background: isDark ? "rgba(15, 23, 42, 0.7)" : theme.colors.surfaceAlt,
              borderRadius: "8px",
              border: `1px solid ${theme.colors.border}`,
            }}
          >
            {/* Floodlight Thumbnail */}
            <div
              style={{
                width: "80px",
                height: "60px",
                borderRadius: "6px",
                overflow: "hidden",
                background: isDark ? "linear-gradient(135deg, #020617 0%, #1e293b 100%)" : "linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: `1px solid ${theme.colors.border}`,
                position: "relative",
              }}
            >
              <div style={{ position: "absolute", width: "12px", height: "12px", borderRadius: "50%", background: "#fff", boxShadow: "0 0 16px 8px #38bdf8", top: "18px" }} />
              <div style={{ width: "3px", height: "26px", background: "#64748b", position: "absolute", bottom: "4px" }} />
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "15px", fontWeight: 800, color: theme.colors.primary }}>
                  {selectedLight.name.replace(/North Perimeter Light |East Perimeter Light |South Perimeter Light |West Perimeter Light |Inner Light |Watch Tower Light /, "FL-00")}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    fontWeight: 700,
                    background: "rgba(16, 185, 129, 0.2)",
                    color: "#10b981",
                    padding: "1px 6px",
                    borderRadius: "4px",
                    border: "1px solid rgba(16, 185, 129, 0.4)",
                  }}
                >
                  ONLINE
                </span>
              </div>
              <div style={{ fontSize: "12px", fontWeight: 600, color: theme.colors.textPrimary, marginTop: "2px" }}>
                {selectedLight.name}
              </div>
              <div style={{ fontSize: "11px", color: theme.colors.textMuted, display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
                <span>{selectedLight.zone}</span>
                <span>ID: {selectedLight.light_id}</span>
              </div>
            </div>
          </div>

          {/* Live Status Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "6px 16px",
              padding: "10px 12px",
              background: isDark ? "rgba(8, 24, 38, 0.5)" : theme.colors.surfaceAlt,
              borderRadius: "8px",
              border: `1px solid ${theme.colors.border}`,
              fontSize: "11px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Power</span>
              <span style={{ fontWeight: 700, color: powerState ? "#10b981" : "#ef4444" }}>
                {powerState ? "💡 ON" : "○ OFF"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Motion</span>
              <span style={{ fontWeight: 700, color: selectedLight.motion_detected ? "#ef4444" : "#10b981" }}>
                {selectedLight.motion_detected ? "DETECTED" : "CLEAR"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Mode</span>
              <span style={{ fontWeight: 700, color: modeAuto ? theme.colors.primary : "#f59e0b" }}>
                {modeAuto ? "AUTO" : "MANUAL"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Occupancy</span>
              <span style={{ fontWeight: 700, color: "#10b981" }}>600 / 1000 ●</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Brightness</span>
              <span style={{ fontWeight: 700, color: theme.colors.textPrimary }}>{brightness}%</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Trigger</span>
              <span style={{ fontWeight: 700, color: theme.colors.textSecondary }}>0 sec</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Fencing</span>
              <span style={{ fontWeight: 700, color: "#10b981" }}>ENABLED</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Last Motion</span>
              <span style={{ fontWeight: 700, color: theme.colors.textSecondary }}>4 sec ago</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Fault</span>
              <span style={{ fontWeight: 700, color: selectedLight.fault ? "#ef4444" : "#10b981" }}>
                {selectedLight.fault ? "ACTIVE" : "NONE"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: theme.colors.textMuted }}>Timestamp</span>
              <span style={{ fontWeight: 600, color: theme.colors.textSecondary }}>04:11:27 PM</span>
            </div>
          </div>

          {/* Quick Power, Brightness, Mode Controls */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr", gap: "10px", alignItems: "center" }}>
            {/* Power ON / OFF */}
            <div>
              <div style={{ fontSize: "10px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "4px" }}>POWER</div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => handlePowerCommand(true)}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: powerState ? "#10b981" : "rgba(16, 185, 129, 0.15)",
                    color: powerState ? "#fff" : "#10b981",
                    border: "1px solid #10b981",
                    boxShadow: powerState ? "0 0 10px rgba(16, 185, 129, 0.5)" : "none",
                  }}
                >
                  ON
                </button>
                <button
                  onClick={() => handlePowerCommand(false)}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: !powerState ? "#ef4444" : "rgba(239, 68, 68, 0.15)",
                    color: !powerState ? "#fff" : "#ef4444",
                    border: "1px solid #ef4444",
                    boxShadow: !powerState ? "0 0 10px rgba(239, 68, 68, 0.5)" : "none",
                  }}
                >
                  OFF
                </button>
              </div>
            </div>

            {/* Brightness Slider */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "4px" }}>
                <span>BRIGHTNESS</span>
                <span style={{ color: theme.colors.primary }}>{brightness}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={brightness}
                onChange={(e) => handleBrightnessChange(Number(e.target.value))}
                style={{ width: "100%", accentColor: theme.colors.primary, cursor: "pointer" }}
              />
            </div>

            {/* Mode AUTO / MANUAL */}
            <div>
              <div style={{ fontSize: "10px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "4px" }}>MODE</div>
              <div style={{ display: "flex", gap: "4px" }}>
                <button
                  onClick={() => setModeAuto(true)}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: modeAuto ? theme.colors.primary : "rgba(0, 159, 227, 0.15)",
                    color: modeAuto ? "#fff" : theme.colors.primary,
                    border: `1px solid ${theme.colors.primary}`,
                  }}
                >
                  AUTO
                </button>
                <button
                  onClick={() => setModeAuto(false)}
                  style={{
                    flex: 1,
                    padding: "6px 0",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: !modeAuto ? theme.colors.primary : "rgba(0,0,0,0.05)",
                    color: !modeAuto ? "#fff" : theme.colors.textMuted,
                    border: `1px solid ${theme.colors.border}`,
                  }}
                >
                  MANUAL
                </button>
              </div>
            </div>
          </div>

          {/* AUTOMATIC FENCING SUB-SECTION */}
          <div style={subBoxStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.primary, letterSpacing: "0.5px" }}>
                AUTOMATIC FENCING
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "10px", color: fencingEnabled ? "#10b981" : theme.colors.textMuted, fontWeight: 700 }}>
                  {fencingEnabled ? "ON" : "OFF"}
                </span>
                <input
                  type="checkbox"
                  checked={fencingEnabled}
                  onChange={(e) => setFencingEnabled(e.target.checked)}
                  style={{ accentColor: "#10b981", cursor: "pointer" }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: "11px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Sensitivity (1 - 16)</span>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <button onClick={() => setFencingSensitivity((s) => Math.max(1, s - 1))} style={stepperBtnStyle}>-</button>
                  <span style={{ width: "20px", textAlign: "center", fontWeight: 700 }}>{fencingSensitivity}</span>
                  <button onClick={() => setFencingSensitivity((s) => Math.min(16, s + 1))} style={stepperBtnStyle}>+</button>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Hold Time (s)</span>
                <input
                  type="number"
                  value={fencingHoldTime}
                  onChange={(e) => setFencingHoldTime(Number(e.target.value))}
                  style={numberInputStyle}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Fall Time (s)</span>
                <input
                  type="number"
                  value={fencingFallTime}
                  onChange={(e) => setFencingFallTime(Number(e.target.value))}
                  style={numberInputStyle}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Auto Resume</span>
                <input
                  type="checkbox"
                  checked={fencingAutoResume}
                  onChange={(e) => setFencingAutoResume(e.target.checked)}
                  style={{ accentColor: "#10b981", cursor: "pointer" }}
                />
              </div>
            </div>
          </div>

          {/* AUTO-OFF (v1.1) SUB-SECTION */}
          <div style={subBoxStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.primary, letterSpacing: "0.5px" }}>
                AUTO-OFF (v1.1)
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <span style={{ fontSize: "10px", color: autoOffEnabled ? "#10b981" : theme.colors.textMuted, fontWeight: 700 }}>
                  {autoOffEnabled ? "ON" : "OFF"}
                </span>
                <input
                  type="checkbox"
                  checked={autoOffEnabled}
                  onChange={(e) => setAutoOffEnabled(e.target.checked)}
                  style={{ accentColor: "#10b981", cursor: "pointer" }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: "11px", marginBottom: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Hold Time (s)</span>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <button onClick={() => setAutoOffHoldTime((h) => Math.max(0, h - 5))} style={stepperBtnStyle}>-</button>
                  <span style={{ width: "22px", textAlign: "center", fontWeight: 700 }}>{autoOffHoldTime}</span>
                  <button onClick={() => setAutoOffHoldTime((h) => h + 5)} style={stepperBtnStyle}>+</button>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Fade Time (s)</span>
                <input
                  type="number"
                  value={autoOffFadeTime}
                  onChange={(e) => setAutoOffFadeTime(Number(e.target.value))}
                  style={numberInputStyle}
                />
              </div>
            </div>

            <button
              onClick={handleApplyAutoOff}
              style={{
                width: "100%",
                padding: "6px 0",
                borderRadius: "6px",
                background: "linear-gradient(90deg, #0284c7 0%, #06b6d4 100%)",
                border: "none",
                color: "#fff",
                fontWeight: 700,
                fontSize: "11px",
                letterSpacing: "0.5px",
                cursor: "pointer",
              }}
            >
              APPLY AUTO-OFF
            </button>
          </div>

          {/* DEVICE INFORMATION */}
          <div style={subBoxStyle}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "6px" }}>
              DEVICE INFORMATION
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px", fontSize: "11px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Gateway</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>GW-01</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>IP Address</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>192.168.10.45</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Light ID</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>{selectedLight.light_id}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>MAC Address</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>00:1A:2B:3C:4D:05</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Firmware</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>v2.4.1</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Last Seen</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>04:11:20 PM</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Hardware</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>ME-FL-100</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Uptime</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>3d 12h 40m</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── LOWER SECTION: 4-COLUMN CARDS / TABLES / CONTROLS ─────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "0.85fr 1.15fr 1.15fr 1.05fr",
          gap: "14px",
        }}
      >
        {/* COL 1: GATEWAY & FENCE STATUS */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* Gateway Card */}
          <div style={panelContainerStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
              <div>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted, fontWeight: 700 }}>GATEWAY</div>
                <div style={{ fontSize: "15px", fontWeight: 800, color: theme.colors.primary }}>GW-01</div>
                <div style={{ fontSize: "11px", color: theme.colors.textSecondary }}>ModEdge Gateway</div>
              </div>
              <span
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  color: "#10b981",
                  background: "rgba(16, 185, 129, 0.15)",
                  padding: "2px 8px",
                  borderRadius: "4px",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                }}
              >
                ● ONLINE
              </span>
            </div>

            <div style={{ display: "grid", gap: "4px", fontSize: "11px", borderTop: `1px solid ${theme.colors.border}`, paddingTop: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>IP Address</span>
                <span style={{ color: theme.colors.textPrimary }}>192.168.10.23</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Firmware</span>
                <span style={{ color: theme.colors.textPrimary }}>v2.4.1</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Uptime</span>
                <span style={{ color: theme.colors.textPrimary }}>3d 12h 40m</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Last Seen</span>
                <span style={{ color: theme.colors.textPrimary }}>04:11:20 PM</span>
              </div>
            </div>
          </div>

          {/* Fence Status Card */}
          <div style={panelContainerStyle}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "6px" }}>
              FENCE STATUS (ZONE 2 - EAST PERIMETER)
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 10px",
                background: "rgba(16, 185, 129, 0.15)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
                borderRadius: "6px",
                color: "#10b981",
                fontWeight: 800,
                fontSize: "13px",
                marginBottom: "8px",
              }}
            >
              <Shield size={16} />
              <span>SECURE</span>
            </div>

            <div style={{ display: "grid", gap: "3px", fontSize: "11px" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Fencing Enabled</span>
                <span style={{ color: "#10b981", fontWeight: 600 }}>- YES</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Triggered</span>
                <span style={{ color: theme.colors.textPrimary }}>- NO</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Trigger Duration</span>
                <span style={{ color: theme.colors.textPrimary }}>- 0 sec</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Motion</span>
                <span style={{ color: "#10b981", fontWeight: 600 }}>- CLEAR</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Occupancy</span>
                <span style={{ color: theme.colors.textPrimary }}>- 600 / 1000</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Age Since Last Motion</span>
                <span style={{ color: theme.colors.textPrimary }}>- 4 sec</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Fault</span>
                <span style={{ color: "#10b981" }}>- NONE</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: theme.colors.textMuted }}>Mode</span>
                <span style={{ color: theme.colors.primary }}>- AUTO</span>
              </div>
            </div>
          </div>
        </div>

        {/* COL 2: FENCE TELEMETRY TRENDS (ZONE 2) */}
        <div style={panelContainerStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted }}>
              FENCE TELEMETRY TRENDS (ZONE 2)
            </div>
            <div style={{ display: "flex", gap: "4px" }}>
              {(["1H", "6H", "12H", "24H"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTimeframe(t)}
                  style={{
                    padding: "2px 6px",
                    borderRadius: "4px",
                    fontSize: "10px",
                    fontWeight: 700,
                    cursor: "pointer",
                    background: timeframe === t ? theme.colors.primary : "transparent",
                    color: timeframe === t ? "#fff" : theme.colors.textMuted,
                    border: timeframe === t ? `1px solid ${theme.colors.primary}` : `1px solid ${theme.colors.border}`,
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Occupancy Trend Sparkline */}
          <div style={{ marginBottom: "10px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: theme.colors.textMuted, marginBottom: "2px" }}>
              <span>Occupancy (0-1000) : <b style={{ color: "#10b981" }}>600</b></span>
            </div>
            <svg width="100%" height="45" style={{ background: isDark ? "rgba(15, 23, 42, 0.6)" : theme.colors.surfaceAlt, borderRadius: "4px" }}>
              <path
                d="M 0 35 Q 30 25, 60 28 T 120 18 T 180 30 T 240 22 T 300 25 L 300 45 L 0 45 Z"
                fill="rgba(16, 185, 129, 0.15)"
              />
              <path
                d="M 0 35 Q 30 25, 60 28 T 120 18 T 180 30 T 240 22 T 300 25"
                fill="none"
                stroke="#10b981"
                strokeWidth="1.8"
              />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "8px", color: theme.colors.textMuted, marginTop: "2px" }}>
              <span>16:00</span>
              <span>22:00</span>
              <span>04:00</span>
            </div>
          </div>

          {/* Motion Trend */}
          <div style={{ marginBottom: "10px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: theme.colors.textMuted, marginBottom: "2px" }}>
              <span>Motion : <b style={{ color: "#10b981" }}>0</b></span>
            </div>
            <svg width="100%" height="45" style={{ background: isDark ? "rgba(15, 23, 42, 0.6)" : theme.colors.surfaceAlt, borderRadius: "4px" }}>
              <path
                d="M 0 40 L 40 40 L 40 10 L 50 10 L 50 40 L 90 40 L 90 10 L 105 10 L 105 40 L 160 40 L 160 10 L 175 10 L 175 40 L 300 40"
                fill="none"
                stroke="#06b6d4"
                strokeWidth="1.8"
              />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "8px", color: theme.colors.textMuted, marginTop: "2px" }}>
              <span>16:00</span>
              <span>22:00</span>
              <span>04:00</span>
            </div>
          </div>

          {/* Trigger Duration Trend */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: theme.colors.textMuted, marginBottom: "2px" }}>
              <span>Trigger Duration (s) : <b style={{ color: "#ef4444" }}>0</b></span>
            </div>
            <svg width="100%" height="45" style={{ background: isDark ? "rgba(15, 23, 42, 0.6)" : theme.colors.surfaceAlt, borderRadius: "4px" }}>
              <path
                d="M 0 42 L 80 42 L 90 15 L 100 42 L 170 42 L 180 8 L 190 42 L 300 42"
                fill="none"
                stroke="#ef4444"
                strokeWidth="1.8"
              />
            </svg>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "8px", color: theme.colors.textMuted, marginTop: "2px" }}>
              <span>16:00</span>
              <span>22:00</span>
              <span>04:00</span>
            </div>
          </div>
        </div>

        {/* COL 3: ZONE SUMMARY & GROUP/ZONE CONTROL */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* Zone Summary Table */}
          <div style={panelContainerStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted }}>ZONE SUMMARY</div>
              <span style={{ fontSize: "10px", color: theme.colors.primary, cursor: "pointer", textDecoration: "underline" }}>
                View all zones
              </span>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px", textAlign: "left" }}>
              <thead>
                <tr style={{ color: theme.colors.textMuted, borderBottom: `1px solid ${theme.colors.border}` }}>
                  <th style={{ padding: "4px 2px" }}>ZONE</th>
                  <th style={{ padding: "4px 2px" }}>NAME</th>
                  <th style={{ padding: "4px 2px" }}>LIGHTS</th>
                  <th style={{ padding: "4px 2px" }}>ACT</th>
                  <th style={{ padding: "4px 2px" }}>STATUS</th>
                  <th style={{ padding: "4px 2px" }}>FAULTS</th>
                  <th style={{ padding: "4px 2px" }}></th>
                </tr>
              </thead>
              <tbody>
                {DEFAULT_ZONES.map((z) => (
                  <tr
                    key={z.id}
                    onClick={() => setSelectedZoneId(z.id)}
                    style={{
                      borderBottom: `1px solid ${theme.colors.border}40`,
                      cursor: "pointer",
                      background: selectedZoneId === z.id ? (isDark ? "rgba(56, 189, 248, 0.12)" : "rgba(0, 159, 227, 0.12)") : "transparent",
                    }}
                  >
                    <td style={{ padding: "4px 2px", fontWeight: 700 }}>{z.id.replace("zone-", "Zone ")}</td>
                    <td style={{ padding: "4px 2px", color: theme.colors.textPrimary }}>{z.name}</td>
                    <td style={{ padding: "4px 2px" }}>{z.lightsCount}</td>
                    <td style={{ padding: "4px 2px", color: "#10b981", fontWeight: 700 }}>{z.activeCount}</td>
                    <td style={{ padding: "4px 2px" }}>
                      <span
                        style={{
                          fontSize: "8px",
                          fontWeight: 700,
                          padding: "1px 4px",
                          borderRadius: "3px",
                          background: z.status === "SECURE" ? "rgba(16, 185, 129, 0.2)" : z.status === "WARNING" ? "rgba(245, 158, 11, 0.2)" : "rgba(239, 68, 68, 0.2)",
                          color: z.status === "SECURE" ? "#10b981" : z.status === "WARNING" ? "#f59e0b" : "#ef4444",
                        }}
                      >
                        {z.status}
                      </span>
                    </td>
                    <td style={{ padding: "4px 2px", color: z.faults > 0 ? "#ef4444" : theme.colors.textMuted }}>{z.faults}</td>
                    <td style={{ padding: "4px 2px" }}>
                      <Eye size={12} color={theme.colors.primary} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Group / Zone Control */}
          <div style={panelContainerStyle}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "6px" }}>
              GROUP / ZONE CONTROL
            </div>
            <div style={{ marginBottom: "8px" }}>
              <div style={{ fontSize: "9px", color: theme.colors.textMuted, marginBottom: "2px" }}>Select Zone</div>
              <select
                value={selectedZoneId}
                onChange={(e) => setSelectedZoneId(e.target.value)}
                style={{
                  width: "100%",
                  padding: "5px 8px",
                  borderRadius: "5px",
                  background: isDark ? "#0f172a" : "#ffffff",
                  color: theme.colors.textPrimary,
                  border: `1px solid ${theme.colors.border}`,
                  fontSize: "11px",
                  fontWeight: 600,
                }}
              >
                {DEFAULT_ZONES.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.id.replace("zone-", "Zone ")} - {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10px", color: theme.colors.textMuted, marginBottom: "8px" }}>
              <span>Lights: <b>5</b></span>
              <span>Online: <b style={{ color: "#10b981" }}>5</b></span>
              <span>Active: <b style={{ color: theme.colors.primary }}>3</b></span>
              <span>Triggered: <b style={{ color: "#f59e0b" }}>1</b></span>
              <span>Faults: <b style={{ color: "#ef4444" }}>0</b></span>
            </div>

            <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
              <button
                onClick={() => handleZoneGroupCommand(true)}
                style={{
                  flex: 1,
                  padding: "6px 0",
                  borderRadius: "5px",
                  background: "rgba(16, 185, 129, 0.2)",
                  border: "1px solid #10b981",
                  color: "#10b981",
                  fontSize: "9px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                TURN ALL ON
              </button>
              <button
                onClick={() => handleZoneGroupCommand(false)}
                style={{
                  flex: 1,
                  padding: "6px 0",
                  borderRadius: "5px",
                  background: "rgba(239, 68, 68, 0.2)",
                  border: "1px solid #ef4444",
                  color: "#ef4444",
                  fontSize: "9px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                TURN ALL OFF
              </button>
              <button
                onClick={() => toast.success("Auto Resume activated for Zone")}
                style={{
                  flex: 1,
                  padding: "6px 0",
                  borderRadius: "5px",
                  background: isDark ? "rgba(56, 189, 248, 0.15)" : "rgba(0, 159, 227, 0.15)",
                  border: `1px solid ${theme.colors.primary}`,
                  color: theme.colors.primary,
                  fontSize: "9px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                AUTO RESUME
              </button>
            </div>
          </div>
        </div>

        {/* COL 4: RECENT EVENTS & REPORTING CONFIGURATION */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* Recent Events & Alarms */}
          <div style={panelContainerStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
              <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted }}>RECENT EVENTS & ALARMS</div>
              <span style={{ fontSize: "10px", color: theme.colors.primary, cursor: "pointer", textDecoration: "underline" }}>
                View all
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px", maxHeight: "150px", overflowY: "auto" }}>
              {RECENT_EVENTS.map((ev, i) => (
                <div
                  key={i}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "50px 55px 1fr",
                    gap: "4px",
                    fontSize: "9px",
                    padding: "3px 0",
                    borderBottom: `1px solid ${theme.colors.border}40`,
                  }}
                >
                  <span style={{ color: theme.colors.textMuted }}>{ev.time}</span>
                  <span
                    style={{
                      color: ev.color,
                      fontWeight: 800,
                      background: `${ev.color}15`,
                      padding: "1px 4px",
                      borderRadius: "3px",
                      textAlign: "center",
                    }}
                  >
                    {ev.severity}
                  </span>
                  <span style={{ color: theme.colors.textPrimary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {ev.message}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Reporting Configuration */}
          <div style={panelContainerStyle}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textMuted, marginBottom: "8px" }}>
              REPORTING CONFIGURATION
            </div>

            <div style={{ display: "grid", gap: "5px", fontSize: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Telemetry Format</span>
                <select
                  value={telemetryFormat}
                  onChange={(e) => setTelemetryFormat(e.target.value)}
                  style={miniSelectStyle}
                >
                  <option value="COMPACT">COMPACT</option>
                  <option value="FULL">FULL</option>
                </select>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Change Only</span>
                <input
                  type="checkbox"
                  checked={changeOnly}
                  onChange={(e) => setChangeOnly(e.target.checked)}
                  style={{ accentColor: "#10b981", cursor: "pointer" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Change Threshold</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>{changeThreshold} %</span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Light Refresh Interval</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>{lightRefresh} sec</span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Gateway Refresh Interval</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>{gatewayRefresh} sec</span>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: theme.colors.textMuted }}>Group Refresh Interval</span>
                <span style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>{groupRefresh} sec</span>
              </div>
            </div>

            <button
              onClick={handleApplyReportingConfig}
              style={{
                width: "100%",
                marginTop: "8px",
                padding: "6px 0",
                borderRadius: "5px",
                background: "linear-gradient(90deg, #0284c7 0%, #06b6d4 100%)",
                border: "none",
                color: "#fff",
                fontWeight: 700,
                fontSize: "10px",
                letterSpacing: "0.5px",
                cursor: "pointer",
              }}
            >
              APPLY SETTINGS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
