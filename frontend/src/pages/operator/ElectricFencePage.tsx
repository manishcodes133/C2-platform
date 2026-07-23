import { useEffect, useMemo, useRef, useState } from "react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import Card from "../../components/ui/Card";
import { useTheme } from "../../context/ThemeContext";
import MapView from "../../components/MapView";
import { getAssets } from "../../api/assets";
import {
  getElectricFenceProfiles,
  getElectricFenceStatuses,
  sendElectricFenceCommand,
  getElectricFencePaths,
  type ElectricFencePathRecord,
} from "../../api/electricFences";
import { Maximize2, Minimize2 } from "lucide-react";

// ---- Everything below lives in this ONE file on purpose. No new files, ----
// ---- no new imports beyond what your original working page already used. ----

type FenceDevice = {
  id: string;
  name: string;
  // ip: string;
  lat: number;
  lon: number;
  firmware: "old" | "new";
  online: boolean;
  raw: {
    Mains: 0 | 1;
    Fence: 0 | 1;
    Gd1: 0 | 1;
    Gd2: 0 | 1;
    Intr: 0 | 1;
    Sync: 0 | 1;
    BTV: number;
    Temp: number;
    VRet: number;
    VOut: number;
    SV: number;
    Enc: 0 | 1;
    Lid: 0 | 1;
    Sen1: 0 | 1;
    Sen2: 0 | 1;
    Sen3: 0 | 1;
    Sen4: 0 | 1;
  };
};

// const INITIAL_DEVICES: FenceDevice[] = [
//   { id: "ef-001", name: "Energizer 1", ip: "192.168.10.101", firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 0, Intr: 0, Sync: 1, BTV: 144, Temp: 27 } },
//   { id: "ef-002", name: "Energizer 2", ip: "192.168.10.102", firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 1, Intr: 1, Sync: 1, BTV: 143, Temp: 28 } },
//   { id: "ef-003", name: "Energizer 3", ip: "192.168.10.103", firmware: "old", online: true, raw: { Mains: 1, Fence: 1, Gd1: 1, Gd2: 0, Intr: 0, Sync: 1, BTV: 118, Temp: 29 } },
//   { id: "ef-004", name: "Energizer 4", ip: "192.168.10.104", firmware: "new", online: false, raw: { Mains: 0, Fence: 0, Gd1: 0, Gd2: 0, Intr: 0, Sync: 0, BTV: 92, Temp: 0 } },
// ];
// const INITIAL_DEVICES: FenceDevice[] = [
//   { id: "ef-001", name: "Energizer 1", lat: 37.7749, lon: 122.4194, firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 0, Intr: 0, Sync: 1, BTV: 144, Temp: 27 } },
//   { id: "ef-002", name: "Energizer 2", lat: 37.7849, lon: 122.4294, firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 1, Intr: 1, Sync: 1, BTV: 143, Temp: 28 } },
//   { id: "ef-003", name: "Energizer 3", lat: 37.7949, lon: 122.4394, firmware: "old", online: true, raw: { Mains: 1, Fence: 1, Gd1: 1, Gd2: 0, Intr: 0, Sync: 1, BTV: 118, Temp: 29 } },
//   { id: "ef-004", name: "Energizer 4", lat: 37.8049, lon: 122.4494, firmware: "new", online: false, raw: { Mains: 0, Fence: 0, Gd1: 0, Gd2: 0, Intr: 0, Sync: 0, BTV: 92, Temp: 0 } },
// ];
const INITIAL_DEVICES: FenceDevice[] = [];

