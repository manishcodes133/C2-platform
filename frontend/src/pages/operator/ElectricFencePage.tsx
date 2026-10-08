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

type FenceCommandAction = "fence" | "ack" | "gd1" | "gd2";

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
function DeviceListPanel({
  devices,
  selectedId,
  onSelect,
  onShowAll,
}: {
  devices: FenceDevice[];
  selectedId: string;
  onSelect: (id: string) => void;
  onShowAll?: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card style={{ display: "grid", gap: theme.spacing.sm, height: "100%", overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontWeight: 700 }}>Fence Devices</div>
        {devices.length > 0 && onShowAll && (
          <button
            type="button"
            onClick={onShowAll}
            title="Show all fence devices on map"
            style={{
              fontSize: "11px",
              padding: "2px 8px",
              background: theme.colors.surfaceAlt,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.primary,
              borderRadius: theme.radius.sm,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Show All
          </button>
        )}
      </div>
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

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px", overflowY: "auto", paddingRight: 4 }}>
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
          <span style={valStyle}>{(device.raw.VOut / 10).toFixed(2)} kV</span>
        </div>
        <div style={gridItemStyle}>
          <span style={labelStyle}>Return Volt</span>
          <span style={valStyle}>{(device.raw.VRet / 10).toFixed(2)} kV</span>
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
  busyAction,
  onToggleFence,
  onAckAlarm,
  onToggleGadget1,
  onToggleGadget2,
}: {
  device: FenceDevice;
  busyAction?: FenceCommandAction;
  onToggleFence: (id: string) => void;
  onAckAlarm: (id: string) => void;
  onToggleGadget1: (id: string) => void;
  onToggleGadget2: (id: string) => void;
}) {
  const { theme } = useTheme();
  const offline = !device.online;
  const alarmActive = device.raw.Intr === 1;
  const gadget2Ok = device.firmware === "new";

  const btn = (label: string, disabled: boolean, onClick: () => void, busy = false) => (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={onClick}
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md,
        background: theme.colors.surfaceAlt,
        color: disabled ? theme.colors.textSecondary : theme.colors.textPrimary,
        padding: `${theme.spacing.sm} ${theme.spacing.md}`,
        cursor: disabled || busy ? "not-allowed" : "pointer",
        fontWeight: 600,
        fontSize: 13,
        opacity: disabled || busy ? 0.55 : 1,
        textAlign: "left",
        width: "100%",
      }}
    >
      {busy ? "Sending..." : label}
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
        {btn(device.raw.Fence === 1 ? "Turn Fence OFF" : "Turn Fence ON", offline, () => onToggleFence(device.id), busyAction === "fence")}
        {btn(alarmActive ? "Acknowledge Alarm" : "No Active Alarm", offline || !alarmActive, () => onAckAlarm(device.id), busyAction === "ack")}
        {btn(device.raw.Gd1 === 1 ? "Gadget-1: Turn OFF" : "Gadget-1: Turn ON", offline, () => onToggleGadget1(device.id), busyAction === "gd1")}
        {btn(gadget2Ok ? (device.raw.Gd2 === 1 ? "Gadget-2: Turn OFF" : "Gadget-2: Turn ON") : "Gadget-2: Not available (old firmware)", offline || !gadget2Ok, () => onToggleGadget2(device.id), busyAction === "gd2")}
      </div>
    </Card>
  );
}

