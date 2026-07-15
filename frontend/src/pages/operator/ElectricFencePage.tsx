import { useEffect, useMemo, useState } from "react";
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
const INITIAL_DEVICES: FenceDevice[] = [
  { id: "ef-001", name: "Energizer 1", lat: 37.7749, lon: 122.4194, firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 0, Intr: 0, Sync: 1, BTV: 144, Temp: 27, VRet: 0, VOut: 0, SV: 0, Enc: 0, Lid: 0, Sen1: 0, Sen2: 0, Sen3: 0, Sen4: 0 } },
  { id: "ef-002", name: "Energizer 2", lat: 37.7849, lon: 122.4294, firmware: "new", online: true, raw: { Mains: 1, Fence: 1, Gd1: 0, Gd2: 1, Intr: 1, Sync: 1, BTV: 143, Temp: 28, VRet: 0, VOut: 0, SV: 0, Enc: 0, Lid: 0, Sen1: 0, Sen2: 0, Sen3: 0, Sen4: 0 } },
  { id: "ef-003", name: "Energizer 3", lat: 37.7949, lon: 122.4394, firmware: "old", online: true, raw: { Mains: 1, Fence: 1, Gd1: 1, Gd2: 0, Intr: 0, Sync: 1, BTV: 118, Temp: 29, VRet: 0, VOut: 0, SV: 0, Enc: 0, Lid: 0, Sen1: 0, Sen2: 0, Sen3: 0, Sen4: 0 } },
  { id: "ef-004", name: "Energizer 4", lat: 37.8049, lon: 122.4494, firmware: "new", online: false, raw: { Mains: 0, Fence: 0, Gd1: 0, Gd2: 0, Intr: 0, Sync: 0, BTV: 92, Temp: 0, VRet: 0, VOut: 0, SV: 0, Enc: 0, Lid: 0, Sen1: 0, Sen2: 0, Sen3: 0, Sen4: 0 } },
];

// ---- Left: device list ----
function DeviceListPanel({ devices, selectedId, onSelect }: { devices: FenceDevice[]; selectedId: string; onSelect: (id: string) => void }) {
  const { theme } = useTheme();
  return (
    <Card style={{ display: "grid", gap: theme.spacing.sm, height: "100%", overflow: "hidden" }}>
      <div style={{ fontWeight: 700 }}>Fence Devices</div>
      <div style={{ display: "grid", gap: 6, overflowY: "auto" }}>
        {devices.map((device) => {
          const selected = device.id === selectedId;
          const dotColor = !device.online ? theme.colors.textSecondary : device.raw.Intr === 1 ? theme.colors.danger : theme.colors.success;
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

// ---- Center: table of every device's XML fields ----
function DeviceOverviewPanel({ devices, selectedId, onSelect }: { devices: FenceDevice[]; selectedId: string; onSelect: (id: string) => void }) {
  const { theme } = useTheme();
  // const cols: (keyof FenceDevice["raw"])[] = ["Mains", "Fence", "Gd1", "Gd2", "Intr", "Sync", "BTV", "Temp"];
  const cols: (keyof FenceDevice["raw"])[] = ["Mains", "Fence", "Gd1", "Gd2", "Intr", "Sync", "BTV", "Temp", "VRet", "VOut", "SV", "Enc", "Lid", "Sen1", "Sen2", "Sen3", "Sen4"];
  const th: React.CSSProperties = { textAlign: "left", padding: "6px 10px", fontSize: 11, fontWeight: 700, color: theme.colors.textSecondary, borderBottom: `1px solid ${theme.colors.border}` };
  const td: React.CSSProperties = { padding: "6px 10px", fontSize: 12, borderBottom: `1px solid ${theme.colors.border}` };

  return (
    <Card style={{ display: "grid", gap: theme.spacing.sm, height: "100%", overflow: "hidden" }}>
      <div style={{ fontWeight: 700 }}>Device Information (live XML response)</div>
      <div style={{ overflow: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={th}>Device</th>
              {cols.map((c) => <th key={c} style={th}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const selected = device.id === selectedId;
              return (
                <tr key={device.id} onClick={() => onSelect(device.id)} style={{ cursor: "pointer", background: selected ? "rgba(17, 193, 202, 0.10)" : "transparent" }}>
                  <td style={{ ...td, fontWeight: 600, opacity: device.online ? 1 : 0.5 }}>{device.name}</td>
                  {cols.map((c) => (
                    <td key={c} style={{ ...td, opacity: device.online ? 1 : 0.5 }}>{device.online ? device.raw[c] : "—"}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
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
  const [selectedId, setSelectedId] = useState(INITIAL_DEVICES[0].id);

  const selectedDevice = useMemo(() => devices.find((d) => d.id === selectedId) ?? devices[0], [devices, selectedId]);
  useEffect(() => {
    loadRealDevices();
    const interval = setInterval(loadRealDevices, 5000);
    return () => clearInterval(interval);
  }, []);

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
  const fenceAssets = useMemo(() => devices.map((d) => ({ id: d.id, name: d.name, type: "FENCE", status: d.online ? "online" : "offline" })), [devices]);

  return (
    <AppLayout>
      <PageContainer title="Electric Fence">
        <div style={{ display: "grid", gap: theme.spacing.lg }}>
          <div>
            <h2 style={{ margin: 0 }}>Electric Fence</h2>
            <div style={{ color: theme.colors.textSecondary, marginTop: 6 }}>Select a device to view its live XML status and issue controls.</div>
          </div>

          <Card style={{ padding: 0, overflow: "hidden" }}>
            <MapView assets={fenceAssets} selectedAssetId={selectedDevice.id} mapHeight="240px" initialShowAlerts={false} initialShowSignals={false} />
          </Card>

          <div style={{ display: "grid", gridTemplateColumns: "220px 1fr 280px", gap: theme.spacing.lg, alignItems: "start" }}>
            <div style={{ height: 420 }}>
              <DeviceListPanel devices={devices} selectedId={selectedDevice.id} onSelect={setSelectedId} />
            </div>
            <div style={{ height: 420 }}>
              <DeviceOverviewPanel devices={devices} selectedId={selectedDevice.id} onSelect={setSelectedId} />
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
        </div>
      </PageContainer>
    </AppLayout>
  );
}