// ---- Left: device list ----
function DeviceListPanel({ devices, selectedId, onSelect }: { devices: FenceDevice[]; selectedId: string; onSelect: (id: string) => void }) {
  const { theme } = useTheme();
  return (
    <Card style={{ display: "grid", gap: theme.spacing.sm, height: "100%", overflow: "hidden" }}>
      <div style={{ fontWeight: 700 }}>Fence Devices</div>
      <div style={{ display: "grid", gap: 6, overflowY: "auto" }}>
        {devices.map((device) => {
          const selected = device.id === selectedId;
          const dotColor = !device.online
            ? "#334155"
            : device.raw.Intr === 1
            ? theme.colors.danger
            : device.raw.Fence === 1
            ? theme.colors.success
            : "#64748b";
          return (
            <button
              key={device.id}
              type="button"
              onClick={() => onSelect(device.id)}
              style={{
                textAlign: "left",
                cursor: "pointer",
                border: selected ? `1px solid ${theme.colors.primary}` : `1px solid ${theme.colors.border}`,
                background: selected ? "rgba(17, 193, 202, 0.10)" : theme.colors.surfaceAlt,
                borderRadius: theme.radius.md,
                padding: theme.spacing.sm,
                display: "flex",
                alignItems: "center",
                gap: 10,
                opacity: device.online ? 1 : 0.6,
              }}
            >
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: dotColor, flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{device.name}</div>
                {/* <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{device.ip}</div> */}
                <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{device.lat}, {device.lon}</div>
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// ---- Center: detailed telemetry layout for the selected device ----
function DeviceOverviewPanel({ device }: { device: FenceDevice }) {
  const { theme } = useTheme();

  const renderStatus = (val: 0 | 1, activeLabel: string, inactiveLabel: string, type: "danger" | "success" | "warning" = "success") => {
    let color = theme.colors.textSecondary;
    let bg = "rgba(255,255,255,0.03)";

    if (val === 1) {
      if (type === "danger") {
        color = "#f43f5e";
        bg = "rgba(244, 63, 94, 0.1)";
      } else if (type === "success") {
        color = "#10b981";
        bg = "rgba(16, 185, 129, 0.1)";
      } else {
        color = "#fbbf24";
        bg = "rgba(251, 191, 36, 0.1)";
      }
    }

    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "3px 8px",
          borderRadius: "12px",
          fontSize: "11px",
          fontWeight: 600,
          color,
          background: bg,
          border: `1px solid ${val === 1 ? color : "rgba(255,255,255,0.08)"}`,
        }}
      >
        {val === 1 ? activeLabel : inactiveLabel}
      </span>
    );
  };

  const gridItemStyle = {
    background: "rgba(255,255,255,0.02)",
    border: "1px solid rgba(255,255,255,0.05)",
    borderRadius: theme.radius.sm,
    padding: "8px 12px",
    display: "flex",
    flexDirection: "column" as const,
    justifyContent: "space-between",
    gap: "4px",
  };

  const labelStyle = {
    fontSize: "10px",
    fontWeight: 600,
    color: theme.colors.textSecondary,
    textTransform: "uppercase" as const,
    letterSpacing: "0.5px",
  };

  const valStyle = {
    fontSize: "14px",
    fontWeight: 700,
    color: theme.colors.textPrimary,
  };

  return (
    <Card style={{ display: "grid", gap: theme.spacing.sm, height: "100%", overflow: "hidden", gridTemplateRows: "auto 1fr" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.08)", paddingBottom: 8 }}>
        <div style={{ fontWeight: 700 }}>Telemetry Status: {device.name}</div>
        <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>Firmware: {device.firmware}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px", overflowY: "auto", paddingRight: 4 }}>
        {/* Core System States */}
        <div style={gridItemStyle}>
          <span style={labelStyle}>Mains Power</span>
          {renderStatus(device.raw.Mains, "AC ONLINE", "BATTERY MODE", "success")}
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Fence Status</span>
          {renderStatus(device.raw.Fence, "ARMED (HV)", "DISARMED", "danger")}
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Sync State</span>
          {renderStatus(device.raw.Sync, "SYNCHRONIZED", "UNSYNCED", "success")}
        </div>

        {/* Security Alerts */}
        <div style={gridItemStyle}>
          <span style={labelStyle}>Intrusion</span>
          {renderStatus(device.raw.Intr, "ALARM ALERT", "SECURED", "danger")}
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Enclosure</span>
          {renderStatus(device.raw.Enc, "TAMPER ALERT", "SECURE", "danger")}
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Cabinet Lid</span>
          {renderStatus(device.raw.Lid, "LID OPENED", "CLOSED", "danger")}
        </div>

        {/* Key Metrics */}
        <div style={gridItemStyle}>
          <span style={labelStyle}>Battery Voltage</span>
          <span style={valStyle}>{(device.raw.BTV / 10).toFixed(1)} V</span>
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Temperature</span>
          <span style={valStyle}>{device.raw.Temp} °C</span>
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Sensor Output</span>
          <span style={valStyle}>{device.raw.SV}</span>
        </div>

        {/* Return & Output Voltages */}
        <div style={gridItemStyle}>
          <span style={labelStyle}>Output Volt</span>
          <span style={valStyle}>{(device.raw.VOut / 1000).toFixed(2)} kV</span>
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Return Volt</span>
          <span style={valStyle}>{(device.raw.VRet / 1000).toFixed(2)} kV</span>
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Aux Relays</span>
          <span style={{ fontSize: "12px", fontWeight: 700, display: "flex", gap: 8, marginTop: 2 }}>
            <span style={{ color: device.raw.Gd1 === 1 ? "#10b981" : theme.colors.textSecondary }}>G1: {device.raw.Gd1 === 1 ? "ON" : "OFF"}</span>
            <span style={{ color: device.raw.Gd2 === 1 ? "#10b981" : theme.colors.textSecondary }}>G2: {device.raw.Gd2 === 1 ? "ON" : "OFF"}</span>
          </span>
        </div>

        {/* Zone Sensors (Sen1 - Sen4) */}
        <div style={{ ...gridItemStyle, gridColumn: "span 3" }}>
          <span style={labelStyle}>Perimeter Zone Sensors (Sen1 - Sen4)</span>
          <div style={{ display: "flex", gap: "6px", marginTop: "4px" }}>
            {["Sen1", "Sen2", "Sen3", "Sen4"].map((key, idx) => {
              const val = device.raw[key as keyof typeof device.raw] as 0 | 1;
              return (
                <div
                  key={key}
                  style={{
                    flex: 1,
                    textAlign: "center",
                    padding: "6px 4px",
                    borderRadius: "6px",
                    fontSize: "11px",
                    fontWeight: 700,
                    border: `1px solid ${val === 1 ? "#f43f5e" : "rgba(255,255,255,0.08)"}`,
                    background: val === 1 ? "rgba(244, 63, 94, 0.1)" : "rgba(255,255,255,0.02)",
                    color: val === 1 ? "#f43f5e" : theme.colors.textSecondary,
                  }}
                >
                  Zone {idx + 1}: {val === 1 ? "ALERT" : "OK"}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
}

// ---- Right: controls for the selected device ----
function DeviceActionsPanel({
  device,
  onToggleFence,
  onAckAlarm,
  onToggleGadget1,
  onToggleGadget2,
}: {
  device: FenceDevice;
  onToggleFence: (id: string) => void;
  onAckAlarm: (id: string) => void;
  onToggleGadget1: (id: string) => void;
  onToggleGadget2: (id: string) => void;
}) {
  const { theme } = useTheme();
  const offline = !device.online;
  const alarmActive = device.raw.Intr === 1;
  const gadget2Ok = device.firmware === "new";

  const btn = (label: string, disabled: boolean, onClick: () => void) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md,
        background: theme.colors.surfaceAlt,
        color: disabled ? theme.colors.textSecondary : theme.colors.textPrimary,
        padding: `${theme.spacing.sm} ${theme.spacing.md}`,
        cursor: disabled ? "not-allowed" : "pointer",
        fontWeight: 600,
        fontSize: 13,
        opacity: disabled ? 0.55 : 1,
        textAlign: "left",
        width: "100%",
      }}
    >
      {label}
    </button>
  );

  return (
    <Card style={{ display: "grid", gap: theme.spacing.md, height: "100%" }}>
      <div>
        <div style={{ fontWeight: 700 }}>{device.name}</div>
        {/* <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{device.ip} · {device.firmware} firmware</div> */}
        <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{device.lat}, {device.lon} · {device.firmware} firmware</div>
      </div>
      <div style={{ display: "grid", gap: 8 }}>
        {btn(device.raw.Fence === 1 ? "Turn Fence OFF" : "Turn Fence ON", offline, () => onToggleFence(device.id))}
        {btn(alarmActive ? "Acknowledge Alarm" : "No Active Alarm", offline || !alarmActive, () => onAckAlarm(device.id))}
        {btn(device.raw.Gd1 === 1 ? "Gadget-1: Turn OFF" : "Gadget-1: Turn ON", offline, () => onToggleGadget1(device.id))}
        {btn(gadget2Ok ? (device.raw.Gd2 === 1 ? "Gadget-2: Turn OFF" : "Gadget-2: Turn ON") : "Gadget-2: Not available (old firmware)", offline || !gadget2Ok, () => onToggleGadget2(device.id))}
      </div>
    </Card>
  );
}

export default function ElectricFencePage() {
  const { theme } = useTheme();
  const [devices, setDevices] = useState<FenceDevice[]>(INITIAL_DEVICES);
  const [selectedId, setSelectedId] = useState(INITIAL_DEVICES[0]?.id ?? "");
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [blinkingDeviceId, setBlinkingDeviceId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const [fencePathsByAssetId, setFencePathsByAssetId] = useState<Record<string, ElectricFencePathRecord>>({});

  const selectedDevice = useMemo(() => devices.find((d) => d.id === selectedId) ?? devices[0], [devices, selectedId]);

  const focusLocation = useMemo(() => {
    if (!selectedDevice || !selectedDevice.lat || !selectedDevice.lon) return null;
    return { lat: selectedDevice.lat, lng: selectedDevice.lon, zoom: 16 };
  }, [selectedDevice]);

  useEffect(() => {
    loadRealDevices();
    loadFencePaths();
    const interval = setInterval(loadRealDevices, 5000);
    return () => clearInterval(interval);
  }, []);

  const loadFencePaths = async () => {
    try {
      const res = await getElectricFencePaths();
      const byAssetId: Record<string, ElectricFencePathRecord> = {};
      res.data.forEach((p) => {
        byAssetId[p.asset_id] = p;
      });
      setFencePathsByAssetId(byAssetId);
    } catch {
      // fence path fetch fail ho toh bas paths na dikhe, baaki page kaam karta rahe
    }
  };

  const loadRealDevices = async () => {
    try {
      const [assetsRes, profilesRes, statusRes] = await Promise.all([
        getAssets(),
        getElectricFenceProfiles(),
        getElectricFenceStatuses(),
      ]);
      const fenceAssets = assetsRes.data.filter((a: any) => a.type === "ELECTRIC_FENCE");
      const profileByAsset = Object.fromEntries(profilesRes.data.map((p: any) => [p.asset_id, p]));
      const statusByAsset = Object.fromEntries(statusRes.data.map((s: any) => [s.asset_id, s]));

      const realDevices: FenceDevice[] = fenceAssets.map((a: any) => {
        const profile = profileByAsset[a.id];
        const status = statusByAsset[a.id];
        return {
          id: a.id,
          name: a.name,
          lat: a.latitude ?? 0,
          lon: a.longitude ?? 0,
          firmware: (profile?.firmware_version as "old" | "new") ?? "new",
          online: !!status,
          raw: {
            Mains: (status?.mains as 0 | 1) ?? 0,
            Fence: (status?.fence as 0 | 1) ?? 0,
            Gd1: (status?.gd1 as 0 | 1) ?? 0,
            Gd2: (status?.gd2 as 0 | 1) ?? 0,
            Intr: (status?.intr as 0 | 1) ?? 0,
            Sync: (status?.sync as 0 | 1) ?? 0,
            BTV: status?.btv ?? 0,
            Temp: status?.temp ?? 0,
            VRet: status?.vret ?? 0,
            VOut: status?.vout ?? 0,
            SV: status?.sv ?? 0,
            Enc: (status?.enc as 0 | 1) ?? 0,
            Lid: (status?.lid as 0 | 1) ?? 0,
            Sen1: (status?.sen1 as 0 | 1) ?? 0,
            Sen2: (status?.sen2 as 0 | 1) ?? 0,
            Sen3: (status?.sen3 as 0 | 1) ?? 0,
            Sen4: (status?.sen4 as 0 | 1) ?? 0,
          },
        };
      });

      setDevices((prev) => {
        const dummyOnly = prev.filter((d) => INITIAL_DEVICES.some((x) => x.id === d.id));
        return [...dummyOnly, ...realDevices];
      });

      if (realDevices.length > 0) {
        setSelectedId((prevId) => {
          if (!prevId || !realDevices.some((d) => d.id === prevId)) {
            return realDevices[0].id;
          }
          return prevId;
        });
      }
    } catch {
      // fetch fail ho toh dummy jaisa hai waisa rehne do
    }
  };

  const updateRaw = (id: string, patch: Partial<FenceDevice["raw"]>) => {
    setDevices((prev) => prev.map((d) => (d.id === id ? { ...d, raw: { ...d.raw, ...patch } } : d)));
  };

  const isDummy = (id: string) => INITIAL_DEVICES.some((d) => d.id === id);

  const handleToggleFence = async (id: string) => {
    if (isDummy(id)) {
      const d = devices.find((x) => x.id === id);
      if (d) updateRaw(id, { Fence: d.raw.Fence === 1 ? 0 : 1 });
      return;
    }
    await sendElectricFenceCommand(id, "fence");
    await loadRealDevices();
  };

  const handleAckAlarm = async (id: string) => {
    const d = devices.find((x) => x.id === id);
    if (d) {
      setNotification(`Device "${d.name}" alarm acknowledged.`);
      setBlinkingDeviceId(id);

      // Auto clear blinking and notification after 5 seconds
      setTimeout(() => {
        setBlinkingDeviceId(null);
      }, 5000);

      setTimeout(() => {
        setNotification(null);
      }, 6000);
    }

    if (isDummy(id)) {
      updateRaw(id, { Intr: 0 });
      return;
    }
    await sendElectricFenceCommand(id, "ack");
    await loadRealDevices();
  };

  const handleToggleGadget1 = async (id: string) => {
    if (isDummy(id)) {
      const d = devices.find((x) => x.id === id);
      if (d) updateRaw(id, { Gd1: d.raw.Gd1 === 1 ? 0 : 1 });
      return;
    }
    await sendElectricFenceCommand(id, "gd1");
    await loadRealDevices();
  };

  const handleToggleGadget2 = async (id: string) => {
    if (isDummy(id)) {
      const d = devices.find((x) => x.id === id);
      if (d) updateRaw(id, { Gd2: d.raw.Gd2 === 1 ? 0 : 1 });
      return;
    }
    await sendElectricFenceCommand(id, "gd2");
    await loadRealDevices();
  };
  const fenceAssets = useMemo(() => devices.map((d) => ({ id: d.id, name: d.name, type: "FENCE", status: d.online ? "online" : "offline", latitude: d.lat, longitude: d.lon })), [devices]);

  const fenceMapPaths = useMemo(() => {
    return devices
      .map((d) => {
        const record = fencePathsByAssetId[d.id];
        if (!record || !record.ordered_points || record.ordered_points.length < 2) return null;

        const state: "armed" | "disarmed" | "alarm" | "offline" = !d.online
          ? "offline"
          : d.raw.Intr === 1
          ? "alarm"
          : d.raw.Fence === 1
          ? "armed"
          : "disarmed";

        return {
          assetId: d.id,
          positions: record.ordered_points.map((p) => [p.lat, p.lon] as [number, number]),
          state,
        };
      })
      .filter((x): x is { assetId: string; positions: [number, number][]; state: "armed" | "disarmed" | "alarm" | "offline" } => x !== null);
  }, [devices, fencePathsByAssetId]);

  return (
    <AppLayout>
      <PageContainer title="Electric Fence">
        <div style={{ display: "grid", gap: theme.spacing.lg }}>
          <div>
            <h2 style={{ margin: 0 }}>Electric Fence</h2>
            <div style={{ color: theme.colors.textSecondary, marginTop: 6 }}>Select a device to view its live XML status and issue controls.</div>
          </div>

          <Card style={{ padding: 0, overflow: "hidden", position: "relative" }}>
            <button
              type="button"
              onClick={() => setIsMapExpanded(!isMapExpanded)}
              title={isMapExpanded ? "Collapse Map" : "Expand Map"}
              style={{
                position: "absolute",
                top: 16,
                right: 52,
                zIndex: 1000,
                background: theme.colors.surface,
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                borderRadius: "8px",
                width: 28,
                height: 28,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                transition: "background 0.2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = theme.colors.surfaceAlt;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = theme.colors.surface;
              }}
            >
              {isMapExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
            <MapView
              assets={fenceAssets}
              selectedAssetId={selectedDevice?.id}
              focusLocation={focusLocation}
              blinkingAssetId={blinkingDeviceId}
              fencePaths={fenceMapPaths}
              mapHeight={isMapExpanded ? "500px" : "240px"}
              initialShowAlerts={false}
              initialShowSignals={false}
            />
          </Card>

          {devices.length === 0 ? (
            <Card style={{ padding: theme.spacing.xl, textAlign: "center", display: "grid", gap: theme.spacing.md, justifyItems: "center" }}>
              <div style={{ fontSize: 48, opacity: 0.3 }}>⚡</div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>No Electric Fence Devices Configured</div>
              <div style={{ color: theme.colors.textSecondary, maxWidth: 400, fontSize: 13, lineHeight: "20px" }}>
                There are no active fence profiles in the system. Go to Asset Management to add a profile for an electric fence.
              </div>
            </Card>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "220px 1fr 280px", gap: theme.spacing.lg, alignItems: "start" }}>
              <div style={{ height: 420 }}>
                <DeviceListPanel devices={devices} selectedId={selectedDevice?.id ?? ""} onSelect={setSelectedId} />
              </div>
              <div style={{ height: 420 }}>
                <DeviceOverviewPanel device={selectedDevice} />
              </div>
              <div style={{ height: 420 }}>
                <DeviceActionsPanel
                  device={selectedDevice}
                  onToggleFence={handleToggleFence}
                  onAckAlarm={handleAckAlarm}
                  onToggleGadget1={handleToggleGadget1}
                  onToggleGadget2={handleToggleGadget2}
                />
              </div>
            </div>
          )}
          
          {notification && (
            <div
              style={{
                position: "fixed",
                bottom: 24,
                right: 24,
                zIndex: 2000,
                background: "rgba(16, 185, 129, 0.95)",
                backdropFilter: "blur(8px)",
                border: "1px solid rgba(52, 211, 153, 0.4)",
                color: "#ffffff",
                padding: "12px 24px",
                borderRadius: theme.radius.md,
                boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.3)",
                fontWeight: 600,
                fontSize: 14,
                display: "flex",
                alignItems: "center",
                gap: 10,
                animation: "slideIn 0.3s ease-out"
              }}
            >
              <style>{`
                @keyframes slideIn {
                  from { transform: translateY(20px); opacity: 0; }
                  to { transform: translateY(0); opacity: 1; }
                }
              `}</style>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#ffffff", display: "inline-block" }} />
              {notification}
            </div>
          )}
        </div>
      </PageContainer>
    </AppLayout>
  );
}