export default function ElectricFencePage() {
  const { theme } = useTheme();
  const [devices, setDevices] = useState<FenceDevice[]>(INITIAL_DEVICES);
  const [selectedId, setSelectedId] = useState(INITIAL_DEVICES[0]?.id ?? "");
  // const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [blinkingDeviceId, setBlinkingDeviceId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [commandInProgressById, setCommandInProgressById] = useState<Record<string, FenceCommandAction | undefined>>({});

  // While a controller command is in flight, ignore status requests that started
  // before the command completed. This prevents a slow 5-second poll from
  // overwriting the optimistic UI with stale controller state.
  const acceptStatusRequestsAfterRef = useRef<Record<string, number>>({});
  // Prevent duplicate fence clicks without showing a blocking "Sending..." state.
  const fenceCommandLockRef = useRef<Record<string, boolean>>({});
  const notificationTimerRef = useRef<number | null>(null);
  const blinkTimerRef = useRef<number | null>(null);

  const [fencePathsByAssetId, setFencePathsByAssetId] = useState<Record<string, ElectricFencePathRecord>>({});
  const [focusLocation, setFocusLocation] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);

  const selectedDevice = useMemo(() => devices.find((d) => d.id === selectedId) ?? devices[0], [devices, selectedId]);

  const handleSelectDevice = (id: string, flyTo = true) => {
    setSelectedId(id);
    if (flyTo) {
      const dev = devices.find((d) => d.id === id);
      if (dev && dev.lat && dev.lon) {
        setFocusLocation({ lat: dev.lat, lng: dev.lon, zoom: 16 });
      }
    }
  };

  const handleShowAllFences = () => {
    setFocusLocation(null);
  };

  useEffect(() => {
    void loadRealDevices();
    void loadFencePaths();
    const interval = window.setInterval(() => {
      void loadRealDevices();
    }, 500);

    return () => {
      window.clearInterval(interval);
      if (notificationTimerRef.current !== null) {
        window.clearTimeout(notificationTimerRef.current);
      }
      if (blinkTimerRef.current !== null) {
        window.clearTimeout(blinkTimerRef.current);
      }
    };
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
    const requestStartedAt = Date.now();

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
        const previousById = Object.fromEntries(prev.map((d) => [d.id, d]));
        const dummyOnly = prev.filter((d) => INITIAL_DEVICES.some((x) => x.id === d.id));

        const mergedRealDevices = realDevices.map((device) => {
          const acceptAfter = acceptStatusRequestsAfterRef.current[device.id] ?? 0;
          const previous = previousById[device.id] as FenceDevice | undefined;

          // A status request that began before the latest command completed can
          // contain stale Fence/Gadget/Intrusion values. Keep the immediate UI
          // state until a post-command status request arrives.
          if (previous && requestStartedAt < acceptAfter) {
            return {
              ...device,
              online: previous.online,
              raw: previous.raw,
            };
          }

          return device;
        });

        return [...dummyOnly, ...mergedRealDevices];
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
    setDevices((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, raw: { ...d.raw, ...patch } } : d,
      ),
    );
  };

  const isDummy = (id: string) => INITIAL_DEVICES.some((d) => d.id === id);

  const showNotification = (message: string, durationMs = 3500) => {
    setNotification(message);
    if (notificationTimerRef.current !== null) {
      window.clearTimeout(notificationTimerRef.current);
    }
    notificationTimerRef.current = window.setTimeout(() => {
      setNotification(null);
      notificationTimerRef.current = null;
    }, durationMs);
  };

  const setCommandBusy = (id: string, action?: FenceCommandAction) => {
    setCommandInProgressById((prev) => {
      const next = { ...prev };
      if (action) next[id] = action;
      else delete next[id];
      return next;
    });
  };

  const scheduleStatusVerification = (id: string) => {
    // The command endpoint may return before ftstatus.xml reflects the new state.
    // Verify twice without blocking the operator UI.
    window.setTimeout(() => {
      void loadRealDevices();
    }, 250);
    window.setTimeout(() => {
      void loadRealDevices();
    }, 1200);

    // A final verification covers slower controllers while remaining non-blocking.
    window.setTimeout(() => {
      void loadRealDevices();
      delete acceptStatusRequestsAfterRef.current[id];
    }, 2500);
  };

  const handleToggleFence = (id: string) => {
    // Internal lock only. Do NOT put the fence button into a "Sending..." UI state.
    // That was hiding the optimistic ON/OFF state and making the page look slow.
    if (fenceCommandLockRef.current[id]) return;

    const device = devices.find((x) => x.id === id);
    if (!device) return;

    const previousFence = device.raw.Fence;
    const previousVOut = device.raw.VOut;
    const previousVRet = device.raw.VRet;
    const nextFence: 0 | 1 = previousFence === 1 ? 0 : 1;

    fenceCommandLockRef.current[id] = true;

    // Update the visible state FIRST. React now immediately renders the opposite
    // action text (Turn Fence OFF / Turn Fence ON), map/path state, and telemetry voltages.
    acceptStatusRequestsAfterRef.current[id] = Date.now() + 2000;
    updateRaw(id, {
      Fence: nextFence,
      VOut: nextFence === 1 ? (previousVOut > 0 ? previousVOut : 8200) : 0,
      VRet: nextFence === 1 ? (previousVRet > 0 ? previousVRet : 7800) : 0,
    });
    showNotification(`${device.name}: Fence ${nextFence === 1 ? "ON" : "OFF"}.`);

    if (isDummy(id)) {
      delete fenceCommandLockRef.current[id];
      delete acceptStatusRequestsAfterRef.current[id];
      return;
    }

    // Fire-and-forget. No React busy state is set for the fence button.
    void sendElectricFenceCommand(id, "fence")
      .then(() => {
        delete fenceCommandLockRef.current[id];
        scheduleStatusVerification(id);
      })
      .catch((error) => {
        delete fenceCommandLockRef.current[id];
        delete acceptStatusRequestsAfterRef.current[id];
        updateRaw(id, { Fence: previousFence, VOut: previousVOut, VRet: previousVRet });
        console.error("Electric fence command failed", error);
        showNotification(`${device.name}: Fence command failed. Previous state restored.`, 500);
      });
  };

  const handleAckAlarm = async (id: string) => {
    if (commandInProgressById[id]) return;

    const device = devices.find((x) => x.id === id);
    if (!device) return;

    const previousIntrusion = device.raw.Intr;
    const previousSen1 = device.raw.Sen1;
    const previousSen2 = device.raw.Sen2;
    const previousSen3 = device.raw.Sen3;
    const previousSen4 = device.raw.Sen4;

    updateRaw(id, { Intr: 0, Sen1: 0, Sen2: 0, Sen3: 0, Sen4: 0 });
    setBlinkingDeviceId(id);

    if (blinkTimerRef.current !== null) {
      window.clearTimeout(blinkTimerRef.current);
    }
    blinkTimerRef.current = window.setTimeout(() => {
      setBlinkingDeviceId(null);
      blinkTimerRef.current = null;
    }, 500);

    if (isDummy(id)) {
      showNotification(`Device "${device.name}" alarm acknowledged.`);
      return;
    }

    setCommandBusy(id, "ack");
    acceptStatusRequestsAfterRef.current[id] = Date.now() + 2000;
    showNotification(`${device.name}: Acknowledging alarm...`, 2000);

    try {
      await sendElectricFenceCommand(id, "ack");
      showNotification(`Device "${device.name}" alarm acknowledged.`);
      scheduleStatusVerification(id);
    } catch (error) {
      delete acceptStatusRequestsAfterRef.current[id];
      updateRaw(id, {
        Intr: previousIntrusion,
        Sen1: previousSen1,
        Sen2: previousSen2,
        Sen3: previousSen3,
        Sen4: previousSen4,
      });
      console.error("Electric fence alarm acknowledgement failed", error);
      showNotification(`${device.name}: Alarm acknowledgement failed.`, 500);
    } finally {
      setCommandBusy(id);
    }
  };

  const handleToggleGadget1 = async (id: string) => {
    if (commandInProgressById[id]) return;

    const device = devices.find((x) => x.id === id);
    if (!device) return;

    const previous = device.raw.Gd1;
    const next: 0 | 1 = previous === 1 ? 0 : 1;
    updateRaw(id, { Gd1: next });

    if (isDummy(id)) {
      showNotification(`${device.name}: Gadget-1 ${next === 1 ? "ON" : "OFF"}.`);
      return;
    }

    setCommandBusy(id, "gd1");
    acceptStatusRequestsAfterRef.current[id] = Date.now() + 2000;

    try {
      await sendElectricFenceCommand(id, "gd1");
      showNotification(`${device.name}: Gadget-1 ${next === 1 ? "ON" : "OFF"} command accepted.`);
      scheduleStatusVerification(id);
    } catch (error) {
      delete acceptStatusRequestsAfterRef.current[id];
      updateRaw(id, { Gd1: previous });
      console.error("Gadget-1 command failed", error);
      showNotification(`${device.name}: Gadget-1 command failed.`, 500);
    } finally {
      setCommandBusy(id);
    }
  };

  const handleToggleGadget2 = async (id: string) => {
    if (commandInProgressById[id]) return;

    const device = devices.find((x) => x.id === id);
    if (!device) return;

    const previous = device.raw.Gd2;
    const next: 0 | 1 = previous === 1 ? 0 : 1;
    updateRaw(id, { Gd2: next });

    if (isDummy(id)) {
      showNotification(`${device.name}: Gadget-2 ${next === 1 ? "ON" : "OFF"}.`);
      return;
    }

    setCommandBusy(id, "gd2");
    acceptStatusRequestsAfterRef.current[id] = Date.now() + 2000;

    try {
      await sendElectricFenceCommand(id, "gd2");
      showNotification(`${device.name}: Gadget-2 ${next === 1 ? "ON" : "OFF"} command accepted.`);
      scheduleStatusVerification(id);
    } catch (error) {
      delete acceptStatusRequestsAfterRef.current[id];
      updateRaw(id, { Gd2: previous });
      console.error("Gadget-2 command failed", error);
      showNotification(`${device.name}: Gadget-2 command failed.`, 500);
    } finally {
      setCommandBusy(id);
    }
  };

  const fenceAssets = useMemo(
    () =>
      devices
        .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lon) && (d.lat !== 0 || d.lon !== 0))
        .map((d) => ({
          id: d.id,
          name: d.name,
          type: "ELECTRIC_FENCE",
          status: d.online ? "online" : "offline",
          latitude: d.lat,
          longitude: d.lon,
          location: { latitude: d.lat, longitude: d.lon },
        })),
    [devices]
  );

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
            {/* <div style={{ color: theme.colors.textSecondary, marginTop: 6 }}>Select a device to view its live XML status and issue controls.</div> */}
          </div>

          <Card style={{ padding: 0, overflow: "hidden", position: "relative" }}>
            {/* <button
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
            </button> */}
            <MapView
              assets={fenceAssets}
              selectedAssetId={selectedDevice?.id}
              focusLocation={focusLocation}
              blinkingAssetId={blinkingDeviceId}
              fencePaths={fenceMapPaths}
              mapHeight="42vh"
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
              <div style={{ height: "38vh" }}>
                <DeviceListPanel
                  devices={devices}
                  selectedId={selectedDevice?.id ?? ""}
                  onSelect={(id) => handleSelectDevice(id, true)}
                  onShowAll={handleShowAllFences}
                />
              </div>
              <div style={{ height: "38vh" }}>
                <DeviceOverviewPanel device={selectedDevice} />
              </div>
              <div style={{ height: "38vh" }}>
                <DeviceActionsPanel
                  device={selectedDevice}
                  busyAction={commandInProgressById[selectedDevice.id]}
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