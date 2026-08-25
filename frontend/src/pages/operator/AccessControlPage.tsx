import React, { useEffect, useState, useMemo } from "react";
import {
  DoorOpen,
  DoorClosed,
  Shield,
  AlertTriangle,
  UserCheck,
  UserX,
  Wifi,
  Settings,
  ChevronDown,
  Layers,
  Eye,
  Lock,
  Unlock,
  KeyRound,
  Fingerprint,
  Camera,
  ScanFace,
  MapPin,
  Zap,
  Search,
  Download,
  RefreshCw,
  Building2,
  ChevronRight,
  Map as MapIcon,
} from "lucide-react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import toast from "react-hot-toast";

import { useTheme } from "../../context/ThemeContext";
import { useNavigate } from "react-router-dom";

// ── Leaflet Custom Marker Icons ───────────────────────────────────────────────

function createBuildingMarkerIcon(name: string, status: "SECURE" | "WARNING" | "ALARM", isSelected: boolean) {
  const color = status === "ALARM" ? "#ef4444" : status === "WARNING" ? "#f59e0b" : "#10b981";
  const borderCol = isSelected ? "#06b6d4" : color;
  const shadowGlow = isSelected ? "0 0 16px rgba(6,182,212,0.8)" : `0 0 10px ${color}66`;

  return L.divIcon({
    className: "custom-building-marker",
    html: `
      <div style="
        position: relative;
        background: rgba(15, 23, 42, 0.92);
        border: 2px solid ${borderCol};
        border-radius: 8px;
        padding: 5px 9px;
        color: #fff;
        font-family: 'Inter', sans-serif;
        font-size: 10px;
        font-weight: 700;
        box-shadow: ${shadowGlow};
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
        transform: translate(-50%, -100%);
        cursor: pointer;
        transition: all 0.2s ease;
      ">
        <span style="
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: ${color};
          display: inline-block;
          box-shadow: 0 0 6px ${color};
        "></span>
        <span>${name}</span>
      </div>
    `,
    iconSize: [120, 36],
    iconAnchor: [60, 36],
  });
}

// ── Types ─────────────────────────────────────────────────────────────────────

type DoorStatus = "LOCKED" | "UNLOCKED" | "OPEN" | "ALARM" | "OFFLINE";
type AccessResult = "GRANTED" | "DENIED" | "FORCED" | "TAILGATE";

interface ZoneDetail {
  id: string;
  name: string;
  doorsCount: number;
  status: "SECURE" | "WARNING" | "ALARM";
  color: string;
}

interface BuildingFloor {
  id: string;
  label: string;
  doors: string[]; // door IDs on this floor
}

interface GISBuilding {
  id: string;
  name: string;
  code: string;
  lat: number;
  lng: number;
  status: "SECURE" | "WARNING" | "ALARM";
  floors: BuildingFloor[];
}

interface AccessDoor {
  id: string;
  name: string;
  zone: string;
  zoneId: string;
  buildingId: string;
  status: DoorStatus;
  lastAccess: string;
  lastUser: string;
  authMethod: "CARD" | "FACE" | "PIN" | "BIOMETRIC" | "REMOTE";
  online: boolean;
  batteryPct: number;
  doorSensor: "OPEN" | "CLOSED";
  lockState: "LOCKED" | "UNLOCKED";
  tamper: boolean;
  camera: boolean;
  ipAddress?: string;
  firmware?: string;
  hardwareId?: string;
  autoLockSec: number;
  holdOpenSec: number;
  accessLevel: 1 | 2 | 3;
}

interface AccessEvent {
  id: string;
  time: string;
  result: AccessResult;
  door: string;
  zone: string;
  user: string;
  userId: string;
  method: "CARD" | "FACE" | "PIN" | "BIOMETRIC" | "REMOTE";
}

// ── Sample Data ───────────────────────────────────────────────────────────────

const DEFAULT_ZONES: ZoneDetail[] = [
  { id: "z-1", name: "Main Entrance",   doorsCount: 3, status: "SECURE",  color: "#10b981" },
  { id: "z-2", name: "Server Room",     doorsCount: 2, status: "WARNING", color: "#f59e0b" },
  { id: "z-3", name: "Operations Wing", doorsCount: 4, status: "SECURE",  color: "#10b981" },
  { id: "z-4", name: "Perimeter Gates", doorsCount: 3, status: "ALARM",   color: "#ef4444" },
  { id: "z-5", name: "Storage Area",    doorsCount: 2, status: "SECURE",  color: "#10b981" },
  { id: "z-6", name: "Control Room",    doorsCount: 1, status: "SECURE",  color: "#10b981" },
];

// GIS Buildings at specific Lat/Lng Coordinates
const GIS_BUILDINGS: GISBuilding[] = [
  {
    id: "bld-A",
    name: "Block A – Main HQ",
    code: "BLD-01",
    lat: 29.9032,
    lng: 73.8784,
    status: "SECURE",
    floors: [
      { id: "bld-A-gf", label: "Ground Floor", doors: ["ac-001", "ac-002", "ac-003"] },
      { id: "bld-A-1f", label: "First Floor",  doors: ["ac-006"] },
    ],
  },
  {
    id: "bld-B",
    name: "Block B – Operations",
    code: "BLD-02",
    lat: 29.9150,
    lng: 73.9102,
    status: "SECURE",
    floors: [
      { id: "bld-B-gf", label: "Ground Floor", doors: ["ac-007"] },
      { id: "bld-B-1f", label: "First Floor",  doors: [] },
    ],
  },
  {
    id: "bld-C",
    name: "Block C – Server & Control",
    code: "BLD-03",
    lat: 29.8705,
    lng: 73.8401,
    status: "WARNING",
    floors: [
      { id: "bld-C-gf", label: "Ground Floor", doors: ["ac-004", "ac-005"] },
      { id: "bld-C-1f", label: "First Floor",  doors: ["ac-011"] },
    ],
  },
  {
    id: "bld-D",
    name: "Block D – Perimeter Post",
    code: "BLD-04",
    lat: 29.8502,
    lng: 73.9504,
    status: "ALARM",
    floors: [
      { id: "bld-D-gf", label: "Ground Floor", doors: ["ac-008", "ac-009"] },
      { id: "bld-D-1f", label: "Storage Deck", doors: ["ac-010"] },
    ],
  },
];

// Floor plan door dot relative positions (%) inside floor plan preview canvas
const FLOOR_DOOR_POSITIONS: Record<string, { x: number; y: number }> = {
  "ac-001": { x: 20, y: 70 },
  "ac-002": { x: 50, y: 72 },
  "ac-003": { x: 80, y: 68 },
  "ac-004": { x: 30, y: 65 },
  "ac-005": { x: 68, y: 65 },
  "ac-006": { x: 40, y: 50 },
  "ac-007": { x: 55, y: 55 },
  "ac-008": { x: 28, y: 70 },
  "ac-009": { x: 68, y: 70 },
  "ac-010": { x: 50, y: 68 },
  "ac-011": { x: 50, y: 55 },
};

