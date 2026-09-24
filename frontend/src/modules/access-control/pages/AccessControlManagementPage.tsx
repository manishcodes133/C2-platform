import React, { useEffect, useState, useMemo } from "react";
import {
  fetchBuildings,
  fetchBuildingsWithDevices,
  fetchDoors,
  saveBuildingConfig,
  deleteBuildingConfig,
  type BuildingCreatePayload,
  type AccessDoorRecord,
} from "../../../api/accessControl";
import { useTheme } from "../../../context/ThemeContext";
import {
  ShieldCheck,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  Building2,
  Layers,
  Cpu,
  X,
  MapPin,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FaceChkDevice {
  device_name: string;
  office_name?: string;
  [key: string]: unknown;
}

interface FloorDeviceConfig {
  id?: string;
  deviceId: string;
  name?: string;
}

interface FloorConfig {
  id: string;
  floorName: string;
  floorNumber: number;
  devices: FloorDeviceConfig[];
  selectedDeviceToAdd?: string;
}

interface BuildingConfig {
  id: string;
  code?: string;
  buildingName: string;
  address?: string;
  latitude: string;
  longitude: string;
  floors: FloorConfig[];
  expanded: boolean;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

const DEFAULT_DEVICE_LIST_URL = "https://ams.facechk.com/api/public/device/list";

// ─── Small reusable field ─────────────────────────────────────────────────────

function Field({
  label,
  value,
  onChange,
  placeholder = "",
  type = "text",
  disabled = false,
  monospace = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  disabled?: boolean;
  monospace?: boolean;
}) {
  const { theme } = useTheme();

  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 500, color: theme.colors.textSecondary }}>
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        style={{
          border: `1px solid ${theme.colors.border}`,
          borderRadius: theme.radius.sm ?? 8,
          padding: "9px 12px",
          background: theme.colors.surface,
          color: theme.colors.textPrimary,
          fontFamily: monospace ? "monospace" : theme.typography?.fontFamily ?? "inherit",
          fontSize: 13,
          outline: "none",
          opacity: disabled ? 0.6 : 1,
          width: "100%",
          boxSizing: "border-box",
          transition: "border-color 0.15s ease",
        }}
      />
    </label>
  );
}

// ─── Section card ─────────────────────────────────────────────────────────────

