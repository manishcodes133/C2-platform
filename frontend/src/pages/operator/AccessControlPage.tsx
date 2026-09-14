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
  X,
  CheckCircle2,
  XCircle,
  Clock,
  Briefcase,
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

import {
  fetchAccessOverview,
  fetchZones,
  commandDoor,
  grantDoorAccess,
  commandZone,
  openAccessControlSocket,
  fetchEventDetails,
  type AccessOverview,
} from "../../api/accessControl";
import MapView from "../../components/AccessControl/MapView";

// ── Leaflet Custom Marker Icons ───────────────────────────────────────────────

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createBuildingMarkerIcon(name: string, status: "SECURE" | "WARNING" | "ALARM", isSelected: boolean) {
  const color = status === "ALARM" ? "#ef4444" : status === "WARNING" ? "#f59e0b" : "#10b981";
  const borderCol = isSelected ? "#06b6d4" : color;
  const shadowGlow = isSelected ? "0 0 16px rgba(6,182,212,0.8)" : `0 0 10px ${color}66`;

  // The label is one line of text at a fixed font, so size the icon to the
  // actual name instead of a fixed box — a long device/building name used to
  // overflow the old fixed 120px width and render clipped/overlapping.
  const width = Math.min(320, Math.max(90, name.length * 6.4 + 46));
  const height = 32;

  return L.divIcon({
    className: "custom-building-marker",
    html: `
      <div style="
        position: relative;
        width: max-content;
        max-width: ${width}px;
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
          min-width: 8px;
          border-radius: 50%;
          background: ${color};
          display: inline-block;
          box-shadow: 0 0 6px ${color};
        "></span>
        <span>${escapeHtml(name)}</span>
      </div>
    `,
    iconSize: [width, height],
    iconAnchor: [width / 2, height],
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
  buildingName?: string;
  deviceName?: string;
  displayLabel?: string;
  facechkDeviceName?: string;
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
  occurredAt?: string;
  deviceName?: string;
  buildingName?: string;
  attendanceType?: string;
  officeName?: string;
  departmentName?: string;
  shiftName?: string;
  email?: string;
  phone?: string;
  profilePictureUrl?: string;
  enrolledPicture?: string;
  devicePicture?: string;
  devicePictureBase64?: string;
  enrolledPictureUrl?: string;
  devicePictureUrl?: string;
}

// ── Access Event Detail Modal ────────────────────────────────────────────────
function AccessEventDetailModal({
  event,
  loading,
  isOpen,
  onClose,
  isDark,
  theme,
}: {
  event: AccessEvent | null;
  loading: boolean;
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  theme: any;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !event) return null;

  const isGranted = event.result === "GRANTED";
  const isDenied = event.result === "DENIED" || event.result === "REJECTED";
  const isUnregistered = event.result === "UNREGISTERED";
  const statusColor = isGranted ? "#10b981" : isDenied ? "#ef4444" : "#94a3b8";

  // NOTE: deliberately does NOT fall back to event.profilePictureUrl — the backend
  // sets that field to "enrolled photo, or the device photo if there is no enrolled
  // photo" (a generic combined thumbnail for list rows). Falling back to it here
  // meant an intruder (no enrolment) showed the device-captured photo a second
  // time, mislabeled as "Enrolled Picture".
  const enrolledUrl =
    event.enrolledPictureUrl ||
    (event.enrolledPicture
      ? (String(event.enrolledPicture).startsWith("http") || String(event.enrolledPicture).startsWith("data:")
          ? event.enrolledPicture
          : `data:image/jpeg;base64,${event.enrolledPicture}`)
      : null);

  const rawDevice = event.devicePictureBase64 || event.devicePicture || event.devicePictureUrl;
  const deviceUrl = rawDevice
    ? (String(rawDevice).startsWith("http") || String(rawDevice).startsWith("data:")
        ? String(rawDevice)
        : `data:image/jpeg;base64,${rawDevice}`)
    : null;
  const userInitials = event.user
    ? event.user
        .split(" ")
        .map((p) => p[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  const formattedDate = event.occurredAt
    ? new Date(event.occurredAt).toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : event.time;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.72)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: "20px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "500px",
          maxHeight: "88vh",
          overflowY: "auto",
          background: isDark ? "#0b1523" : "#ffffff",
          border: `1px solid ${isDark ? "rgba(6,182,212,0.3)" : theme.colors.border}`,
          borderRadius: "14px",
          boxShadow: isDark
            ? "0 20px 45px rgba(0,0,0,0.85), 0 0 30px rgba(6,182,212,0.18)"
            : "0 16px 36px rgba(0,0,0,0.18)",
          color: theme.colors.textPrimary,
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: isDark
              ? "linear-gradient(90deg, rgba(6,182,212,0.15) 0%, rgba(8,24,38,0.5) 100%)"
              : "linear-gradient(90deg, rgba(6,182,212,0.08) 0%, #f8fafc 100%)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "13px", letterSpacing: "0.5px", color: theme.colors.primary }}>
            <Shield size={16} /> ACCESS EVENT DETAILS
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: theme.colors.textMuted,
              padding: "4px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: "6px",
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = theme.colors.textPrimary;
              e.currentTarget.style.background = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = theme.colors.textMuted;
              e.currentTarget.style.background = "transparent";
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* Dual Picture Section (Enrolled vs Device-Captured) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "20px",
              padding: "16px",
              background: isDark ? "rgba(8,24,38,0.7)" : theme.colors.surfaceAlt,
              borderRadius: "12px",
              border: `1px solid ${theme.colors.border}`,
            }}
          >
            {/* Left: Enrolled Picture — only when there's an enrolled employee to compare against,
                or while that's still being determined (the detail fetch is in flight). An
                intruder/unregistered detection ends up with no enrolment once loaded, so this
                side is skipped rather than showing an empty box next to a real photo. Keeping
                it reserved during `loading` (instead of popping in afterward) avoids a
                single-picture -> dual-picture layout jump once the real photo arrives. */}
            {(loading || enrolledUrl) && (
              <>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", flex: 1 }}>
                  <span style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Enrolled Picture
                  </span>
                  {renderPictureSafely(enrolledUrl, "Enrolled", theme.colors.primary, isDark, theme.colors.border, theme.colors.textMuted, loading && !enrolledUrl)}
                </div>

                {/* Divider */}
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: "12px",
                    color: theme.colors.primary,
                    padding: "5px 9px",
                    background: isDark ? "rgba(6,182,212,0.12)" : "#e0f2fe",
                    borderRadius: "50%",
                    border: `1px solid ${theme.colors.primary}33`,
                  }}
                >
                  vs
                </div>
              </>
            )}

            {/* Right: Device Captured. The list feed no longer carries image bytes (they're
                fetched fresh per-event on open, not shipped with every row of the log) so
                this, like the enrolled slot, shows a loading placeholder until that resolves. */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", flex: 1, maxWidth: (loading || enrolledUrl) ? undefined : "220px" }}>
              <span style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textSecondary, textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Device Captured
              </span>
              {renderPictureSafely(deviceUrl, "Device", statusColor, isDark, theme.colors.border, theme.colors.textMuted, loading && !deviceUrl)}
            </div>
          </div>

          {/* Employee Profile Card */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 16px",
              background: isDark ? "rgba(8,24,38,0.6)" : theme.colors.surfaceAlt,
              borderRadius: "10px",
              border: `1px solid ${theme.colors.border}`,
            }}
          >
            <div>
              <div style={{ fontSize: "15px", fontWeight: 700, color: theme.colors.textPrimary, marginBottom: "4px" }}>
                {event.user || "UNREGISTERED"}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span
                  style={{
                    fontFamily: "monospace",
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "2px 7px",
                    borderRadius: "4px",
                    background: isDark ? "rgba(6,182,212,0.15)" : "#e0f2fe",
                    color: theme.colors.primary,
                    border: `1px solid ${theme.colors.primary}33`,
                  }}
                >
                  ID: {event.userId || "—"}
                </span>
                {event.departmentName && (
                  <span style={{ fontSize: "11px", color: theme.colors.textSecondary, display: "flex", alignItems: "center", gap: "4px" }}>
                    <Briefcase size={11} /> {event.departmentName}
                  </span>
                )}
              </div>
            </div>

            {event.officeName && (
              <div style={{ fontSize: "10px", color: theme.colors.textMuted, maxWidth: "160px", textAlign: "right" }}>
                {event.officeName}
              </div>
            )}
          </div>

          {/* Access Status & Timestamp Banner */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 16px",
              borderRadius: "8px",
              background: `${statusColor}14`,
              border: `1px solid ${statusColor}44`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              {isGranted ? <CheckCircle2 size={20} color={statusColor} /> : <XCircle size={20} color={statusColor} />}
              <div>
                <div style={{ fontSize: "12px", fontWeight: 800, color: statusColor, letterSpacing: "0.5px" }}>
                  ACCESS {event.result}
                </div>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted }}>
                  Method: {event.method}
                </div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "11px", fontWeight: 600, color: theme.colors.textPrimary }}>
                {formattedDate}
              </div>
              <div style={{ fontSize: "10px", color: theme.colors.textMuted, display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "3px" }}>
                <Clock size={10} /> Local Time
              </div>
            </div>
          </div>

          {/* Detailed Info Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "11px" }}>
            <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
              <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                Building
              </div>
              <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
                {event.buildingName || event.door?.split("—")[0]?.trim() || "—"}
              </div>
            </div>

            <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
              <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                Door / Zone
              </div>
              <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
                {event.zone || event.door || "—"}
              </div>
            </div>

            <div style={{ gridColumn: "1 / -1", padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
              <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                Device Used
              </div>
              <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
                {event.deviceName || event.door?.split("—")[1]?.trim() || event.door || "—"}
              </div>
            </div>

            {event.shiftName && (
              <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                  Shift
                </div>
                <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
                  {event.shiftName}
                </div>
              </div>
            )}

            {event.attendanceType && (
              <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                  Direction / Punch
                </div>
                <div style={{ fontWeight: 600, color: theme.colors.primary }}>
                  {event.attendanceType}
                </div>
              </div>
            )}

            {event.email && (
              <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                  Email
                </div>
                <div style={{ fontWeight: 600, color: theme.colors.textPrimary, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {event.email}
                </div>
              </div>
            )}

            {event.phone && (
              <div style={{ padding: "10px 12px", background: isDark ? "rgba(8,24,38,0.4)" : theme.colors.surfaceAlt, borderRadius: "6px", border: `1px solid ${theme.colors.border}` }}>
                <div style={{ fontSize: "10px", color: theme.colors.textMuted, textTransform: "uppercase", fontWeight: 600, marginBottom: "4px" }}>
                  Phone
                </div>
                <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
                  {event.phone}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "14px 20px",
            borderTop: `1px solid ${theme.colors.border}`,
            display: "flex",
            justifyContent: "flex-end",
            background: isDark ? "rgba(8,24,38,0.5)" : "#f8fafc",
            borderBottomLeftRadius: "14px",
            borderBottomRightRadius: "14px",
          }}
        >
          <button
            onClick={onClose}
            style={{
              padding: "7px 18px",
              borderRadius: "6px",
              border: `1px solid ${theme.colors.border}`,
              background: isDark ? "rgba(255,255,255,0.06)" : "#ffffff",
              color: theme.colors.textPrimary,
              cursor: "pointer",
              fontSize: "12px",
              fontWeight: 600,
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = theme.colors.primary)}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = theme.colors.border)}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ── No hardcoded sample data — all data comes from the /api/access-control/overview endpoint ──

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

function formatDoorLabel(d: AccessDoor): string {
  if (!d) return "Unknown Device";
  if (d.name && d.facechkDeviceName && d.name !== d.facechkDeviceName) {
    return `${d.name} — ${d.facechkDeviceName}`;
  }
  return d.facechkDeviceName || d.name || "Unknown Device";
}

function renderPictureSafely(
  pictureData: string | null | undefined,
  type: string,
  borderColor: string,
  isDark: boolean,
  border: string,
  textMuted: string,
  isLoading: boolean = false
) {
  if (!pictureData) {
    return (
      <div
        style={{
          width: "110px",
          height: "110px",
          borderRadius: "8px",
          background: isDark ? "rgba(255,255,255,0.04)" : "#e2e8f0",
          border: `2px dashed ${border}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: textMuted,
          fontSize: "10px",
          textAlign: "center",
          gap: "4px",
          padding: "6px",
        }}
      >
        {isLoading ? (
          <span>Loading…</span>
        ) : (
          <>
            {type === "Enrolled" ? <UserCheck size={22} /> : <Camera size={22} />}
            <span>No {type} Picture</span>
          </>
        )}
      </div>
    );
  }

  let src = pictureData;
  if (!src.startsWith("http") && !src.startsWith("data:")) {
    src = `data:image/jpeg;base64,${src}`;
  }

  return (
    <img
      src={src}
      alt={type}
      loading="lazy"
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.display = "none";
      }}
      style={{
        width: "110px",
        height: "110px",
        borderRadius: "8px",
        objectFit: "cover",
        border: `2px solid ${borderColor}`,
        boxShadow: `0 4px 12px ${borderColor}33`,
      }}
    />
  );
}

function getResultColor(result: string): string {
  switch (result) {
    case "GRANTED":      return "#10b981"; // green
    case "DENIED":
    case "REJECTED":     return "#ef4444"; // red
    case "FORCED":       return "#ef4444";
    case "TAILGATE":     return "#f59e0b";
    case "UNREGISTERED": return "#94a3b8"; // gray/slate
    default:             return "#94a3b8";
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
  positions: Record<string, { x: number; y: number }>;
  isDark: boolean;
  theme: any;
  onSelectBuilding: (id: string) => void;
  onSelectFloor: (id: string) => void;
  onSelectDoor: (id: string) => void;
}

function GISMap({
  buildings, doors, selectedBuildingId, selectedFloorId,
  selectedDoorId, positions, isDark, theme,
  onSelectBuilding, onSelectFloor, onSelectDoor,
}: GISMapProps) {
  const selectedBuilding = buildings.find((b) => b.id === selectedBuildingId);
  const selectedFloor = selectedBuilding?.floors.find((f) => f.id === selectedFloorId);

  const border = theme.colors.border;
  // CARTO's free anonymous raster basemaps now require an API key — without
  // one every tile just renders an "API key required" watermark. OSM's
  // standard tile server needs no key and is the standard free Leaflet base.
  const tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  const mapCenter: [number, number] = useMemo(() => {
    if (selectedBuilding) return [selectedBuilding.lat, selectedBuilding.lng];
    // Compute centroid of all buildings if available, else fall back to India center
    if (buildings.length > 0) {
      const validBuildings = buildings.filter((b) => b.lat && b.lng);
      if (validBuildings.length > 0) {
        const avgLat = validBuildings.reduce((s, b) => s + b.lat, 0) / validBuildings.length;
        const avgLng = validBuildings.reduce((s, b) => s + b.lng, 0) / validBuildings.length;
        return [avgLat, avgLng];
      }
    }
    return [20.5937, 78.9629]; // India geographic center
  }, [selectedBuilding, buildings]);

  const [mapMode, setMapMode] = useState<"boundary" | "indoor">("boundary");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", height: "100%" }}>

      {/* Map Header & Navigation Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontWeight: 700, letterSpacing: "0.5px", color: theme.colors.primary }}>
          <MapIcon size={14} />
          GEOGRAPHIC ACCESS CONTROL MAP
          {selectedBuilding && mapMode === "indoor" && (
            <>
              <ChevronRight size={11} style={{ color: theme.colors.textMuted }} />
              <span style={{ color: theme.colors.textPrimary }}>{selectedBuilding.name}</span>
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {/* View Mode Toggle: Aerial Boundary vs Floor Plan */}
          <div style={{ display: "flex", background: isDark ? "rgba(255,255,255,0.06)" : "#e2e8f0", padding: "2px", borderRadius: "6px" }}>
            <button
              onClick={() => setMapMode("boundary")}
              style={{
                background: mapMode === "boundary" ? theme.colors.primary : "transparent",
                color: mapMode === "boundary" ? "#fff" : theme.colors.textMuted,
                border: "none",
                borderRadius: "4px",
                padding: "3px 8px",
                fontSize: "10px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              Aerial Boundaries
            </button>
            <button
              onClick={() => setMapMode("indoor")}
              style={{
                background: mapMode === "indoor" ? theme.colors.primary : "transparent",
                color: mapMode === "indoor" ? "#fff" : theme.colors.textMuted,
                border: "none",
                borderRadius: "4px",
                padding: "3px 8px",
                fontSize: "10px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              Floor Plan
            </button>
          </div>

          {selectedBuildingId && mapMode === "indoor" && (
            <button
              onClick={() => { onSelectBuilding(""); onSelectFloor(""); }}
              style={{ background: "transparent", border: `1px solid ${border}`, borderRadius: "5px", padding: "3px 9px", fontSize: "10px", fontWeight: 700, color: theme.colors.primary, cursor: "pointer", display: "flex", alignItems: "center", gap: "4px" }}
            >
              ← View All Buildings
            </button>
          )}
        </div>
      </div>

      {/* Main Map Container / Indoor View Container */}
      <div style={{ flex: 1, position: "relative", borderRadius: "8px", overflow: "hidden", border: `1px solid ${border}`, minHeight: "380px" }}>
        {mapMode === "boundary" ? (
          <MapView />
        ) : (
          <>
            {/* ── LEAFLET MAP VIEW ── */}
            <MapContainer
          center={mapCenter}
          zoom={12}
          scrollWheelZoom={true}
          style={{ width: "100%", height: "100%", zIndex: 1 }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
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
                    const pos = positions[doorId] || { x: 50, y: 50 };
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
          </>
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

  // All data is driven exclusively from the backend API — no hardcoded fallbacks.
  const [apiLoading, setApiLoading]           = useState<boolean>(true);
  const [doors, setDoors]                     = useState<AccessDoor[]>([]);
  const [zones, setZones]                     = useState<ZoneDetail[]>([]);
  const [buildings, setBuildings]             = useState<GISBuilding[]>([]);
  const [events, setEvents]                   = useState<AccessEvent[]>([]);
  const [floorPositions, setFloorPositions]   = useState<Record<string, { x: number; y: number }>>({});
  const [todayCounts, setTodayCounts]         = useState<{ granted: number; denied: number }>({ granted: 0, denied: 0 });

  const [selectedDoorId, setSelectedDoorId]   = useState<string>("");
  const [selectedZoneId, setSelectedZoneId]   = useState<string>("");
  const [isMqttConnected, setIsMqttConnected] = useState<boolean>(false);
  const [searchQuery, setSearchQuery]         = useState<string>("");
  const [filterStatus, setFilterStatus]       = useState<string>("ALL");
  const [commandPending, setCommandPending]   = useState<boolean>(false);
  const [holdOpenTime, setHoldOpenTime]       = useState<number>(10);

  // GIS Map state — start with nothing selected; populated after first API load.
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedFloorId, setSelectedFloorId]       = useState<string | null>(null);

  const [selectedEventModal, setSelectedEventModal] = useState<AccessEvent | null>(null);
  const [eventModalLoading, setEventModalLoading] = useState<boolean>(false);

  const [selectedLogDoorId, setSelectedLogDoorId] = useState<string>("ALL");
  const [logSearchQuery, setLogSearchQuery] = useState<string>("");

  const filteredLogEvents = useMemo(() => {
    return events.filter((ev) => {
      // 1. Device filter
      if (selectedLogDoorId !== "ALL") {
        const matchDoor = doors.find((d) => d.id === selectedLogDoorId);
        if (matchDoor) {
          const doorLabel = formatDoorLabel(matchDoor);
          const nameMatch =
            ev.door === doorLabel ||
            ev.door.includes(matchDoor.name) ||
            (matchDoor.facechkDeviceName && ev.door.includes(matchDoor.facechkDeviceName));
          if (!nameMatch) return false;
        }
      }
      // 2. Search query filter
      if (logSearchQuery.trim()) {
        const q = logSearchQuery.toLowerCase();
        const match =
          (ev.user && ev.user.toLowerCase().includes(q)) ||
          (ev.userId && ev.userId.toLowerCase().includes(q)) ||
          (ev.door && ev.door.toLowerCase().includes(q)) ||
          (ev.result && ev.result.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [events, selectedLogDoorId, logSearchQuery, doors]);

  const selectedDoor = useMemo(() => doors.find((d) => d.id === selectedDoorId) || doors[0], [doors, selectedDoorId]);

  const handleViewEvent = async (ev: AccessEvent) => {
    setSelectedEventModal(ev);
    setEventModalLoading(true);
    try {
      const details = await fetchEventDetails(ev.id);
      if (details) {
        setSelectedEventModal((prev) => (prev && prev.id === ev.id ? { ...prev, ...details } : prev));
      }
    } catch {
      // Keep baseline event details
    } finally {
      setEventModalLoading(false);
    }
  };

  useEffect(() => {
    if (selectedDoor) setHoldOpenTime(selectedDoor.holdOpenSec);
  }, [selectedDoor]);

  // ── Backend wiring ────────────────────────────────────────────────────────

  const applyOverview = (data: AccessOverview) => {
    setDoors(data.doors as AccessDoor[]);
    setZones(data.zones as ZoneDetail[]);
    setBuildings(data.buildings as GISBuilding[]);
    const validEvents = (data.recentEvents as AccessEvent[]).filter(
      (ev) => !ev.door.toLowerCase().startsWith("skpl") && ev.door !== "—"
    );
    setEvents(validEvents);
    if (data.floorDoorPositions && Object.keys(data.floorDoorPositions).length > 0) {
      setFloorPositions(data.floorDoorPositions);
    }
    setTodayCounts({
      granted: data.kpis.accessGrantedToday,
      denied: data.kpis.accessDeniedToday,
    });
    // Auto-select first door and zone on initial load; keep operator's selection after that.
    setSelectedDoorId((current) => {
      if (current && data.doors.some((d) => d.id === current)) return current;
      return data.doors[0]?.id ?? "";
    });
    setSelectedZoneId((current) => {
      if (current && data.zones.some((z) => z.id === current)) return current;
      return data.zones[0]?.id ?? "";
    });
    // Auto-select first building and its first floor on initial load.
    setSelectedBuildingId((current) => {
      if (current && data.buildings.some((b) => b.id === current)) return current;
      return data.buildings[0]?.id ?? null;
    });
    setSelectedFloorId((current) => {
      if (current) return current;
      const firstBuilding = data.buildings[0];
      return firstBuilding?.floors?.[0]?.id ?? null;
    });
  };

  const loadOverview = async (opts: { silent?: boolean } = {}) => {
    if (!opts.silent) setApiLoading(true);
    try {
      const data = await fetchAccessOverview();
      applyOverview(data);
      if (!opts.silent) toast.success("Access Control data refreshed");
    } catch {
      setIsMqttConnected(false);
      if (!opts.silent) {
        toast.error("Access Control backend unreachable");
      }
    } finally {
      setApiLoading(false);
    }
  };

  useEffect(() => {
    loadOverview({ silent: true });

    const closeSocket = openAccessControlSocket(
      (envelope) => {
        if (envelope.type === "access_control.door_state") {
          const updated = envelope.payload as AccessDoor;
          setDoors((prev) =>
            prev.map((d) => (d.id === updated.id ? { ...d, ...updated } : d))
          );
        } else if (envelope.type === "access_control.zone_state") {
          const changed = (envelope.payload?.doors ?? []) as AccessDoor[];
          setDoors((prev) =>
            prev.map((d) => {
              const hit = changed.find((u) => u.id === d.id);
              return hit ? { ...d, ...hit } : d;
            })
          );
        } else if (envelope.type === "access_control.access_event") {
          const ev = envelope.payload as AccessEvent;
          if (ev.door && !ev.door.toLowerCase().startsWith("skpl") && ev.door !== "—") {
            setEvents((prev) => [ev, ...prev].slice(0, 50));
            setTodayCounts((prev) =>
              ev.result === "GRANTED"
                ? { ...prev, granted: prev.granted + 1 }
                : { ...prev, denied: prev.denied + 1 }
            );
          }
        } else if (envelope.type === "access_control.sync_status") {
          // The poller ingested new punches — pull the recomputed rollups.
          if ((envelope.payload?.eventsIngestedLastRun ?? 0) > 0) {
            loadOverview({ silent: true });
          }
        }
      },
      setIsMqttConnected
    );

    return closeSocket;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // KPIs
  const totalDoors         = doors.length;
  const onlineDoors        = doors.filter((d) => d.online).length;
  const lockedDoors        = doors.filter((d) => d.lockState === "LOCKED" && d.online).length;
  const alarmDoors         = doors.filter((d) => d.status === "ALARM" || d.tamper).length;
  const accessGrantedToday = todayCounts.granted;
  const accessDeniedToday  = todayCounts.denied;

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

  /** Merge the server's authoritative door rows into local state. */
  const mergeDoors = (updated: AccessDoor[]) => {
    if (!updated?.length) return;
    setDoors((prev) =>
      prev.map((d) => {
        const hit = updated.find((u) => u.id === d.id);
        return hit ? { ...d, ...hit } : d;
      })
    );
  };

  const handleLockCommand = async (lock: boolean) => {
    if (commandPending || !selectedDoor?.online) return;
    setCommandPending(true);

    // Optimistic flip so the button feels instant; the server's row replaces
    // it on response, and a transport failure rolls the whole list back.
    const snapshot = doors;
    setDoors((prev) => prev.map((d) =>
      d.id === selectedDoor.id ? { ...d, lockState: lock ? "LOCKED" : "UNLOCKED", status: lock ? "LOCKED" : "UNLOCKED" } : d
    ));

    try {
      const result = await commandDoor(selectedDoor.id, lock);
      mergeDoors(result.doors as AccessDoor[]);
      if (result.accepted) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      setDoors(snapshot);
      toast.error(`Command failed — ${selectedDoor.name} unchanged`);
    } finally {
      setCommandPending(false);
    }
  };

  const handleGrantAccess = async () => {
    if (commandPending || !selectedDoor?.online) return;
    setCommandPending(true);

    const snapshot = doors;
    setDoors((prev) => prev.map((d) =>
      d.id === selectedDoor.id
        ? { ...d, lockState: "UNLOCKED", status: "OPEN", lastAccess: new Date().toLocaleTimeString(), lastUser: "Operator" }
        : d
    ));

    try {
      const result = await grantDoorAccess(selectedDoor.id, holdOpenTime);
      mergeDoors(result.doors as AccessDoor[]);
      if (result.accepted) {
        toast.success(result.message);
        // The backend owns the auto-relock and pushes it over the WebSocket.
        // This refresh is the fallback for when the socket is down.
        setTimeout(() => loadOverview({ silent: true }), (holdOpenTime + 2) * 1000);
      } else {
        toast.error(result.message);
      }
    } catch {
      setDoors(snapshot);
      toast.error(`Access not granted — ${selectedDoor.name} unchanged`);
    } finally {
      setCommandPending(false);
    }
  };

  const handleZoneLock = async (zoneId: string, lock: boolean) => {
    if (commandPending) return;
    setCommandPending(true);

    const snapshot = doors;
    const zone = zones.find((z) => z.id === zoneId);
    setDoors((prev) => prev.map((d) =>
      d.zoneId === zoneId ? { ...d, lockState: lock ? "LOCKED" : "UNLOCKED", status: lock ? "LOCKED" : "UNLOCKED" } : d
    ));

    try {
      const result = await commandZone(zoneId, lock);
      mergeDoors(result.doors as AccessDoor[]);
      if (result.accepted) toast.success(result.message);
      else toast.error(result.message);

      // Zone rollups (SECURE / WARNING / ALARM) are server-computed.
      try {
        setZones((await fetchZones()) as ZoneDetail[]);
      } catch {
        /* chip colours refresh on the next overview poll */
      }
    } catch {
      setDoors(snapshot);
      toast.error(`"${zone?.name ?? zoneId}" — command failed, no doors changed`);
    } finally {
      setCommandPending(false);
    }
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

  // Show a clean skeleton while the first API call is in flight.
  if (apiLoading) {
    return (
      <div
        style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", minHeight: "60vh", gap: "16px",
          color: theme.colors.textSecondary,
          fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            width: "40px", height: "40px", borderRadius: "50%",
            border: `3px solid ${theme.colors.border}`,
            borderTopColor: theme.colors.primary ?? "#06b6d4",
            animation: "spin 0.9s linear infinite",
          }}
        />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ fontSize: "13px", fontWeight: 600 }}>
          Loading Access Control data…
        </div>
      </div>
    );
  }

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
            onClick={() => loadOverview()}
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
              <div style={{ ...kpiSubStyle, color: "#10b981" }}>{totalDoors ? ((onlineDoors / totalDoors) * 100).toFixed(0) : 0}% Active</div>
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
                        <div style={{ fontSize: "11px", fontWeight: 700, color: theme.colors.textPrimary }}>
                          {door.buildingName || door.name}
                        </div>
                        <div style={{ fontSize: "10px", color: theme.colors.textMuted }}>
                          {door.deviceName || door.facechkDeviceName || (door.zone.split("–")[1]?.trim() || door.zone)}
                        </div>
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
              buildings={buildings}
              doors={doors}
              positions={floorPositions}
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
                  {doors.map((d) => {
                    const bld = d.buildingName || d.name;
                    const dev = d.deviceName || d.facechkDeviceName;
                    const label = d.displayLabel || (dev && dev !== bld ? `${bld} — ${dev}` : bld);
                    return (
                      <option key={d.id} value={d.id}>
                        {label}
                      </option>
                    );
                  })}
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
            {zones.map((zone) => {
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
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            {/* Device Filter Selector */}
            <select
              value={selectedLogDoorId}
              onChange={(e) => setSelectedLogDoorId(e.target.value)}
              style={{
                background: isDark ? "rgba(8,24,38,0.8)" : "#f8fafc",
                border: `1px solid ${theme.colors.border}`,
                borderRadius: "5px",
                padding: "4px 8px",
                fontSize: "10px",
                fontWeight: 600,
                color: theme.colors.textPrimary,
                outline: "none",
                cursor: "pointer",
              }}
            >
              <option value="ALL">All Devices ({events.length} logs)</option>
              {doors.map((d) => (
                <option key={d.id} value={d.id}>
                  {formatDoorLabel(d)}
                </option>
              ))}
            </select>

            <div style={{ position: "relative" }}>
              <Search size={11} style={{ position: "absolute", left: "7px", top: "50%", transform: "translateY(-50%)", color: theme.colors.textMuted }} />
              <input
                type="text"
                placeholder="Search log…"
                value={logSearchQuery}
                onChange={(e) => setLogSearchQuery(e.target.value)}
                style={{ background: isDark ? "rgba(8,24,38,0.6)" : "#f8fafc", border: `1px solid ${theme.colors.border}`, borderRadius: "5px", padding: "4px 8px 4px 24px", fontSize: "10px", color: theme.colors.textPrimary, outline: "none", width: "130px" }}
              />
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
              {filteredLogEvents.map((ev, idx) => (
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
                    <button
                      onClick={() => handleViewEvent(ev)}
                      style={{
                        background: "rgba(6,182,212,0.1)",
                        border: `1px solid ${theme.colors.primary}44`,
                        color: theme.colors.primary,
                        cursor: "pointer",
                        padding: "3px 9px",
                        borderRadius: "4px",
                        fontSize: "10px",
                        fontWeight: 700,
                        transition: "all 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "rgba(6,182,212,0.25)";
                        e.currentTarget.style.borderColor = theme.colors.primary;
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "rgba(6,182,212,0.1)";
                        e.currentTarget.style.borderColor = `${theme.colors.primary}44`;
                      }}
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "10px", color: theme.colors.textMuted, marginTop: "4px", flexWrap: "wrap", gap: "8px" }}>
          <span>Showing 1 to {events.length} of {accessGrantedToday + accessDeniedToday} entries</span>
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

      {/* Access Event Detail Modal */}
      <AccessEventDetailModal
        event={selectedEventModal}
        loading={eventModalLoading}
        isOpen={Boolean(selectedEventModal)}
        onClose={() => setSelectedEventModal(null)}
        isDark={isDark}
        theme={theme}
      />
    </div>
  );
}