const SAMPLE_DOORS: AccessDoor[] = [
  { id: "ac-001", name: "Main Gate A",       buildingId: "bld-A", zone: "Zone 1 – Main Entrance",   zoneId: "z-1", status: "LOCKED",   lastAccess: "15:04:21", lastUser: "Rahul Sharma", authMethod: "FACE",      online: true,  batteryPct: 98, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: true,  ipAddress: "192.168.1.10", firmware: "v3.1.2", hardwareId: "ACS-DR-100", autoLockSec: 5,  holdOpenSec: 10, accessLevel: 1 },
  { id: "ac-002", name: "Main Gate B",       buildingId: "bld-A", zone: "Zone 1 – Main Entrance",   zoneId: "z-1", status: "UNLOCKED", lastAccess: "15:01:08", lastUser: "Priya Verma",  authMethod: "CARD",      online: true,  batteryPct: 85, doorSensor: "CLOSED", lockState: "UNLOCKED", tamper: false, camera: true,  ipAddress: "192.168.1.11", firmware: "v3.1.2", hardwareId: "ACS-DR-101", autoLockSec: 5,  holdOpenSec: 10, accessLevel: 1 },
  { id: "ac-003", name: "Reception Door",    buildingId: "bld-A", zone: "Zone 1 – Main Entrance",   zoneId: "z-1", status: "OPEN",     lastAccess: "14:58:44", lastUser: "Amit Kumar",   authMethod: "BIOMETRIC", online: true,  batteryPct: 72, doorSensor: "OPEN",   lockState: "UNLOCKED", tamper: false, camera: false, ipAddress: "192.168.1.12", firmware: "v3.0.8", hardwareId: "ACS-DR-102", autoLockSec: 3,  holdOpenSec: 8,  accessLevel: 1 },
  { id: "ac-004", name: "Server Room Entry", buildingId: "bld-C", zone: "Zone 2 – Server Room",     zoneId: "z-2", status: "ALARM",    lastAccess: "14:55:33", lastUser: "UNKNOWN",      authMethod: "PIN",       online: true,  batteryPct: 61, doorSensor: "OPEN",   lockState: "UNLOCKED", tamper: true,  camera: true,  ipAddress: "192.168.1.20", firmware: "v3.1.2", hardwareId: "ACS-DR-200", autoLockSec: 3,  holdOpenSec: 5,  accessLevel: 3 },
  { id: "ac-005", name: "Server Room Exit",  buildingId: "bld-C", zone: "Zone 2 – Server Room",     zoneId: "z-2", status: "LOCKED",   lastAccess: "13:22:11", lastUser: "Neha Singh",   authMethod: "CARD",      online: false, batteryPct: 12, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: false, ipAddress: "192.168.1.21", firmware: "v2.9.5", hardwareId: "ACS-DR-201", autoLockSec: 5,  holdOpenSec: 8,  accessLevel: 3 },
  { id: "ac-006", name: "Ops Wing North",    buildingId: "bld-A", zone: "Zone 3 – Operations Wing", zoneId: "z-3", status: "LOCKED",   lastAccess: "15:03:54", lastUser: "Vikram Patel", authMethod: "FACE",      online: true,  batteryPct: 90, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: true,  ipAddress: "192.168.1.30", firmware: "v3.1.2", hardwareId: "ACS-DR-300", autoLockSec: 5,  holdOpenSec: 10, accessLevel: 2 },
  { id: "ac-007", name: "Ops Wing South",    buildingId: "bld-B", zone: "Zone 3 – Operations Wing", zoneId: "z-3", status: "LOCKED",   lastAccess: "14:48:19", lastUser: "Rahul Sharma", authMethod: "CARD",      online: true,  batteryPct: 78, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: false, ipAddress: "192.168.1.31", firmware: "v3.1.2", hardwareId: "ACS-DR-301", autoLockSec: 5,  holdOpenSec: 10, accessLevel: 2 },
  { id: "ac-008", name: "Perimeter Gate 1",  buildingId: "bld-D", zone: "Zone 4 – Perimeter Gates", zoneId: "z-4", status: "OFFLINE",  lastAccess: "12:33:07", lastUser: "—",            authMethod: "CARD",      online: false, batteryPct: 0,  doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: false, autoLockSec: 5,  holdOpenSec: 15, accessLevel: 1 },
  { id: "ac-009", name: "Perimeter Gate 2",  buildingId: "bld-D", zone: "Zone 4 – Perimeter Gates", zoneId: "z-4", status: "LOCKED",   lastAccess: "14:10:05", lastUser: "Guard Post 2", authMethod: "REMOTE",    online: true,  batteryPct: 44, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: true,  ipAddress: "192.168.1.40", firmware: "v3.0.8", hardwareId: "ACS-DR-400", autoLockSec: 10, holdOpenSec: 20, accessLevel: 1 },
  { id: "ac-010", name: "Storage Entry",     buildingId: "bld-D", zone: "Zone 5 – Storage Area",    zoneId: "z-5", status: "LOCKED",   lastAccess: "11:55:22", lastUser: "Amit Kumar",   authMethod: "PIN",       online: true,  batteryPct: 55, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: false, ipAddress: "192.168.1.50", firmware: "v3.1.0", hardwareId: "ACS-DR-500", autoLockSec: 5,  holdOpenSec: 10, accessLevel: 2 },
  { id: "ac-011", name: "Control Room Door", buildingId: "bld-C", zone: "Zone 6 – Control Room",    zoneId: "z-6", status: "LOCKED",   lastAccess: "15:02:10", lastUser: "Priya Verma",  authMethod: "BIOMETRIC", online: true,  batteryPct: 99, doorSensor: "CLOSED", lockState: "LOCKED",   tamper: false, camera: true,  ipAddress: "192.168.1.60", firmware: "v3.1.2", hardwareId: "ACS-DR-600", autoLockSec: 3,  holdOpenSec: 5,  accessLevel: 3 },
];