function SectionCard({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";

  return (
    <div
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md ?? 12,
        background: theme.colors.surfaceAlt,
        padding: 20,
        display: "grid",
        gap: 16,
        boxShadow: isDark
          ? "0 4px 20px -2px rgba(0, 0, 0, 0.4)"
          : "0 2px 10px -2px rgba(0, 0, 0, 0.05)",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        {icon && (
          <span
            style={{
              marginTop: 2,
              color: theme.colors.primary,
            }}
          >
            {icon}
          </span>
        )}
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, color: theme.colors.textPrimary }}>
            {title}
          </div>
          {subtitle && (
            <div style={{ fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

// ─── Buttons ──────────────────────────────────────────────────────────────────

function PrimaryBtn({
  onClick,
  disabled,
  loading,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  children: React.ReactNode;
}) {
  const { theme } = useTheme();

  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: "9px 18px",
        borderRadius: theme.radius.sm ?? 8,
        border: "none",
        background: disabled || loading ? `${theme.colors.primary}88` : theme.colors.primary,
        color: "#ffffff",
        fontWeight: 600,
        fontSize: 13,
        cursor: disabled || loading ? "not-allowed" : "pointer",
        fontFamily: theme.typography?.fontFamily ?? "inherit",
        transition: "all 0.15s ease",
      }}
    >
      {loading && (
        <Loader2
          size={14}
          style={{ animation: "spin 1s linear infinite" }}
        />
      )}
      {children}
    </button>
  );
}

function GhostBtn({
  onClick,
  children,
  danger,
}: {
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";

  return (
    <button
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "7px 12px",
        borderRadius: theme.radius.sm ?? 8,
        border: `1px solid ${
          danger
            ? isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5"
            : theme.colors.border
        }`,
        background: danger
          ? isDark ? "rgba(239, 68, 68, 0.12)" : "#fee2e2"
          : theme.colors.surface,
        color: danger ? (isDark ? "#ef4444" : "#dc2626") : theme.colors.textPrimary,
        fontWeight: 500,
        fontSize: 12,
        cursor: "pointer",
        fontFamily: theme.typography?.fontFamily ?? "inherit",
        transition: "all 0.15s ease",
      }}
    >
      {children}
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function AccessControlManagementPage() {
  const { theme, mode } = useTheme();
  const isDark = mode === "dark";

  // ── Step 1: Token Management & Device Connection ─────────────────────────────
  const [deviceListUrl, setDeviceListUrl] = useState(DEFAULT_DEVICE_LIST_URL);
  const [bearerToken, setBearerToken] = useState("");
  const [tokenSaved, setTokenSaved] = useState(false);

  const [fetchLoading, setFetchLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [devices, setDevices] = useState<FaceChkDevice[]>([]);
  const [hasFetched, setHasFetched] = useState(false);

  // Load token from storage on page load
  useEffect(() => {
    const savedToken = localStorage.getItem("facechk_api_token");
    if (savedToken) {
      setBearerToken(savedToken);
      setTokenSaved(true);
    }
  }, []);

  const handleSaveToken = (val: string) => {
    setBearerToken(val);
    const cleaned = val.trim();
    if (cleaned) {
      localStorage.setItem("facechk_api_token", cleaned);
      setTokenSaved(true);
    } else {
      localStorage.removeItem("facechk_api_token");
      setTokenSaved(false);
    }
  };

  const handleClearToken = () => {
    setBearerToken("");
    localStorage.removeItem("facechk_api_token");
    setTokenSaved(false);
  };

  const handleFetchDevices = async () => {
    if (!deviceListUrl.trim()) {
      setFetchError("Please enter the FaceChk device list API URL.");
      return;
    }
    const tokenToUse = bearerToken.trim() || localStorage.getItem("facechk_api_token") || "";
    if (!tokenToUse) {
      setFetchError("Please enter the FaceChk bearer token.");
      return;
    }
    setFetchLoading(true);
    setFetchError(null);
    setDevices([]);
    try {
      const body: Record<string, string> = {
        office_name: "",
        device_name: "",
      };
      const cleanToken = tokenToUse.replace(/^bearer\s+/i, "").trim();
      const resp = await fetch(deviceListUrl.trim(), {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          Authorization: `bearer ${cleanToken}`,
        },
        body: JSON.stringify(body),
      });
      const json = await resp.json();

      if (!resp.ok || json?.status === false) {
        throw new Error(
          json?.message ?? `HTTP ${resp.status}: request failed`
        );
      }

      const data: FaceChkDevice[] = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
        ? json
        : [];

      setDevices(data);
      setHasFetched(true);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Failed to fetch devices");
    } finally {
      setFetchLoading(false);
    }
  };

  // ── Step 2: building config ──────────────────────────────────────────────────
  const [buildings, setBuildings] = useState<BuildingConfig[]>([]);
  const [availableDoors, setAvailableDoors] = useState<AccessDoorRecord[]>([]);
  const [saveLoading, setSaveLoading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    fetchDoors()
      .then((doors) => setAvailableDoors(doors || []))
      .catch((err) => console.warn("Could not load doors:", err));
  }, []);

  const allSelectableDevices = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    const seen = new Set<string>();

    availableDoors.forEach((d) => {
      const devName = (d as any).facechk_device_name || (d as any).facechkDeviceName || d.name;
const nameStr = String(devName || d.name || d.id || "");
      if (!seen.has(nameStr)) {
        seen.add(nameStr);
        list.push({ id: nameStr, name: nameStr });
      }
    });

    devices.forEach((d) => {
      const name = String(d.device_name);
      if (!seen.has(name)) {
        seen.add(name);
        list.push({ id: name, name });
      }
    });

    return list;
  }, [availableDoors, devices]);

 useEffect(() => {
  Promise.all([
    fetchBuildings().catch(() => []),
    fetchBuildingsWithDevices().catch(() => ({ buildings: [] })),
  ])
    .then(([rawBlds, withDevsRes]) => {
      const devMap = new Map<string, any>();

      (withDevsRes?.buildings || []).forEach((b: any) => {
        if (b.id) devMap.set(b.id, b);
        if (b.name) devMap.set(b.name, b);
      });

      if (rawBlds && rawBlds.length > 0) {
        setBuildings(
          rawBlds.map((b: any, idx: number) => {
            const withDev = devMap.get(b.id) || devMap.get(b.name);

            const floors =
              withDev?.floors && withDev.floors.length > 0
                ? withDev.floors.map((wf: any, fIdx: number) => ({
                    id: wf.id || `floor-${fIdx}`,
                    floorName:
                      wf.floor_name ||
                      wf.floorName ||
                      `Floor ${fIdx + 1}`,
                    floorNumber: Number(
                      wf.floor_number ?? wf.position ?? fIdx
                    ),
                    devices: (wf.devices || []).map((d: any) => ({
                      deviceId: d.name || d.id,
                      name: d.name || d.id,
                    })),
                  }))
                : Array.isArray(b.floors) && b.floors.length > 0
                ? b.floors.map((f: any, fIdx: number) => ({
                    id: f.id || `floor-${fIdx}`,
                    floorName:
                      f.floor_name ||
                      f.floorName ||
                      f.label ||
                      `Floor ${fIdx + 1}`,
                    floorNumber: Number(
                      f.floor_number ?? f.position ?? fIdx
                    ),
                    devices: Array.isArray(f.doors)
                      ? f.doors.map((d: any) => {
                          const code =
                            typeof d === "string"
                              ? d
                              : d.id || d.code || d.name;

                        const match = availableDoors.find((door: any) => {
  const doorCode = String(door.code ?? "");
  const doorId = String(door.id ?? "");

  return doorCode === code || doorId === code;
});

const devName =
  match?.facechkDeviceName ||
  match?.name ||
  code;
                          return {
                            deviceId: devName,
                            name: devName,
                          };
                        })
                      : [],
                  }))
                : [
                    {
                      id: uid(),
                      floorName: "Floor 1",
                      floorNumber: 0,
                      devices: [],
                    },
                  ];

            return {
              id: b.id || `bld-${idx}`,
              code: b.id || `bld-${idx}`,
              buildingName: b.name || `Building ${idx + 1}`,
              address:
                b.site_code ||
                b.address ||
                "",
              latitude:
                b.lat !== undefined && b.lat !== null
                  ? String(b.lat)
                  : "",
              longitude:
                b.lng !== undefined && b.lng !== null
                  ? String(b.lng)
                  : "",
              floors,
              expanded: idx === 0,
            };
          })
        );
      }
    })
    .catch((err) => {
      console.warn("Could not load initial buildings:", err);
    });
}, [availableDoors]);

  const addBuilding = () =>
    setBuildings((prev) => [
      ...prev,
      {
        id: uid(),
        buildingName: "",
        address: "",
        latitude: "",
        longitude: "",
        floors: [{ id: uid(), floorName: "Floor 1", floorNumber: 0, devices: [] }],
        expanded: true,
      },
    ]);

  const removeBuilding = async (id: string) => {
    setBuildings((prev) => prev.filter((b) => b.id !== id));
    try {
      await deleteBuildingConfig(id);
    } catch {
      // If id was a local client id before saving, ignore 404
    }
  };

  const updateBuilding = <K extends keyof BuildingConfig>(
    id: string,
    key: K,
    value: BuildingConfig[K]
  ) =>
    setBuildings((prev) =>
      prev.map((b) => (b.id === id ? { ...b, [key]: value } : b))
    );

  const toggleExpanded = (id: string) =>
    updateBuilding(id, "expanded", !buildings.find((b) => b.id === id)?.expanded);

  const addFloor = (buildingId: string) =>
    setBuildings((prev) =>
      prev.map((b) => {
        if (b.id !== buildingId) return b;
        const nextNum = b.floors.length;
        return {
          ...b,
          floors: [
            ...b.floors,
            {
              id: uid(),
              floorName: `Floor ${nextNum + 1}`,
              floorNumber: nextNum,
              devices: [],
              selectedDeviceToAdd: "",
            },
          ],
        };
      })
    );

  const removeFloor = (buildingId: string, floorId: string) =>
    setBuildings((prev) =>
      prev.map((b) =>
        b.id === buildingId
          ? { ...b, floors: b.floors.filter((f) => f.id !== floorId) }
          : b
      )
    );

  const updateFloorName = (buildingId: string, floorId: string, floorName: string) =>
    setBuildings((prev) =>
      prev.map((b) =>
        b.id === buildingId
          ? {
              ...b,
              floors: b.floors.map((f) =>
                f.id === floorId ? { ...f, floorName } : f
              ),
            }
          : b
      )
    );

  const updateFloorNumber = (buildingId: string, floorId: string, floorNumber: number) =>
    setBuildings((prev) =>
      prev.map((b) =>
        b.id === buildingId
          ? {
              ...b,
              floors: b.floors.map((f) =>
                f.id === floorId ? { ...f, floorNumber } : f
              ),
            }
          : b
      )
    );

  const setFloorDeviceSelection = (buildingId: string, floorId: string, selectedDeviceToAdd: string) =>
    setBuildings((prev) =>
      prev.map((b) =>
        b.id === buildingId
          ? {
              ...b,
              floors: b.floors.map((f) =>
                f.id === floorId ? { ...f, selectedDeviceToAdd } : f
              ),
            }
          : b
      )
    );

  const addDeviceToFloor = (buildingId: string, floorId: string) =>
    setBuildings((prev) =>
      prev.map((b) => {
        if (b.id !== buildingId) return b;
        return {
          ...b,
          floors: b.floors.map((f) => {
            if (f.id !== floorId || !f.selectedDeviceToAdd) return f;
            const devId = f.selectedDeviceToAdd;
            if (f.devices.some((d) => String(d.deviceId) === String(devId) || String(d.name) === String(devId))) {
              return f;
            }
            const matchingDoor = allSelectableDevices.find((d) => String(d.id) === String(devId) || String(d.name) === String(devId));
            const devName = matchingDoor?.name || devId;
            return {
              ...f,
              devices: [...f.devices, { deviceId: devName, name: devName }],
              selectedDeviceToAdd: "",
            };
          }),
        };
      })
    );

  const removeDeviceFromFloor = (buildingId: string, floorId: string, deviceId: string) =>
    setBuildings((prev) =>
      prev.map((b) =>
        b.id === buildingId
          ? {
              ...b,
              floors: b.floors.map((f) =>
                f.id === floorId
                  ? {
                      ...f,
                      devices: f.devices.filter((d) => String(d.deviceId) !== String(deviceId) && String(d.name) !== String(deviceId)),
                    }
                  : f
              ),
            }
          : b
      )
    );

  // ─── Render ──────────────────────────────────────────────────────────────────

  return (
    <>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <div style={{ fontSize: 20, fontWeight: 700, color: theme.colors.textPrimary, marginBottom: 18, letterSpacing: "-0.02em" }}>
        Access Control Configuration
      </div>

      <div style={{ display: "grid", gap: 20 }}>
        {/* ── Step 1: Token Management & Device Connection ───────────────── */}
        <SectionCard
          title="Step 1 — FaceChk API Token & Device Connection"
          subtitle="Configure your FaceChk bearer token once; it is automatically stored in browser storage and reused across all operations."
          icon={<ShieldCheck size={18} />}
        >
          {/* Token Status Badge */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary }}>TOKEN STATUS:</span>
              {tokenSaved ? (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "3px 10px",
                    borderRadius: 12,
                    backgroundColor: isDark ? "rgba(16, 185, 129, 0.15)" : "#dcfce7",
                    color: isDark ? "#10B981" : "#16a34a",
                    border: `1px solid ${isDark ? "rgba(16, 185, 129, 0.3)" : "#86efac"}`,
                  }}
                >
                  <CheckCircle2 size={13} /> Token Saved ✓
                </span>
              ) : (
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    padding: "3px 10px",
                    borderRadius: 12,
                    backgroundColor: isDark ? "rgba(239, 68, 68, 0.15)" : "#fee2e2",
                    color: isDark ? "#EF4444" : "#dc2626",
                    border: `1px solid ${isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5"}`,
                  }}
                >
                  <XCircle size={13} /> No Token Set
                </span>
              )}
            </div>

            {bearerToken && (
              <button
                type="button"
                onClick={handleClearToken}
                style={{
                  background: "transparent",
                  border: `1px solid ${isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5"}`,
                  borderRadius: 6,
                  color: isDark ? "#EF4444" : "#dc2626",
                  fontSize: 11,
                  fontWeight: 500,
                  padding: "4px 10px",
                  cursor: "pointer",
                }}
              >
                Clear Token
              </button>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, 1fr)",
              gap: 14,
            }}
          >
            <Field
              label="FaceChk Device List API URL *"
              value={deviceListUrl}
              onChange={setDeviceListUrl}
              placeholder={DEFAULT_DEVICE_LIST_URL}
              monospace
            />
            <Field
              label="FaceChk API Bearer Token *"
              value={bearerToken}
              onChange={handleSaveToken}
              placeholder="Paste your FaceChk API token (auto-saved)"
              type="password"
              monospace
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <PrimaryBtn
              onClick={handleFetchDevices}
              loading={fetchLoading}
              disabled={fetchLoading}
            >
              {fetchLoading ? "Fetching…" : "Fetch Device List"}
            </PrimaryBtn>
            {hasFetched && !fetchLoading && (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: 13,
                  color: devices.length > 0 ? (isDark ? "#10B981" : "#16a34a") : theme.colors.textSecondary,
                }}
              >
                {devices.length > 0 ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <XCircle size={14} />
                )}
                {devices.length > 0
                  ? `${devices.length} device(s) fetched from FaceChk`
                  : "No devices returned"}
              </span>
            )}
          </div>

          {fetchError && (
            <div
              style={{
                background: isDark ? "rgba(239, 68, 68, 0.08)" : "#fee2e2",
                border: `1px solid ${isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5"}`,
                borderRadius: 8,
                padding: "10px 14px",
                color: isDark ? "#EF4444" : "#dc2626",
                fontSize: 13,
              }}
            >
              {fetchError}
            </div>
          )}

          {/* Device List Table */}
          {hasFetched && !fetchLoading && (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 13,
                }}
              >
                <thead>
                  <tr
                    style={{
                      borderBottom: `1px solid ${theme.colors.border}`,
                      textAlign: "left",
                    }}
                  >
                    <th style={{ padding: "8px 10px", color: theme.colors.textSecondary, fontWeight: 600 }}>
                      Device Name
                    </th>
                    <th style={{ padding: "8px 10px", color: theme.colors.textSecondary, fontWeight: 600 }}>
                      Office
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {devices.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        style={{
                          padding: "18px 10px",
                          color: theme.colors.textSecondary,
                          textAlign: "center",
                        }}
                      >
                        No devices found. Check your token and try again.
                      </td>
                    </tr>
                  ) : (
                    devices.map((dev, idx) => (
                      <tr
                        key={idx}
                        style={{
                          borderBottom: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        <td style={{ padding: "9px 10px", color: theme.colors.textPrimary }}>
                          {String(dev.device_name ?? "—")}
                        </td>
                        <td style={{ padding: "9px 10px", color: theme.colors.textSecondary }}>
                          {String(dev.office_name ?? "—")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* ── Step 2: Building Config & Floor Device Assignment ───────────── */}
        <SectionCard
          title="Step 2 — Building & Floor Configuration"
          subtitle="Define buildings with coordinates, and assign devices strictly within floor contexts."
          icon={<Building2 size={18} />}
        >
          {buildings.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "28px 0",
                color: theme.colors.textSecondary,
                fontSize: 13,
              }}
            >
              No buildings configured yet. Click "Add Building" to begin.
            </div>
          )}

          <div style={{ display: "grid", gap: 14 }}>
            {buildings.map((bld, bldIdx) => (
              <div
                key={bld.id}
                style={{
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.md ?? 10,
                  overflow: "hidden",
                }}
              >
                {/* Building Header */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "12px 16px",
                    background: theme.colors.surface,
                    cursor: "pointer",
                    borderBottom: bld.expanded ? `1px solid ${theme.colors.border}` : "none",
                  }}
                  onClick={() => toggleExpanded(bld.id)}
                >
                  <Building2 size={16} color={theme.colors.primary} />
                  <span style={{ fontWeight: 600, fontSize: 14, color: theme.colors.textPrimary, flex: 1 }}>
                    {bld.buildingName || `Building ${bldIdx + 1}`}
                    {bld.latitude && bld.longitude
                      ? ` (${parseFloat(bld.latitude).toFixed(4)}, ${parseFloat(bld.longitude).toFixed(4)})`
                      : ""}
                    <span style={{ fontWeight: 400, color: theme.colors.textSecondary, marginLeft: 8 }}>
                      • {bld.floors.length} {bld.floors.length === 1 ? "Floor" : "Floors"} (
                      {bld.floors.reduce((acc, f) => acc + f.devices.length, 0)} devices)
                    </span>
                  </span>
                  <GhostBtn danger onClick={() => removeBuilding(bld.id)}>
                    <Trash2 size={13} /> Remove Building
                  </GhostBtn>
                  {bld.expanded ? <ChevronUp size={15} color={theme.colors.textSecondary} /> : <ChevronDown size={15} color={theme.colors.textSecondary} />}
                </div>

                {/* Building Body */}
                {bld.expanded && (
                  <div style={{ padding: 16, display: "grid", gap: 16, backgroundColor: theme.colors.surfaceAlt }}>
                    {/* Building Name & Address */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 14,
                      }}
                    >
                      <Field
                        label="Building / Site Name *"
                        value={bld.buildingName}
                        onChange={(v) => updateBuilding(bld.id, "buildingName", v)}
                        placeholder="e.g. Dynasoft Main Building"
                      />
                      <Field
                        label="Address / Location"
                        value={bld.address || ""}
                        onChange={(v) => updateBuilding(bld.id, "address", v)}
                        placeholder="e.g. Sector 44, Gurgaon"
                      />
                    </div>

                    {/* Lat / Lng */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 14,
                      }}
                    >
                      <Field
                        label="Latitude *"
                        value={bld.latitude}
                        onChange={(v) => updateBuilding(bld.id, "latitude", v)}
                        placeholder="e.g. 28.4646"
                        type="number"
                      />
                      <Field
                        label="Longitude *"
                        value={bld.longitude}
                        onChange={(v) => updateBuilding(bld.id, "longitude", v)}
                        placeholder="e.g. 77.0784"
                        type="number"
                      />
                    </div>

                    {/* ── Floors & Devices (ONLY PER-FLOOR ASSIGNMENT) ───────── */}
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: 12,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: theme.colors.textPrimary,
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <Layers size={16} color={theme.colors.primary} /> Floors & Devices
                        </span>
                        <GhostBtn onClick={() => addFloor(bld.id)}>
                          <Plus size={13} /> + Add Floor
                        </GhostBtn>
                      </div>

                      {bld.floors.length === 0 ? (
                        <div style={{ fontSize: 13, color: theme.colors.textSecondary, fontStyle: "italic", padding: "12px 0" }}>
                          No floors configured. Click "+ Add Floor" to begin.
                        </div>
                      ) : (
                        <div style={{ display: "grid", gap: 14 }}>
                          {bld.floors.map((floor, floorIdx) => (
                            <div
                              key={floor.id}
                              style={{
                                border: `1px solid ${theme.colors.border}`,
                                borderRadius: theme.radius.sm ?? 8,
                                padding: 14,
                                background: theme.colors.surface,
                                display: "grid",
                                gap: 12,
                              }}
                            >
                              {/* Floor Inputs Row */}
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 140px auto", gap: 12, alignItems: "flex-end" }}>
                                <div>
                                  <label style={{ fontSize: 12, fontWeight: 500, color: theme.colors.textSecondary, display: "block", marginBottom: 5 }}>
                                    Floor Name *
                                  </label>
                                  <input
                                    type="text"
                                    value={floor.floorName}
                                    onChange={(e) => updateFloorName(bld.id, floor.id, e.target.value)}
                                    placeholder={`e.g. ${floorIdx === 0 ? "Floor 1" : `Floor ${floorIdx + 1}`}`}
                                    style={{
                                      border: `1px solid ${theme.colors.border}`,
                                      borderRadius: theme.radius.sm ?? 6,
                                      padding: "8px 12px",
                                      background: theme.colors.surfaceAlt,
                                      color: theme.colors.textPrimary,
                                      fontSize: 13,
                                      width: "100%",
                                      boxSizing: "border-box",
                                      fontFamily: theme.typography?.fontFamily ?? "inherit",
                                      outline: "none",
                                    }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: 12, fontWeight: 500, color: theme.colors.textSecondary, display: "block", marginBottom: 5 }}>
                                    Floor Number *
                                  </label>
                                  <input
                                    type="number"
                                    value={floor.floorNumber}
                                    onChange={(e) => updateFloorNumber(bld.id, floor.id, parseInt(e.target.value) || 0)}
                                    placeholder="0"
                                    style={{
                                      border: `1px solid ${theme.colors.border}`,
                                      borderRadius: theme.radius.sm ?? 6,
                                      padding: "8px 12px",
                                      background: theme.colors.surfaceAlt,
                                      color: theme.colors.textPrimary,
                                      fontSize: 13,
                                      width: "100%",
                                      boxSizing: "border-box",
                                      fontFamily: theme.typography?.fontFamily ?? "inherit",
                                      outline: "none",
                                    }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeFloor(bld.id, floor.id)}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 5,
                                    padding: "8px 12px",
                                    borderRadius: theme.radius.sm ?? 6,
                                    border: `1px solid ${isDark ? "rgba(239, 68, 68, 0.3)" : "#fca5a5"}`,
                                    background: isDark ? "rgba(239, 68, 68, 0.1)" : "#fee2e2",
                                    color: isDark ? "#EF4444" : "#dc2626",
                                    fontSize: 12,
                                    fontWeight: 500,
                                    cursor: "pointer",
                                  }}
                                  title="Remove Floor"
                                >
                                  <Trash2 size={13} /> Remove Floor
                                </button>
                              </div>

                              {/* Sub-section: Devices on this floor */}
                              <div
                                style={{
                                  marginTop: 2,
                                  padding: "10px 12px",
                                  borderRadius: theme.radius.sm ?? 6,
                                  background: isDark ? "rgba(0, 0, 0, 0.25)" : "rgba(0, 0, 0, 0.02)",
                                  border: `1px dashed ${theme.colors.border}`,
                                  display: "grid",
                                  gap: 10,
                                }}
                              >
                                <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textSecondary, display: "flex", alignItems: "center", gap: 5 }}>
                                  <Cpu size={13} /> Devices on this floor
                                </div>

                                {/* Dropdown + Add Device to Floor button */}
                                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                  <select
                                    value={floor.selectedDeviceToAdd || ""}
                                    onChange={(e) => setFloorDeviceSelection(bld.id, floor.id, e.target.value)}
                                    style={{
                                      flex: 1,
                                      border: `1px solid ${theme.colors.border}`,
                                      borderRadius: theme.radius.sm ?? 6,
                                      padding: "7px 10px",
                                      background: theme.colors.surface,
                                      color: floor.selectedDeviceToAdd ? theme.colors.textPrimary : theme.colors.textSecondary,
                                      fontSize: 12,
                                      fontFamily: theme.typography?.fontFamily ?? "inherit",
                                      outline: "none",
                                    }}
                                  >
                                    <option value="">— Select device from available devices —</option>
                                    {allSelectableDevices.map((d, i) => (
                                      <option key={i} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => addDeviceToFloor(bld.id, floor.id)}
                                    disabled={!floor.selectedDeviceToAdd}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 5,
                                      padding: "7px 14px",
                                      borderRadius: theme.radius.sm ?? 6,
                                      border: "none",
                                      background: floor.selectedDeviceToAdd
                                        ? theme.colors.primary
                                        : `${theme.colors.primary}66`,
                                      color: "#FFFFFF",
                                      fontSize: 12,
                                      fontWeight: 500,
                                      cursor: floor.selectedDeviceToAdd ? "pointer" : "not-allowed",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    <Plus size={12} /> + Add Device to Floor
                                  </button>
                                </div>

                                {/* List of added devices with remove buttons */}
                                {floor.devices.length > 0 ? (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                                    {floor.devices.map((d, dIdx) => (
                                      <span
                                        key={dIdx}
                                        style={{
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 6,
                                          padding: "4px 8px",
                                          borderRadius: 6,
                                          background: isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0",
                                          border: `1px solid ${theme.colors.border}`,
                                          fontSize: 12,
                                          color: theme.colors.textPrimary,
                                        }}
                                      >
                                        <Cpu size={12} color={theme.colors.textSecondary} />
                                        <span>{d.name || d.deviceId}</span>
                                        <button
                                          type="button"
                                          onClick={() => removeDeviceFromFloor(bld.id, floor.id, d.deviceId)}
                                          style={{
                                            background: "none",
                                            border: "none",
                                            color: isDark ? "#EF4444" : "#dc2626",
                                            cursor: "pointer",
                                            padding: 0,
                                            display: "flex",
                                            alignItems: "center",
                                          }}
                                          title="Remove device from floor"
                                        >
                                          <X size={12} />
                                        </button>
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <div style={{ fontSize: 11, color: theme.colors.textSecondary, fontStyle: "italic" }}>
                                    No devices assigned to this floor yet.
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div>
            <GhostBtn onClick={addBuilding}>
              <Plus size={13} /> Add Building
            </GhostBtn>
          </div>

          {/* Save summary */}
          {buildings.length > 0 && (
            <div
              style={{
                borderTop: `1px solid ${theme.colors.border}`,
                paddingTop: 16,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <span style={{ fontSize: 13, color: theme.colors.textSecondary }}>
                {buildings.length} building(s) configured,{" "}
                {buildings.reduce((acc, b) => acc + b.floors.length, 0)} floor(s) total,{" "}
                {buildings.reduce((acc, b) => acc + b.floors.reduce((fAcc, f) => fAcc + f.devices.length, 0), 0)} device(s) assigned
              </span>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
                {saveError && (
                  <div style={{ fontSize: 12, color: isDark ? "#EF4444" : "#dc2626", maxWidth: 380, textAlign: "right" }}>
                    {saveError}
                  </div>
                )}
                {saveSuccess && (
                  <div style={{ fontSize: 12, color: isDark ? "#10B981" : "#16a34a", display: "flex", alignItems: "center", gap: 4 }}>
                    <CheckCircle2 size={13} /> Saved to database successfully!
                  </div>
                )}
                <PrimaryBtn
                  loading={saveLoading}
                  disabled={saveLoading}
                  onClick={async () => {
                    setSaveLoading(true);
                    setSaveError(null);
                    setSaveSuccess(false);

                    // 1. Validation: Name, Lat, Lng
                    for (const b of buildings) {
                      if (!b.buildingName.trim()) {
                        setSaveError("All buildings must have a name.");
                        setSaveLoading(false);
                        return;
                      }
                      if (!b.latitude || !b.longitude) {
                        setSaveError(`Building "${b.buildingName}" must have latitude and longitude.`);
                        setSaveLoading(false);
                        return;
                      }
                      // 2. Validation: Require at least one floor
                      if (!b.floors || b.floors.length === 0) {
                        setSaveError(`Building "${b.buildingName}" must have at least one floor configured.`);
                        setSaveLoading(false);
                        return;
                      }
                      // 3. Validation: Floor numbers must be unique within building
                      const floorNums = b.floors.map((f) => Number(f.floorNumber));
                      if (new Set(floorNums).size !== floorNums.length) {
                        setSaveError(`Floor numbers must be unique within building "${b.buildingName}".`);
                        setSaveLoading(false);
                        return;
                      }
                      // 4. Validation: Each floor must have at least one device
                      const emptyFloor = b.floors.find((f) => !f.devices || f.devices.length === 0);
                      if (emptyFloor) {
                        setSaveError(
                          `Floor "${emptyFloor.floorName}" in "${b.buildingName}" must have at least one assigned device.`
                        );
                        setSaveLoading(false);
                        return;
                      }
                    }

                    // Preserve current form state in local snapshot
                    const snapshot = buildings.map((b) => ({ ...b }));

                    try {
                      const updatedBuildings = [];
                      for (let bIdx = 0; bIdx < snapshot.length; bIdx++) {
                        const bld = snapshot[bIdx];
                       const code =
  bld.code ||
  (bld.id.startsWith("bld-") ? bld.id : `bld-${bld.id}`);

const payload: BuildingCreatePayload = {
  code,
                       
                          name: bld.buildingName.trim(),
                          site_code: bld.address?.trim() || undefined,
                          latitude: parseFloat(bld.latitude),
                          longitude: parseFloat(bld.longitude),
                          position: bIdx,
                          floors: bld.floors.map((f, fIdx) => ({
                            id: f.id,
                            code: code ? `${code}-f${f.floorNumber ?? fIdx}` : undefined,
                            label: f.floorName || `Floor ${fIdx + 1}`,
                            floor_name: f.floorName || `Floor ${fIdx + 1}`,
                            floorName: f.floorName || `Floor ${fIdx + 1}`,
                            floor_number: Number(f.floorNumber ?? fIdx),
                            floorNumber: Number(f.floorNumber ?? fIdx),
                            position: Number(f.floorNumber ?? fIdx),
                            devices: f.devices.map((d) => ({
                              deviceId: d.deviceId,
                              name: d.name,
                            })),
                          })),
                        };
                        const savedResult = await saveBuildingConfig(payload);

                        updatedBuildings.push({
                          ...bld,
                          id: savedResult.id || bld.id,
                          code: savedResult.id || bld.code,
                          buildingName: savedResult.name || bld.buildingName,
                        });
                      }
                      setBuildings(updatedBuildings);
                      setSaveSuccess(true);
                    } catch (err) {
                      setSaveError(
                        err instanceof Error
                          ? err.message
                          : "Save failed — check your connection and try again."
                      );
                    } finally {
                      setSaveLoading(false);
                    }
                  }}
                >
                  {saveLoading ? "Saving…" : "Save Building Config"}
                </PrimaryBtn>
              </div>
            </div>
          )}
        </SectionCard>
      </div>
    </>
  );
}