const RECENT_ACCESS_EVENTS: AccessEvent[] = [
  { id: "ev-001", time: "15:04:21", result: "GRANTED",  door: "Main Gate A",       zone: "Main Entrance",   user: "Rahul Sharma", userId: "EMP001", method: "FACE" },
  { id: "ev-002", time: "15:03:54", result: "DENIED",   door: "Server Room Entry", zone: "Server Room",     user: "Unknown",      userId: "—",      method: "PIN" },
  { id: "ev-003", time: "15:02:10", result: "GRANTED",  door: "Control Room Door", zone: "Control Room",    user: "Priya Verma",  userId: "EMP002", method: "BIOMETRIC" },
  { id: "ev-004", time: "15:01:08", result: "GRANTED",  door: "Main Gate B",       zone: "Main Entrance",   user: "Priya Verma",  userId: "EMP002", method: "CARD" },
  { id: "ev-005", time: "14:58:44", result: "FORCED",   door: "Server Room Entry", zone: "Server Room",     user: "—",            userId: "—",      method: "PIN" },
  { id: "ev-006", time: "14:55:33", result: "TAILGATE", door: "Main Gate A",       zone: "Main Entrance",   user: "—",            userId: "—",      method: "FACE" },
  { id: "ev-007", time: "14:48:19", result: "GRANTED",  door: "Ops Wing South",    zone: "Operations Wing", user: "Rahul Sharma", userId: "EMP001", method: "CARD" },
  { id: "ev-008", time: "14:10:05", result: "GRANTED",  door: "Perimeter Gate 2",  zone: "Perimeter Gates", user: "Guard Post 2",  userId: "GRD-02", method: "REMOTE" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function getDoorStatusColor(status: DoorStatus): string {
  switch (status) {
    case "LOCKED":   return "#10b981";
    case "UNLOCKED": return "#3b82f6";
    case "OPEN":     return "#f59e0b";
    case "ALARM":    return "#ef4444";
    case "OFFLINE":  return "#64748b";
  }
}

function getResultColor(result: AccessResult): string {
  switch (result) {
    case "GRANTED":  return "#10b981";
    case "DENIED":   return "#ef4444";
    case "FORCED":   return "#ef4444";
    case "TAILGATE": return "#f59e0b";
  }
}

function MethodIcon({ method }: { method: string }) {
  const size = 11;
  switch (method) {
    case "FACE":      return <ScanFace size={size} />;
    case "CARD":      return <KeyRound size={size} />;
    case "BIOMETRIC": return <Fingerprint size={size} />;
    case "PIN":       return <Settings size={size} />;
    case "REMOTE":    return <Wifi size={size} />;
    default:          return <KeyRound size={size} />;
  }
}

// Recenter Map Helper
function MapFlyTo({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, zoom, { duration: 1.2 });
  }, [center, zoom, map]);
  return null;
}

// ── GIS Leaflet Map Component ─────────────────────────────────────────────────

interface GISMapProps {
  buildings: GISBuilding[];
  doors: AccessDoor[];
  selectedBuildingId: string | null;
  selectedFloorId: string | null;
  selectedDoorId: string;
  isDark: boolean;
  theme: any;
  onSelectBuilding: (id: string) => void;
  onSelectFloor: (id: string) => void;
  onSelectDoor: (id: string) => void;
}

function GISMap({
  buildings, doors, selectedBuildingId, selectedFloorId,
  selectedDoorId, isDark, theme,
  onSelectBuilding, onSelectFloor, onSelectDoor,
}: GISMapProps) {
  const selectedBuilding = buildings.find((b) => b.id === selectedBuildingId);
  const selectedFloor = selectedBuilding?.floors.find((f) => f.id === selectedFloorId);

  const border = theme.colors.border;
  const tileUrl = "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedBuilding) return [selectedBuilding.lat, selectedBuilding.lng];
    return [29.885, 73.895]; // Default center over all buildings
  }, [selectedBuilding]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", height: "100%" }}>

      {/* Map Header & Navigation Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 700, letterSpacing: "0.5px", color: theme.colors.primary }}>
          <MapIcon size={14} />
          GEOGRAPHIC ACCESS CONTROL MAP
          {selectedBuilding && (
            <>
              <ChevronRight size={11} style={{ color: theme.colors.textMuted }} />
              <span style={{ color: theme.colors.textPrimary }}>{selectedBuilding.name}</span>
            </>
          )}
        </div>

        {selectedBuildingId && (
          <button
            onClick={() => { onSelectBuilding(""); onSelectFloor(""); }}
            style={{ background: "transparent", border: `1px solid ${border}`, borderRadius: "5px", padding: "3px 9px", fontSize: "10px", fontWeight: 700, color: theme.colors.primary, cursor: "pointer", display: "flex", alignItems: "center", gap: "4px" }}
          >
            ← View All Buildings
          </button>
        )}
      </div>

      {/* Main Map Container / Indoor View Container */}
      <div style={{ flex: 1, position: "relative", borderRadius: "8px", overflow: "hidden", border: `1px solid ${border}`, minHeight: "320px" }}>

        {/* ── LEAFLET MAP VIEW ── */}
        <MapContainer
          center={mapCenter}
          zoom={12}
          scrollWheelZoom={true}
          style={{ width: "100%", height: "100%", zIndex: 1 }}
        >
          <TileLayer
            attribution='&copy; <a href="https://carto.com/">CARTO</a>'
            url={tileUrl}
          />
          <MapFlyTo center={mapCenter} zoom={selectedBuilding ? 15 : 12} />

          {/* Building Markers */}
          {buildings.map((b) => {
            const bDoors = doors.filter((d) => d.buildingId === b.id);
            const isSel = b.id === selectedBuildingId;
            const hasAlarm = bDoors.some((d) => d.status === "ALARM" || d.tamper);
            const hasWarning = !hasAlarm && bDoors.some((d) => d.status === "UNLOCKED" || d.status === "OPEN");
            const bStatus = hasAlarm ? "ALARM" : hasWarning ? "WARNING" : "SECURE";

            return (
              <Marker
                key={b.id}
                position={[b.lat, b.lng]}
                icon={createBuildingMarkerIcon(b.name, bStatus, isSel)}
                eventHandlers={{
                  click: () => {
                    onSelectBuilding(b.id);
                    if (b.floors.length > 0) onSelectFloor(b.floors[0].id);
                  },
                }}
              >
                <Popup>
                  <div style={{ fontFamily: "Inter, sans-serif", fontSize: "11px" }}>
                    <div style={{ fontWeight: 800, color: "#0284c7", marginBottom: "3px" }}>{b.name}</div>
                    <div style={{ color: "#64748b", marginBottom: "6px" }}>Code: {b.code} · {b.floors.length} Floors</div>
                    <button
                      onClick={() => {
                        onSelectBuilding(b.id);
                        if (b.floors.length > 0) onSelectFloor(b.floors[0].id);
                      }}
                      style={{ background: "#06b6d4", color: "#fff", border: "none", borderRadius: "4px", padding: "4px 8px", fontSize: "10px", fontWeight: 700, cursor: "pointer", width: "100%" }}
                    >
                      View Floor Plan & Devices
                    </button>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* ── OVERLAY PANEL FOR BUILDING & FLOOR ACCESS CONTROL ── */}
        {selectedBuilding && (
          <div
            style={{
              position: "absolute",
              top: "12px",
              right: "12px",
              zIndex: 1000,
              width: "280px",
              background: isDark ? "rgba(15,23,42,0.95)" : "rgba(255,255,255,0.95)",
              backdropFilter: "blur(8px)",
              borderRadius: "8px",
              border: `1px solid ${border}`,
              padding: "12px",
              boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            {/* Building Info Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: "12px", fontWeight: 800, color: theme.colors.primary }}>{selectedBuilding.name}</div>
                <div style={{ fontSize: "9px", color: theme.colors.textMuted }}>Lat: {selectedBuilding.lat} · Lng: {selectedBuilding.lng}</div>
              </div>
              <span style={{ fontSize: "9px", fontWeight: 700, padding: "2px 6px", borderRadius: "4px", background: "rgba(16,185,129,0.15)", color: "#10b981", border: "1px solid rgba(16,185,129,0.3)" }}>
                {selectedBuilding.floors.length} FLOORS
              </span>
            </div>

            {/* Floor Selection Dropdown */}
            <div>
              <label style={{ fontSize: "9px", fontWeight: 700, letterSpacing: "0.6px", color: theme.colors.textMuted, textTransform: "uppercase", display: "block", marginBottom: "4px" }}>
                Select Floor Map
              </label>
              <div style={{ position: "relative" }}>
                <select
                  value={selectedFloorId || ""}
                  onChange={(e) => onSelectFloor(e.target.value)}
                  style={{
                    width: "100%",
                    appearance: "none",
                    background: isDark ? "#081626" : "#f8fafc",
                    color: theme.colors.textPrimary,
                    border: `1px solid ${theme.colors.primary}`,
                    borderRadius: "6px",
                    padding: "6px 26px 6px 10px",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                    outline: "none",
                  }}
                >
                  {selectedBuilding.floors.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} ({f.doors.length} Access Devices)
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", color: theme.colors.primary, pointerEvents: "none" }} />
              </div>
            </div>

            {/* Indoor Floor Map Canvas with Access Control Devices */}
            {selectedFloor && (
              <div style={{ borderRadius: "6px", overflow: "hidden", border: `1px solid ${border}`, background: isDark ? "#070e17" : "#f1f5f9", padding: "8px" }}>
                <div style={{ fontSize: "10px", fontWeight: 700, color: theme.colors.textSecondary, marginBottom: "6px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>FLOOR PLAN: {selectedFloor.label.toUpperCase()}</span>
                  <span style={{ fontSize: "9px", color: theme.colors.primary }}>{selectedFloor.doors.length} Devices</span>
                </div>

                {/* SVG Indoor Layout */}
                <div style={{ position: "relative", width: "100%", height: "140px", borderRadius: "4px", background: isDark ? "rgba(8,24,38,0.8)" : "#fff", border: `1px stroke ${border}` }}>
                  <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%" }}>
                    <rect x="4" y="4" width="92" height="92" fill="none" stroke={isDark ? "#334155" : "#cbd5e1"} strokeWidth="1" />
                    <line x1="50" y1="4" x2="50" y2="96" stroke={isDark ? "#334155" : "#cbd5e1"} strokeWidth="0.8" strokeDasharray="2,2" />
                    <line x1="4" y1="50" x2="96" y2="50" stroke={isDark ? "#334155" : "#cbd5e1"} strokeWidth="0.8" strokeDasharray="2,2" />
                    <text x="25" y="28" textAnchor="middle" fontSize="3.5" fill={isDark ? "#64748b" : "#94a3b8"}>SECURE AREA A</text>
                    <text x="75" y="28" textAnchor="middle" fontSize="3.5" fill={isDark ? "#64748b" : "#94a3b8"}>SERVER ROOM</text>
                    <text x="50" y="78" textAnchor="middle" fontSize="3.5" fill={isDark ? "#64748b" : "#94a3b8"}>CORRIDOR / EXIT</text>
                  </svg>

                  {/* Floor Door Pins */}
                  {selectedFloor.doors.map((doorId) => {
                    const door = doors.find((d) => d.id === doorId);
                    if (!door) return null;
                    const pos = FLOOR_DOOR_POSITIONS[doorId] || { x: 50, y: 50 };
                    const sc = getDoorStatusColor(door.status);
                    const isSelected = doorId === selectedDoorId;

                    return (
                      <div
                        key={doorId}
                        onClick={() => onSelectDoor(doorId)}
                        title={`${door.name} (${door.status})`}
                        style={{
                          position: "absolute",
                          left: `${pos.x}%`,
                          top: `${pos.y}%`,
                          transform: "translate(-50%, -50%)",
                          cursor: "pointer",
                          zIndex: 10,
                        }}
                      >
                        <div
                          style={{
                            width: isSelected ? "18px" : "14px",
                            height: isSelected ? "18px" : "14px",
                            borderRadius: "50%",
                            background: sc,
                            border: `2px solid ${isSelected ? "#06b6d4" : "#fff"}`,
                            boxShadow: isSelected ? "0 0 10px #06b6d4" : `0 0 6px ${sc}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "8px",
                            color: "#fff",
                            fontWeight: 700,
                            transition: "all 0.2s ease",
                          }}
                        >
                          {door.lockState === "LOCKED" ? "🔒" : "🔓"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page Component ───────────────────────────────────────────────────────

export default function AccessControlPage() {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";
  const navigate = useNavigate();

  const [doors, setDoors]                     = useState<AccessDoor[]>(SAMPLE_DOORS);
  const [selectedDoorId, setSelectedDoorId]   = useState<string>("ac-004");
  const [selectedZoneId, setSelectedZoneId]   = useState<string>("z-2");
  const [isMqttConnected]                     = useState<boolean>(true);
  const [searchQuery, setSearchQuery]         = useState<string>("");
  const [filterStatus, setFilterStatus]       = useState<string>("ALL");
  const [commandPending, setCommandPending]   = useState<boolean>(false);
  const [holdOpenTime, setHoldOpenTime]       = useState<number>(10);

  // GIS Map state
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>("bld-A");
  const [selectedFloorId, setSelectedFloorId]       = useState<string | null>("bld-A-gf");

  const selectedDoor = useMemo(() => doors.find((d) => d.id === selectedDoorId) || doors[0], [doors, selectedDoorId]);

  useEffect(() => {
    if (selectedDoor) setHoldOpenTime(selectedDoor.holdOpenSec);
  }, [selectedDoor]);

  // KPIs
  const totalDoors         = doors.length;
  const onlineDoors        = doors.filter((d) => d.online).length;
  const lockedDoors        = doors.filter((d) => d.lockState === "LOCKED" && d.online).length;
  const alarmDoors         = doors.filter((d) => d.status === "ALARM" || d.tamper).length;
  const accessGrantedToday = 248;
  const accessDeniedToday  = 12;

  const filteredDoors = useMemo(() =>
    doors.filter((d) => {
      const q = searchQuery.toLowerCase();
      const matchSearch = d.name.toLowerCase().includes(q) || d.zone.toLowerCase().includes(q);
      const matchFilter = filterStatus === "ALL" || d.status === filterStatus;
      return matchSearch && matchFilter;
    }),
    [doors, searchQuery, filterStatus]
  );

  // ── Command handlers ──────────────────────────────────────────────────────

  const handleLockCommand = async (lock: boolean) => {
    if (commandPending || !selectedDoor?.online) return;
    setCommandPending(true);
    setDoors((prev) => prev.map((d) =>
      d.id === selectedDoor.id ? { ...d, lockState: lock ? "LOCKED" : "UNLOCKED", status: lock ? "LOCKED" : "UNLOCKED" } : d
    ));
    await new Promise((r) => setTimeout(r, 400));
    toast.success(`${selectedDoor.name} ${lock ? "LOCKED" : "UNLOCKED"}`);
    setCommandPending(false);
  };

  const handleGrantAccess = async () => {
    if (commandPending || !selectedDoor?.online) return;
    setCommandPending(true);
    setDoors((prev) => prev.map((d) =>
      d.id === selectedDoor.id
        ? { ...d, lockState: "UNLOCKED", status: "OPEN", lastAccess: new Date().toLocaleTimeString(), lastUser: "Operator" }
        : d
    ));
    await new Promise((r) => setTimeout(r, 400));
    toast.success(`Temporary access granted — ${selectedDoor.name}`);
    setTimeout(() => {
      setDoors((prev) => prev.map((d) =>
        d.id === selectedDoor.id ? { ...d, lockState: "LOCKED", status: "LOCKED" } : d
      ));
    }, holdOpenTime * 1000);
    setCommandPending(false);
  };

  const handleZoneLock = (zoneId: string, lock: boolean) => {
    setDoors((prev) => prev.map((d) =>
      d.zoneId === zoneId ? { ...d, lockState: lock ? "LOCKED" : "UNLOCKED", status: lock ? "LOCKED" : "UNLOCKED" } : d
    ));
    const zone = DEFAULT_ZONES.find((z) => z.id === zoneId);
    toast.success(`"${zone?.name}" — ALL DOORS ${lock ? "LOCKED" : "UNLOCKED"}`);
  };

  const handleSelectBuilding = (id: string) => {
    setSelectedBuildingId(id || null);
    setSelectedFloorId(null);
  };

  const handleSelectFloor = (id: string) => {
    setSelectedFloorId(id || null);
  };

  const handleMapDoorSelect = (doorId: string) => {
    setSelectedDoorId(doorId);
    const d = doors.find((item) => item.id === doorId);
    toast.success(`Selected Door: ${d?.name || doorId}`);
  };

  // ── Styles ────────────────────────────────────────────────────────────────

  const kpiCardStyle: React.CSSProperties = {
    background: isDark ? "rgba(15,23,42,0.75)" : theme.colors.surface,
    borderRadius: "8px",
    padding: "12px 14px",
    border: `1px solid ${theme.colors.border}`,
    boxShadow: isDark ? "0 4px 12px rgba(0,0,0,0.25)" : "0 2px 8px rgba(0,0,0,0.05)",
    transition: "all 0.25s ease",
  };

  const kpiLabelStyle: React.CSSProperties = {
    fontSize: "10px", fontWeight: 700, letterSpacing: "0.8px",
    color: theme.colors.textMuted, marginBottom: "2px", textTransform: "uppercase" as const,
  };

  const kpiValueStyle: React.CSSProperties = {
    fontSize: "22px", fontWeight: 800, color: theme.colors.textPrimary, lineHeight: 1.2,
  };

  const kpiSubStyle: React.CSSProperties = {
    fontSize: "10px", color: theme.colors.textMuted, marginTop: "2px",
  };

  const kpiIconBoxStyle: React.CSSProperties = {
    width: "36px", height: "36px", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center",
  };

  const panelContainerStyle: React.CSSProperties = {
    background: isDark ? "rgba(15,23,42,0.75)" : theme.colors.surface,
    borderRadius: "8px", padding: "12px",
    border: `1px solid ${theme.colors.border}`,
    boxShadow: isDark ? "0 4px 14px rgba(0,0,0,0.25)" : "0 2px 8px rgba(0,0,0,0.06)",
    display: "flex", flexDirection: "column" as const, transition: "all 0.25s ease",
  };

  const subBoxStyle: React.CSSProperties = {
    background: isDark ? "rgba(8,24,38,0.5)" : theme.colors.surfaceAlt,
    borderRadius: "6px", padding: "8px 10px",
    border: `1px solid ${theme.colors.border}`, transition: "all 0.25s ease",
  };

  const panelHeaderStyle: React.CSSProperties = {
    fontSize: "11px", fontWeight: 700, letterSpacing: "0.5px",
    color: theme.colors.primary, display: "flex", alignItems: "center", gap: "6px",
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        display: "flex", flexDirection: "column", gap: "14px",
        minHeight: "100%", padding: "16px 20px",
        background: isDark ? "linear-gradient(180deg, #070e17 0%, #081626 100%)" : theme.colors.background,
        color: theme.colors.textPrimary,
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
        transition: "all 0.25s ease",
        boxSizing: "border-box",
      }}
    >
      {/* ── TOP BAR ────────────────────────────────────────────────────────── */}
      <div
        style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: "10px",
          paddingBottom: "8px", borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "15px", fontWeight: 700, letterSpacing: "1px", color: theme.colors.primary, textTransform: "uppercase" }}>
          <Shield size={18} />
          ACCESS CONTROL MANAGEMENT
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: isMqttConnected ? "#10b981" : "#ef4444", fontWeight: 600 }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: isMqttConnected ? "#10b981" : "#ef4444", boxShadow: isMqttConnected ? "0 0 8px #10b981" : "none", display: "inline-block" }} />
            {isMqttConnected ? "● Live • ACS Connected" : "○ Disconnected"}
          </div>
          <button
            onClick={() => toast.success("Access Control data refreshed")}
            style={{ background: "transparent", border: `1px solid ${theme.colors.border}`, borderRadius: "6px", padding: "5px 10px", color: theme.colors.textSecondary, cursor: "pointer", display: "flex", alignItems: "center", gap: "5px", fontSize: "11px", fontWeight: 600 }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {/* ── KPI CARDS ──────────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: "12px" }}>
        {/* Total Doors */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>TOTAL DOORS</div>
              <div style={kpiValueStyle}>{totalDoors}</div>
              <div style={kpiSubStyle}>All Endpoints</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: isDark ? "rgba(56,189,248,0.12)" : "rgba(0,159,227,0.12)", color: theme.colors.primary }}>
              <DoorClosed size={20} />
            </div>
          </div>
        </div>

        {/* Online */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>ONLINE</div>
              <div style={{ ...kpiValueStyle, color: "#10b981" }}>{onlineDoors}</div>
              <div style={{ ...kpiSubStyle, color: "#10b981" }}>{((onlineDoors / totalDoors) * 100).toFixed(0)}% Active</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(16,185,129,0.15)", color: "#10b981", boxShadow: "0 0 10px rgba(16,185,129,0.3)" }}>
              <Wifi size={20} />
            </div>
          </div>
        </div>

        {/* Secured */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>SECURED</div>
              <div style={{ ...kpiValueStyle, color: theme.colors.primary }}>{lockedDoors}</div>
              <div style={kpiSubStyle}>Doors Locked</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(6,182,212,0.15)", color: "#06b6d4" }}>
              <Lock size={20} />
            </div>
          </div>
        </div>

        {/* Active Alarms */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>ACTIVE ALARMS</div>
              <div style={{ ...kpiValueStyle, color: "#ef4444" }}>{alarmDoors}</div>
              <div onClick={() => navigate("/operator/alerts")} style={{ ...kpiSubStyle, color: "#ef4444", textDecoration: "underline", cursor: "pointer" }}>View all</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(239,68,68,0.15)", color: "#ef4444", boxShadow: "0 0 10px rgba(239,68,68,0.3)" }}>
              <AlertTriangle size={20} />
            </div>
          </div>
        </div>

        {/* Granted Today */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>GRANTED TODAY</div>
              <div style={{ ...kpiValueStyle, color: "#10b981" }}>{accessGrantedToday}</div>
              <div style={kpiSubStyle}>Access Events</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(16,185,129,0.12)", color: "#10b981" }}>
              <UserCheck size={20} />
            </div>
          </div>
        </div>

        {/* Denied Today */}
        <div style={kpiCardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={kpiLabelStyle}>DENIED TODAY</div>
              <div style={{ ...kpiValueStyle, color: "#f59e0b" }}>{accessDeniedToday}</div>
              <div style={{ ...kpiSubStyle, color: "#f59e0b" }}>Unauthorized</div>
            </div>
            <div style={{ ...kpiIconBoxStyle, background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}>
              <UserX size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* ── MAIN GRID ──────────────────────────────────────────────────────── */}
      <style>{`
        @media (max-width: 1100px) {
          .acs-main-grid { grid-template-columns: 1fr 1fr !important; }
          .acs-map-col   { grid-column: 2 !important; grid-row: 1 / span 2 !important; }
          .acs-zone-col  { grid-column: 1 !important; grid-row: 2 !important; }
        }
        @media (max-width: 720px) {
          .acs-main-grid { grid-template-columns: 1fr !important; }
          .acs-map-col, .acs-zone-col { grid-column: 1 !important; grid-row: auto !important; }
        }
        @media (max-width: 900px) {
          .acs-ctrl-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>

      <div
        className="acs-main-grid"
        style={{ display: "grid", gridTemplateColumns: "minmax(220px,1fr) minmax(0,1.6fr) minmax(200px,0.9fr)", gap: "14px", alignItems: "stretch" }}
      >
        {/* ─── LEFT: DOOR ENDPOINT LIST ─── */}
        <div style={{ ...panelContainerStyle, gap: "10px", minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={panelHeaderStyle}><Layers size={14} /> DOOR ENDPOINTS</div>
            <span style={{ fontSize: "10px", color: theme.colors.textMuted }}>{filteredDoors.length} devices</span>
          </div>

          {/* Search */}
          <div style={{ position: "relative" }}>
            <Search size={12} style={{ position: "absolute", left: "8px", top: "50%", transform: "translateY(-50%)", color: theme.colors.textMuted }} />
            <input
              type="text"
              placeholder="Search doors or zones…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: "100%", boxSizing: "border-box", background: isDark ? "rgba(8,24,38,0.7)" : "#f8fafc", border: `1px solid ${theme.colors.border}`, borderRadius: "6px", padding: "5px 8px 5px 26px", fontSize: "11px", color: theme.colors.textPrimary, outline: "none" }}
            />
          </div>

          {/* Filter Pills */}
          <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
            {(["ALL", "LOCKED", "UNLOCKED", "ALARM", "OFFLINE"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilterStatus(f)}
                style={{
                  padding: "2px 8px", borderRadius: "10px", fontSize: "9px", fontWeight: 700, cursor: "pointer",
                  background: filterStatus === f ? (f === "ALARM" ? "rgba(239,68,68,0.2)" : f === "OFFLINE" ? "rgba(100,116,139,0.2)" : "rgba(6,182,212,0.15)") : "transparent",
                  color: filterStatus === f ? (f === "ALARM" ? "#ef4444" : f === "OFFLINE" ? "#94a3b8" : theme.colors.primary) : theme.colors.textMuted,
                  border: `1px solid ${filterStatus === f ? (f === "ALARM" ? "#ef4444" : f === "OFFLINE" ? "#64748b" : theme.colors.primary) : theme.colors.border}`,
                  transition: "all 0.2s ease", letterSpacing: "0.4px",
                }}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Door List */}
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px" }}>
            {filteredDoors.map((door) => {
              const isSelected = door.id === selectedDoorId;
              const sc = getDoorStatusColor(door.status);
              return (
                <div
                  key={door.id}
                  onClick={() => setSelectedDoorId(door.id)}
                  style={{
                    padding: "8px 10px", borderRadius: "6px", cursor: "pointer",
                    background: isSelected ? (isDark ? "rgba(6,182,212,0.1)" : "rgba(6,182,212,0.08)") : (isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt),
                    border: `1px solid ${isSelected ? theme.colors.primary : theme.colors.border}`,
                    boxShadow: isSelected ? "0 0 12px rgba(6,182,212,0.2)" : "none",
                    transition: "all 0.2s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: sc, boxShadow: door.status === "ALARM" ? `0 0 6px ${sc}` : "none", flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textPrimary }}>{door.name}</div>
                        <div style={{ fontSize: "10px", color: theme.colors.textMuted }}>{door.zone.split("–")[1]?.trim() || door.zone}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "3px" }}>
                      <span style={{ fontSize: "9px", fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}44`, padding: "1px 5px", borderRadius: "4px", letterSpacing: "0.5px" }}>
                        {door.status}
                      </span>
                      {door.tamper && <span style={{ fontSize: "8px", color: "#ef4444", fontWeight: 700 }}>⚠ TAMPER</span>}
                    </div>
                  </div>
                  <div style={{ marginTop: "5px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "9px", color: theme.colors.textMuted }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "3px" }}><MethodIcon method={door.authMethod} /> {door.authMethod}</span>
                    <span>{door.lastAccess}</span>
                    {door.camera && <Camera size={9} style={{ color: theme.colors.primary }} />}
                    {!door.online && <span style={{ color: "#64748b" }}>OFFLINE</span>}
                    {door.online && door.batteryPct < 20 && <span style={{ color: "#ef4444" }}>🔋{door.batteryPct}%</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ─── CENTER: GIS LEAFLET MAP + DOOR CONTROL ─── */}
        <div className="acs-map-col" style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>

          {/* GIS Map Panel */}
          <div style={{ ...panelContainerStyle, gap: "10px", flex: "1 1 380px" }}>
            <GISMap
              buildings={GIS_BUILDINGS}
              doors={doors}
              selectedBuildingId={selectedBuildingId}
              selectedFloorId={selectedFloorId}
              selectedDoorId={selectedDoorId}
              isDark={isDark}
              theme={theme}
              onSelectBuilding={handleSelectBuilding}
              onSelectFloor={handleSelectFloor}
              onSelectDoor={handleMapDoorSelect}
            />
          </div>

          {/* Door Control Panel (below map) */}
          <div style={{ ...panelContainerStyle, gap: "10px" }}>
            {/* Selector + Header */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label style={{ fontSize: "10px", fontWeight: 700, letterSpacing: "0.7px", color: theme.colors.textMuted, whiteSpace: "nowrap", textTransform: "uppercase" }}>
                Door
              </label>
              <div style={{ flex: 1, position: "relative" }}>
                <select
                  id="door-selector"
                  value={selectedDoorId}
                  onChange={(e) => setSelectedDoorId(e.target.value)}
                  style={{ width: "100%", appearance: "none", WebkitAppearance: "none", background: isDark ? "rgba(8,24,38,0.7)" : "#fff", color: theme.colors.textPrimary, border: `1px solid ${theme.colors.primary}`, borderRadius: "6px", padding: "5px 28px 5px 10px", fontSize: "11px", fontWeight: 600, cursor: "pointer", outline: "none" }}
                >
                  {doors.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} — {d.zone.split("–")[1]?.trim() || d.zone}</option>
                  ))}
                </select>
                <ChevronDown size={13} style={{ position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)", color: theme.colors.primary, pointerEvents: "none" }} />
              </div>
            </div>

            {/* Status + Commands in responsive grid */}
            <div className="acs-ctrl-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
              {/* Live Status mini-grid */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 12px", padding: "8px 10px", background: isDark ? "rgba(8,24,38,0.5)" : theme.colors.surfaceAlt, borderRadius: "8px", border: `1px solid ${theme.colors.border}`, fontSize: "10px" }}>
                {[
                  { label: "Lock State",  value: selectedDoor?.lockState,                                  color: selectedDoor?.lockState === "LOCKED" ? "#10b981" : "#3b82f6" },
                  { label: "Door Sensor", value: selectedDoor?.doorSensor,                                 color: selectedDoor?.doorSensor === "CLOSED" ? "#10b981" : "#f59e0b" },
                  { label: "Auth",        value: selectedDoor?.authMethod,                                 color: theme.colors.textPrimary },
                  { label: "Camera",      value: selectedDoor?.camera ? "ACTIVE" : "NONE",                color: selectedDoor?.camera ? "#10b981" : theme.colors.textMuted },
                  { label: "Battery",     value: `${selectedDoor?.batteryPct ?? 0}%`,                     color: (selectedDoor?.batteryPct ?? 0) > 20 ? "#10b981" : "#ef4444" },
                  { label: "Level",       value: `Lvl ${selectedDoor?.accessLevel}`,                      color: theme.colors.primary },
                  { label: "Last User",   value: selectedDoor?.lastUser || "—",                           color: theme.colors.textPrimary },
                  { label: "Last Access", value: selectedDoor?.lastAccess || "—",                         color: theme.colors.textSecondary },
                ].map(({ label, value, color }) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: "4px" }}>
                    <span style={{ color: theme.colors.textMuted, whiteSpace: "nowrap" }}>{label}</span>
                    <span style={{ fontWeight: 700, color, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "80px" }}>{value}</span>
                  </div>
                ))}
              </div>

              {/* Quick Commands */}
              <div style={subBoxStyle}>
                <div style={{ ...panelHeaderStyle, marginBottom: "8px" }}><Zap size={13} /> COMMANDS</div>
                <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
                  <button
                    onClick={() => handleLockCommand(true)}
                    disabled={commandPending || !selectedDoor?.online}
                    style={{ padding: "7px 0", borderRadius: "6px", fontSize: "11px", fontWeight: 700, cursor: commandPending || !selectedDoor?.online ? "not-allowed" : "pointer", background: selectedDoor?.lockState === "LOCKED" ? "#10b981" : "rgba(16,185,129,0.15)", color: selectedDoor?.lockState === "LOCKED" ? "#fff" : "#10b981", border: "1px solid #10b981", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", opacity: !selectedDoor?.online ? 0.5 : 1, transition: "all 0.2s ease" }}
                  >
                    <Lock size={12} /> LOCK
                  </button>
                  <button
                    onClick={() => handleLockCommand(false)}
                    disabled={commandPending || !selectedDoor?.online}
                    style={{ padding: "7px 0", borderRadius: "6px", fontSize: "11px", fontWeight: 700, cursor: commandPending || !selectedDoor?.online ? "not-allowed" : "pointer", background: selectedDoor?.lockState === "UNLOCKED" ? "#3b82f6" : "rgba(59,130,246,0.15)", color: selectedDoor?.lockState === "UNLOCKED" ? "#fff" : "#3b82f6", border: "1px solid #3b82f6", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", opacity: !selectedDoor?.online ? 0.5 : 1, transition: "all 0.2s ease" }}
                  >
                    <Unlock size={12} /> UNLOCK
                  </button>
                  <button
                    onClick={handleGrantAccess}
                    disabled={commandPending || !selectedDoor?.online}
                    style={{ padding: "7px 0", borderRadius: "6px", fontSize: "11px", fontWeight: 700, cursor: commandPending || !selectedDoor?.online ? "not-allowed" : "pointer", background: "rgba(245,158,11,0.15)", color: "#f59e0b", border: "1px solid #f59e0b", display: "flex", alignItems: "center", justifyContent: "center", gap: "5px", opacity: !selectedDoor?.online ? 0.5 : 1, transition: "all 0.2s ease" }}
                  >
                    <DoorOpen size={12} /> TEMP ACCESS
                  </button>
                </div>

                {/* Door info strip */}
                <div style={{ marginTop: "10px", paddingTop: "8px", borderTop: `1px solid ${theme.colors.border}`, fontSize: "9px", color: theme.colors.textMuted, display: "flex", flexDirection: "column", gap: "3px" }}>
                  {selectedDoor?.ipAddress && <span>IP: {selectedDoor.ipAddress}</span>}
                  {selectedDoor?.firmware  && <span>FW: {selectedDoor.firmware}</span>}
                  {selectedDoor?.hardwareId && <span>HW: {selectedDoor.hardwareId}</span>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── RIGHT: ZONE OVERVIEW ─── */}
        <div className="acs-zone-col" style={{ ...panelContainerStyle, gap: "8px", minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
            <div style={panelHeaderStyle}><MapPin size={13} /> ZONE OVERVIEW</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1, overflowY: "auto" }}>
            {DEFAULT_ZONES.map((zone) => {
              const zoneDoors  = doors.filter((d) => d.zoneId === zone.id);
              const zoneAlarms = zoneDoors.filter((d) => d.status === "ALARM" || d.tamper).length;
              return (
                <div
                  key={zone.id}
                  onClick={() => setSelectedZoneId(zone.id)}
                  style={{ padding: "8px 10px", borderRadius: "6px", cursor: "pointer", background: selectedZoneId === zone.id ? (isDark ? "rgba(6,182,212,0.08)" : "rgba(6,182,212,0.06)") : (isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt), border: `1px solid ${selectedZoneId === zone.id ? theme.colors.primary : theme.colors.border}`, transition: "all 0.2s ease" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: zone.color, display: "inline-block", flexShrink: 0 }} />
                      <span style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textPrimary }}>{zone.name}</span>
                    </div>
                    <div style={{ display: "flex", gap: "5px" }}>
                      <button onClick={(e) => { e.stopPropagation(); handleZoneLock(zone.id, true); }} style={{ padding: "2px 5px", borderRadius: "4px", fontSize: "9px", fontWeight: 700, cursor: "pointer", background: "rgba(16,185,129,0.12)", color: "#10b981", border: "1px solid rgba(16,185,129,0.3)" }}>LOCK</button>
                      <button onClick={(e) => { e.stopPropagation(); handleZoneLock(zone.id, false); }} style={{ padding: "2px 5px", borderRadius: "4px", fontSize: "9px", fontWeight: 700, cursor: "pointer", background: "rgba(59,130,246,0.12)", color: "#3b82f6", border: "1px solid rgba(59,130,246,0.3)" }}>OPEN</button>
                    </div>
                  </div>
                  <div style={{ marginTop: "4px", display: "flex", justifyContent: "space-between", fontSize: "10px", color: theme.colors.textMuted }}>
                    <span>{zoneDoors.filter((d) => d.online).length}/{zone.doorsCount} Online</span>
                    {zoneAlarms > 0
                      ? <span style={{ color: "#ef4444", fontWeight: 700 }}>⚠ {zoneAlarms} Alarm{zoneAlarms > 1 ? "s" : ""}</span>
                      : <span style={{ color: "#10b981", fontWeight: 600 }}>✓ Secure</span>}
                  </div>
                  {/* Mini door status dots */}
                  <div style={{ marginTop: "5px", display: "flex", gap: "4px", flexWrap: "wrap" }}>
                    {zoneDoors.map((d) => (
                      <span
                        key={d.id}
                        onClick={(e) => { e.stopPropagation(); setSelectedDoorId(d.id); }}
                        title={`${d.name} — ${d.status}`}
                        style={{ width: "8px", height: "8px", borderRadius: "2px", background: getDoorStatusColor(d.status), cursor: "pointer", display: "inline-block", transition: "transform 0.15s ease" }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLSpanElement).style.transform = "scale(1.4)"; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLSpanElement).style.transform = "scale(1)"; }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── BOTTOM: ACCESS LOG TABLE ─────────────────────────────────────────── */}
      <div style={{ ...panelContainerStyle, gap: "10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div style={panelHeaderStyle}><Eye size={14} /> ACCESS LOG — TODAY</div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <Search size={11} style={{ position: "absolute", left: "7px", top: "50%", transform: "translateY(-50%)", color: theme.colors.textMuted }} />
              <input type="text" placeholder="Search log…" style={{ background: isDark ? "rgba(8,24,38,0.6)" : "#f8fafc", border: `1px solid ${theme.colors.border}`, borderRadius: "5px", padding: "4px 8px 4px 24px", fontSize: "10px", color: theme.colors.textPrimary, outline: "none", width: "130px" }} />
            </div>
            <button
              onClick={() => toast.success("Access log exported")}
              style={{ display: "flex", alignItems: "center", gap: "5px", padding: "4px 10px", borderRadius: "5px", fontSize: "10px", fontWeight: 700, cursor: "pointer", background: "rgba(6,182,212,0.12)", color: theme.colors.primary, border: `1px solid ${theme.colors.primary}44` }}
            >
              <Download size={11} /> Export
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                {["Time", "Result", "Door", "Zone", "User", "User ID", "Method", "Action"].map((h) => (
                  <th key={h} style={{ padding: "6px 10px", textAlign: "left", fontSize: "9px", fontWeight: 700, letterSpacing: "0.7px", color: theme.colors.textMuted, textTransform: "uppercase", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RECENT_ACCESS_EVENTS.map((ev, idx) => (
                <tr
                  key={ev.id}
                  style={{ borderBottom: `1px solid ${theme.colors.border}`, background: idx % 2 === 0 ? "transparent" : (isDark ? "rgba(8,24,38,0.3)" : "rgba(0,0,0,0.02)"), transition: "background 0.15s ease" }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLTableRowElement).style.background = isDark ? "rgba(6,182,212,0.06)" : "rgba(6,182,212,0.04)"; }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLTableRowElement).style.background = idx % 2 === 0 ? "transparent" : (isDark ? "rgba(8,24,38,0.3)" : "rgba(0,0,0,0.02)"); }}
                >
                  <td style={{ padding: "7px 10px", color: theme.colors.textSecondary, whiteSpace: "nowrap" }}>{ev.time}</td>
                  <td style={{ padding: "7px 10px" }}>
                    <span style={{ fontSize: "9px", fontWeight: 700, color: getResultColor(ev.result), background: `${getResultColor(ev.result)}15`, border: `1px solid ${getResultColor(ev.result)}44`, borderRadius: "4px", padding: "1px 6px" }}>
                      {ev.result}
                    </span>
                  </td>
                  <td style={{ padding: "7px 10px", fontWeight: 600, color: theme.colors.textPrimary, whiteSpace: "nowrap" }}>{ev.door}</td>
                  <td style={{ padding: "7px 10px", color: theme.colors.textSecondary }}>{ev.zone}</td>
                  <td style={{ padding: "7px 10px", fontWeight: 600, color: theme.colors.textPrimary }}>{ev.user}</td>
                  <td style={{ padding: "7px 10px", color: theme.colors.textMuted, fontFamily: "monospace" }}>{ev.userId}</td>
                  <td style={{ padding: "7px 10px" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "4px", color: theme.colors.textSecondary }}>
                      <MethodIcon method={ev.method} /> {ev.method}
                    </span>
                  </td>
                  <td style={{ padding: "7px 10px" }}>
                    <button onClick={() => toast(`Event at ${ev.door} — ${ev.time}`)} style={{ background: "transparent", border: "none", color: theme.colors.primary, cursor: "pointer", padding: "2px 6px", borderRadius: "4px", fontSize: "10px", fontWeight: 700 }}>
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "10px", color: theme.colors.textMuted, marginTop: "4px", flexWrap: "wrap", gap: "8px" }}>
          <span>Showing 1 to {RECENT_ACCESS_EVENTS.length} of {accessGrantedToday + accessDeniedToday} entries</span>
          <div style={{ display: "flex", gap: "4px" }}>
            {[1, 2, 3, "...", 32].map((p, i) => (
              <button
                key={i}
                style={{ padding: "2px 7px", borderRadius: "4px", fontSize: "10px", fontWeight: 600, cursor: "pointer", background: p === 1 ? theme.colors.primary : "transparent", color: p === 1 ? "#fff" : theme.colors.textMuted, border: `1px solid ${p === 1 ? theme.colors.primary : theme.colors.border}` }}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
