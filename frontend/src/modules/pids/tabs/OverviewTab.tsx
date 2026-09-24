/**
 * Overview — the operator's primary working screen.
 *
 * Layout:
 *  ┌────────────────────────────────────────────────────────────┐
 *  │ KPI strip                                                   │
 *  ├──────────────┬──────────────────────┬─────────────────────┤
 *  │ Map (40%)    │ Live Alarms (35%)    │ Health panel (25%)  │
 *  ├──────────────┴──────────────────────┴─────────────────────┤
 *  │ Recent alarm timeline · Device summary                     │
 *  └────────────────────────────────────────────────────────────┘
 */

import { useEffect, useMemo, useState, useCallback } from "react";
import { RefreshCw } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import {
  pidsAlarms,
  pidsAckAlarm,
  pidsDashboard,
  pidsDevices,
  pidsEvents,
  pidsHealth,
} from "../api";
import type {
  PIDSAlarm,
  PIDSDashboard,
  PIDSDevice,
  PIDSEventItem,
  PIDSModuleHealth,
} from "../api";
import { usePIDSStore } from "../store/pidsStore";
import KPICard from "../components/KPICard";
import Panel from "../components/Panel";
import StatusPill from "../components/StatusPill";
import PerimeterMap from "../components/PerimeterMap";

const REFRESH_MS = 15000;

function fmtDate(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const today = new Date();
  const isToday = d.getDate() === today.getDate() &&
    d.getMonth() === today.getMonth() &&
    d.getFullYear() === today.getFullYear();
    
  if (isToday) {
    return d.toLocaleTimeString([], { hour12: false });
  } else {
    return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour12: false });
  }
}

function fmtTime(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

interface Props {
  onOpenDevice: (deviceId: string) => void;
  onFocusAlarm?: (alarm: PIDSAlarm) => void;
  pidsAssets: any[];        // ACTIVE-only for workspace logic
  allPidsAssets: any[];     // All assets including INACTIVE for display
}

export default function OverviewTab({ pidsAssets, allPidsAssets, onOpenDevice, onFocusAlarm }: Props) {
  const { theme } = useTheme();
  const [summary, setSummary] = useState<PIDSDashboard | null>(null);
  const [alarms, setAlarms] = useState<PIDSAlarm[]>([]);
  const [devices, setDevices] = useState<PIDSDevice[]>([]);
  const [events, setEvents] = useState<PIDSEventItem[]>([]);
  const [healths, setHealths] = useState<PIDSModuleHealth[]>([]);
  const [focusDeviceId, setFocusDeviceId] = useState<string | null>(null);
  const [healthyModal, setHealthyModal] = useState(false);
  
  const [timelinePage, setTimelinePage] = useState(0);
  const [timelineAlarms, setTimelineAlarms] = useState<PIDSAlarm[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);

  const { alarmUI, setAlarmUI, triggerMapReset } = usePIDSStore();
  const live = usePIDSStore((s) => s.liveAlarms);
  const selectedPidsAssetIds = usePIDSStore((s) => s.selectedPidsAssetIds);

  const load = useCallback(async () => {
    const targetAssetIds = selectedPidsAssetIds.length > 0 ? selectedPidsAssetIds : pidsAssets.map(a => a.id);
    if (targetAssetIds.length === 0) return;
    const [d, a, dev, evts, ...hRes] = await Promise.all([
      pidsDashboard(targetAssetIds[0]),
      pidsAlarms({ limit: 30, status: "ACTIVE", asset_ids: targetAssetIds }),
      pidsDevices({ limit: 500, asset_ids: targetAssetIds }),
      pidsEvents({ limit: 20, asset_ids: targetAssetIds }),
      ...allPidsAssets.map(asset => pidsHealth([asset.id])),
    ]);
    setSummary(d.data);
    setAlarms(a.data.items);
    setDevices(dev.data.items);
    setEvents(evts.data.items);
    setHealths(hRes.map(res => res.data));
  }, [selectedPidsAssetIds, pidsAssets, allPidsAssets]);

  const loadTimeline = useCallback(async () => {
    if (selectedPidsAssetIds.length === 0) {
      setTimelineAlarms([]);
      setTimelineTotal(0);
      return;
    }
    const res = await pidsAlarms({ limit: 10, offset: timelinePage * 10, asset_ids: selectedPidsAssetIds });
    setTimelineAlarms(res.data.items);
    setTimelineTotal(res.data.meta.total);
  }, [selectedPidsAssetIds, timelinePage]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const handleRefresh = () => {
    load();
    setFocusDeviceId(null);
    setAlarmUI({ focusedAlarmId: null, focusedPoint: null, showAllAlarms: false });
    triggerMapReset();
  };

  const feed = useMemo(() => {
    const ids = new Set(live.map((a) => a.id));
    return [...live, ...alarms.filter((a) => !ids.has(a.id))]
      .filter((a) => a.status === "ACTIVE")
      .slice(0, 60);
  }, [live, alarms]);

  const displayTimelineAlarms = useMemo(() => {
    const liveMap = new Map(live.map(a => [a.id, a]));
    
    // Update existing timeline alarms with latest state from WebSocket
    let merged = timelineAlarms.map(a => liveMap.get(a.id) || a);
    
    // If on page 0, inject any new live alarms that aren't already in the list
    if (timelinePage === 0) {
      const existingIds = new Set(merged.map(a => a.id));
      
      // ONLY inject the live alarm if its device_id is in our known `devices`
      const newAlarms = live.filter(a => !existingIds.has(a.id) && devices.some(d => d.id === a.device_id));
      
      if (newAlarms.length > 0) {
        merged = [...newAlarms, ...merged].sort((a, b) => new Date(b.raised_at).getTime() - new Date(a.raised_at).getTime());
        merged = merged.slice(0, 10);
      }
    }
    
    return merged;
  }, [timelineAlarms, live, timelinePage, devices]);

  const alarmedDeviceIds = useMemo(() => {
    const set = new Set<string>();
    for (const a of alarms) set.add(a.device_id);
    for (const a of live) if (a.status === "ACTIVE") set.add(a.device_id);
    return set;
  }, [alarms, live]);

  const focusedDevice = useMemo(
    () => (focusDeviceId ? devices.find((d) => d.id === focusDeviceId) ?? null : null),
    [focusDeviceId, devices],
  );

  const focusedAlarm = useMemo(() => {
  if (!alarmUI.focusedAlarmId) return null;

  let found = feed.find(
    (a) => a.id === alarmUI.focusedAlarmId
  );

  if (!found) {
    found = displayTimelineAlarms.find(
      (a) => a.id === alarmUI.focusedAlarmId
    );
  }

  return found ?? null;
}, [
  alarmUI.focusedAlarmId,
  feed,
  displayTimelineAlarms,
]);

  const topKpis = useMemo<
    { label: string; value: string | number; tone: "healthy" | "warning" | "critical" | "neutral", tooltip?: string, onClick?: () => void }[]
  >(() => {
    if (healths.length === 0 && selectedPidsAssetIds.length > 0) return [];
    
    // PIDS Status — based on ACTIVE assets (those with health entries)
    let connectedCount = 0;
    let disconnectedCount = 0;
    const assetStatuses = selectedPidsAssetIds.map((assetId) => {
      const asset = pidsAssets.find(a => a.id === assetId);
      const allIdx = allPidsAssets.findIndex(a => a.id === assetId);
      const isConnected = allIdx >= 0 && healths[allIdx]?.connection.state === "connected";
      if (isConnected) connectedCount++; else disconnectedCount++;
      return `${asset?.name || "Unknown Asset"}: ${isConnected ? "Connected" : "Disconnected"}`;
    });
    const pidsStatusTooltip = assetStatuses.join("\n");
    const pidsStatusTone = disconnectedCount === 0 ? "healthy" : connectedCount === 0 ? "critical" : "warning";

    // Healthy Assets — admin ACTIVE assets that are connected AND have no active alarms
    const activeAlarmUnitIds = new Set<number>();
    for (const alarm of feed) {
      if (alarm.status === "ACTIVE") {
        const device = devices.find(d => d.id === alarm.device_id);
        if (device) {
          activeAlarmUnitIds.add(device.network_manager_id);
        }
      }
    }

    const healthyAssets = selectedPidsAssetIds
      .map((assetId) => {
        const allIdx = allPidsAssets.findIndex(a => a.id === assetId);
        return {
          asset: pidsAssets.find(a => a.id === assetId),
          isConnected: allIdx >= 0 && healths[allIdx]?.connection.state === "connected",
        };
      })
      .filter(({ asset, isConnected }) => {
        if (!asset || !isConnected) return false;
        const unitId = asset.port ? asset.port - 849 : 1;
        return !activeAlarmUnitIds.has(unitId);
      });
    const healthyDevicesCount = healthyAssets.length;

    // Total Devices — count all admin-registered assets (both ACTIVE and INACTIVE)
    const totalDevicesCount = allPidsAssets.length;

    const activeCount = feed.filter(a => a.status === "ACTIVE").length;
    const criticalCount = feed.filter(a => a.status === "ACTIVE" && a.severity === "CRITICAL").length;
    
    const activeTone: "critical" | "warning" | "neutral" =
      criticalCount > 0 ? "critical" : activeCount > 0 ? "warning" : "neutral";

    return [
      { 
        label: "PIDS Status", 
        value: `CONN: ${connectedCount} | DISC: ${disconnectedCount}`, 
        tone: pidsStatusTone,
        tooltip: pidsStatusTooltip,
      },
      { 
        label: "Healthy Devices", 
        value: healthyDevicesCount, 
        tone: "healthy",
        tooltip: "Click to view healthy assets",
        onClick: () => setHealthyModal(true),
      },
      { 
        label: "Total Devices", 
        value: totalDevicesCount,
        tone: "neutral",
      },
      { label: "Active Alarms", value: activeCount, tone: activeTone },
      { label: "Critical Alarms", value: criticalCount, tone: criticalCount > 0 ? "critical" : "neutral" },
    ];
  }, [healths, selectedPidsAssetIds, pidsAssets, allPidsAssets, feed, devices]);

  // Derive healthy assets list for modal — ACTIVE assets that are connected with no active alarms
  const healthyDevicesList = useMemo(() => {
    const activeAlarmUnitIds = new Set<number>();
    for (const alarm of feed) {
      if (alarm.status === "ACTIVE") {
        const device = devices.find(d => d.id === alarm.device_id);
        if (device) {
          activeAlarmUnitIds.add(device.network_manager_id);
        }
      }
    }

    return selectedPidsAssetIds
      .map((assetId) => {
        const asset = pidsAssets.find(a => a.id === assetId);
        const allIdx = allPidsAssets.findIndex(a => a.id === assetId);
        const isConnected = allIdx >= 0 && healths[allIdx]?.connection.state === "connected";
        return {
          id: assetId,
          name: asset?.name ?? assetId,
          model: isConnected ? "Connected" : "Disconnected",
          isConnected: isConnected,
          unitId: asset?.port ? asset.port - 849 : 1,
        };
      })
      .filter(a => a.isConnected && !activeAlarmUnitIds.has(a.unitId));
  }, [selectedPidsAssetIds, pidsAssets, healths, feed, devices]);

  const criticalDevices = useMemo(
    () => devices.filter((d) => d.status === "alarm" || d.status === "warning"),
    [devices],
  );
  const offlineDevices = useMemo(
    () => devices.filter((d) => d.status === "offline"),
    [devices],
  );

  const handleAlarmClick = (a: PIDSAlarm) => {
    setFocusDeviceId(a.device_id);
    onFocusAlarm?.(a);
    
    // Toggle logic: No Selection -> Selected -> Deselected / Replaced
    setAlarmUI({
      focusedAlarmId: alarmUI.focusedAlarmId === a.id ? null : a.id
    });
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        height: "100%",
        minHeight: 0,
      }}
    >
      {/* ── KPI strip ─────────────────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: 10,
        }}
      >
        {topKpis.map((k) => (
          <div
            key={k.label}
            onClick={k.onClick}
            style={{ cursor: k.onClick ? "pointer" : "default" }}
            title={k.tooltip}
          >
            <KPICard
              stat={{ label: k.label, value: k.value, trend: null, delta: null, tone: k.tone }}
            />
          </div>
        ))}
      </div>

      {/* ── Healthy Devices Modal ─────────────────────────────────────── */}
      {healthyModal && (
        <div
          onClick={() => setHealthyModal(false)}
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)",
            display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 10,
              padding: 24,
              minWidth: 320,
              maxWidth: 480,
              boxShadow: "0 20px 40px rgba(0,0,0,0.4)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: "#4dd884" }}>✓ Healthy Devices ({healthyDevicesList.length})</div>
              <button onClick={() => setHealthyModal(false)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 18, color: theme.colors.textSecondary }}>✕</button>
            </div>
            {healthyDevicesList.length === 0 ? (
              <div style={{ fontSize: 13, color: theme.colors.textSecondary }}>No healthy devices at this time.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
                {healthyDevicesList.map(d => (
                  <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 10px", background: theme.colors.background, borderRadius: 6, border: `1px solid ${theme.colors.border}`, fontSize: 12 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: "#4dd884", display: "inline-block", boxShadow: "0 0 6px #4dd884", flexShrink: 0 }} />
                    <span style={{ fontWeight: 600 }}>{d.name}</span>
                    <span style={{ color: theme.colors.textSecondary, marginLeft: "auto" }}>{d.model}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 3-column main content ────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr",
          gap: 12,
          flex: 1,
          minHeight: 380,
        }}
      >
        <Panel
          title="Perimeter Map"
          action={
            <button
              onClick={handleRefresh}
              title="Refresh and Reset Map"
              style={iconBtn(theme)}
            >
              <RefreshCw size={12} />
            </button>
          }
          padding={0}
          bodyStyle={{ padding: 0 }}
        >
          <PerimeterMap
             devices={devices}
             pidsAssets={pidsAssets}
             alarms={feed}
             alarmedDeviceIds={alarmedDeviceIds}
             focusedDevice={focusedDevice}
             onSelectDevice={onOpenDevice}
          />
        </Panel>
      </div>

      {/* ── Bottom row ───────────────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "3fr 2fr",
          gap: 12,
          minHeight: 200,
          maxHeight: 400,
        }}
      >
        <Panel title="Recent Alarm Timeline">
          <AlarmTimeline 
            alarms={displayTimelineAlarms}
            page={timelinePage}
            total={timelineTotal}
            setPage={setTimelinePage}
            focusedAlarmId={alarmUI.focusedAlarmId}
            onAlarmClick={handleAlarmClick}
          />
        </Panel>

        <Panel title="PIDS Admin Device Summary">
          <DeviceSummary 
            pidsAssets={allPidsAssets}
            selectedPidsAssetIds={selectedPidsAssetIds}
            healths={healths}
          />
        </Panel>
      </div>
    </div>
  );
}

/* ── Sub-panels ─────────────────────────────────────────────────────── */

function HealthPanel({
  health,
  offline,
  critical,
  events,
  onOpenDevice,
}: {
  health: PIDSModuleHealth | null;
  offline: PIDSDevice[];
  critical: PIDSDevice[];
  events: PIDSEventItem[];
  onOpenDevice: (id: string) => void;
}) {
  const { theme } = useTheme();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {health && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
          }}
        >
          <MicroStat label="Comm" value={health.connection.state.toUpperCase()} />
          <MicroStat
            label="Heartbeat"
            value={fmtTime(health.connection.last_heartbeat_ack_at ?? health.connection.last_frame_at)}
          />
          <MicroStat label="RX Frames" value={health.connection.frames_received.toLocaleString()} />
          <MicroStat label="TX Frames" value={health.connection.frames_sent.toLocaleString()} />
          <MicroStat label="Reconnects" value={String(health.connection.reconnect_attempts)} />
          <MicroStat label="Parse err" value={String(health.connection.parse_errors)} />
        </div>
      )}

      <MiniList
        title={`Offline (${offline.length})`}
        items={offline.slice(0, 5).map((d) => ({
          id: d.id,
          primary: d.name,
          secondary: `${d.model} · addr ${d.address}`,
          status: "offline",
        }))}
        emptyLabel="All devices online"
        onSelect={onOpenDevice}
      />

      <MiniList
        title={`Critical / Warning (${critical.length})`}
        items={critical.slice(0, 5).map((d) => ({
          id: d.id,
          primary: d.name,
          secondary: `${d.model} · addr ${d.address}`,
          status: d.status,
        }))}
        emptyLabel="No critical devices"
        onSelect={onOpenDevice}
      />

      <div>
        <div style={sectionLabel(theme)}>Latest Events</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {events.length === 0 && (
            <div style={{ fontSize: 11, opacity: 0.5 }}>No events yet.</div>
          )}
          {events.slice(0, 6).map((e) => (
            <div
              key={e.id}
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr auto",
                gap: 6,
                alignItems: "center",
                padding: "4px 0",
                borderBottom: `1px dashed ${theme.colors.border}`,
                fontSize: 11,
              }}
            >
              <div
                style={{
                  fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                }}
              >
                {fmtTime(e.at)}
              </div>
              <div
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {e.event_type}
                {e.device_name && (
                  <span style={{ opacity: 0.7 }}> · {e.device_name}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MiniList({
  title,
  items,
  emptyLabel,
  onSelect,
}: {
  title: string;
  items: {
    id: string;
    primary: string;
    secondary?: string;
    status?: string;
  }[];
  emptyLabel: string;
  onSelect?: (id: string) => void;
}) {
  const { theme } = useTheme();
  return (
    <div>
      <div style={sectionLabel(theme)}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {items.length === 0 && (
          <div style={{ fontSize: 11, opacity: 0.5 }}>{emptyLabel}</div>
        )}
        {items.map((item) => (
          <button
            key={item.id}
            onClick={() => onSelect?.(item.id)}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto",
              alignItems: "center",
              gap: 6,
              padding: "6px 8px",
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 4,
              cursor: onSelect ? "pointer" : "default",
              color: "inherit",
              textAlign: "left",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.primary}
              </div>
              {item.secondary && (
                <div
                  style={{
                    fontSize: 10,
                    color: theme.colors.textSecondary ?? "#8fa0b8",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.secondary}
                </div>
              )}
            </div>
            {item.status && <StatusPill status={item.status} />}
          </button>
        ))}
      </div>
    </div>
  );
}

function MicroStat({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();
  return (
    <div
      style={{
        background: theme.colors.background,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 4,
        padding: "6px 8px",
      }}
    >
      <div
        style={{
          fontSize: 9,
          letterSpacing: 1.1,
          color: theme.colors.textSecondary ?? "#8fa0b8",
          textTransform: "uppercase",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          fontFamily: "'IBM Plex Mono', monospace",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function AlarmTimeline({ 
  alarms, 
  page, 
  total, 
  setPage, 
  focusedAlarmId, 
  onAlarmClick 
}: { 
  alarms: PIDSAlarm[], 
  page: number, 
  total: number, 
  setPage: (p: number) => void,
  focusedAlarmId: string | null,
  onAlarmClick: (a: PIDSAlarm) => void
}) {
  const { theme } = useTheme();
  
  if (alarms.length === 0) {
    return (
      <div style={{ fontSize: 11, opacity: 0.6 }}>
        No alarms in the current window.
      </div>
    );
  }

  const totalPages = Math.ceil(total / 10);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {alarms.map((a) => {
          const isSelected = focusedAlarmId === a.id;
          const isCleared = a.status === "CLEARED" || a.status === "ACKNOWLEDGED";
          const color = isCleared ? "#4dd884" : 
            a.severity === "CRITICAL" ? "#ff5a5a" : 
            a.severity === "MAJOR" ? "#ffb03a" : 
            a.severity === "MINOR" ? "#ffd54a" : 
            a.severity === "WARNING" ? "#f0c14b" : "#8fc7ff";
          
          const bg = isSelected ? `color-mix(in srgb, ${color} 20%, transparent)` : (isCleared ? "transparent" : `color-mix(in srgb, ${color} 10%, transparent)`);
          const borderCol = isSelected ? color : (isCleared ? theme.colors.border : `color-mix(in srgb, ${color} 30%, transparent)`);

          return (
            <div key={a.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div
                onClick={() => onAlarmClick(a)}
                style={{
                  display: "grid",
                  gridTemplateColumns: "135px 8px 1fr auto",
                  alignItems: "center",
                  gap: 12,
                  padding: "6px 8px",
                  background: bg,
                  border: `1px solid ${borderCol}`,
                  borderRadius: 6,
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                <div style={{ fontFamily: "'IBM Plex Mono', monospace", color: theme.colors.textSecondary ?? "#8fa0b8", fontSize: 11 }}>
                  {fmtDate(a.raised_at)}
                </div>
                <div style={{
                  width: 8, height: 8, borderRadius: 999,
                  background: isCleared ? "transparent" : color,
                  border: `2px solid ${color}`,
                  boxShadow: isCleared ? "none" : `0 0 6px ${color}`
                }} />
                <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "flex", flexDirection: "column", gap: 2 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontWeight: 600, color: theme.colors.textPrimary }}>{a.alarm_type}</span>
                    <span style={{ opacity: 0.7, fontSize: 11, color: theme.colors.textSecondary }}>{a.device_name}</span>
                  </div>
                  <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>
                    {isCleared ? "Alarm Cleared" : "Alarm Active"}
                  </div>
                </div>
                <StatusPill status={isCleared ? "cleared" : "active"} label={a.status} />
              </div>

              {isSelected && (
                <div style={{
                  padding: "10px 14px",
                  background: "rgba(255,255,255,0.03)",
                  border: `1px solid ${color}4d`,
                  borderRadius: 6,
                  fontSize: 12,
                  marginLeft: 12,
                }}>
                  <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: color, textTransform: "uppercase", letterSpacing: "0.05em" }}>Context Information</div>
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, lineHeight: 1.6 }}>
                    <tbody>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4, width: "120px" }}>Severity</td><td style={{ fontWeight: 600, color }}>{a.severity}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Category</td><td style={{ fontWeight: 500 }}>{a.category}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Point</td><td style={{ fontWeight: 600 }}>{a.point}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Latitude</td><td style={{ fontWeight: 500, fontFamily: "monospace" }}>{a.latitude != null ? a.latitude.toFixed(6) : "—"}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Longitude</td><td style={{ fontWeight: 500, fontFamily: "monospace" }}>{a.longitude != null ? a.longitude.toFixed(6) : "—"}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Altitude</td><td style={{ fontWeight: 500 }}>{a.altitude != null ? `${a.altitude.toFixed(1)} m` : "—"}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>Sensor Dist.</td><td style={{ fontWeight: 500 }}>{a.location_distance_m != null ? `${a.location_distance_m.toFixed(1)} m` : "—"}</td></tr>
                      <tr><td style={{ color: "#a0aec0", paddingBottom: 4 }}>SDK Trace</td><td style={{ fontWeight: 500, fontFamily: "monospace" }}>{a.sdk_message_type || "—"}</td></tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
      
      {/* Pagination Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, padding: "8px 0", borderTop: `1px solid ${theme.colors.border}`, fontSize: 12 }}>
        <button 
          disabled={page === 0} 
          onClick={() => setPage(page - 1)}
          style={{ padding: "4px 8px", background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 4, cursor: page === 0 ? "not-allowed" : "pointer", opacity: page === 0 ? 0.5 : 1, color: theme.colors.textPrimary }}
        >
          Previous
        </button>
        <div style={{ color: theme.colors.textSecondary }}>
          Page {page + 1} of {totalPages === 0 ? 1 : totalPages}
        </div>
        <button 
          disabled={page >= totalPages - 1} 
          onClick={() => setPage(page + 1)}
          style={{ padding: "4px 8px", background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 4, cursor: page >= totalPages - 1 ? "not-allowed" : "pointer", opacity: page >= totalPages - 1 ? 0.5 : 1, color: theme.colors.textPrimary }}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function DeviceSummary({
  pidsAssets,
  selectedPidsAssetIds,
  healths,
}: {
  pidsAssets: any[];
  selectedPidsAssetIds: string[];
  healths: PIDSModuleHealth[];
}) {
  const { theme } = useTheme();
  
  return (
    <table
      style={{
        width: "100%",
        borderCollapse: "collapse",
        fontSize: 11,
      }}
    >
      <thead>
        <tr>
          {["Device", "Host", "Status"].map((h) => (
            <th
              key={h}
              style={{
                textAlign: "left",
                padding: "6px 8px",
                borderBottom: `1px solid ${theme.colors.border}`,
                fontSize: 10,
                letterSpacing: 1,
                color: theme.colors.textSecondary ?? "#8fa0b8",
                textTransform: "uppercase",
              }}
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {pidsAssets.length === 0 && (
          <tr>
            <td
              colSpan={3}
              style={{
                padding: 12,
                textAlign: "center",
                fontSize: 11,
                color: theme.colors.textSecondary ?? "#8fa0b8",
              }}
            >
              No PIDS assets registered.
            </td>
          </tr>
        )}
        {pidsAssets.map((asset, index) => {
          
          let statusText = "OFFLINE";
          let statusTone: "neutral" | "healthy" | "critical" | "warning" = "neutral";
          
          // If asset is INACTIVE in admin, always show as Offline
          if (asset.status === "INACTIVE") {
            statusText = "OFFLINE (INACTIVE)";
            statusTone = "neutral";
          } else if (healths[index]) {
            const state = healths[index].connection.state;
            if (state === "connected") {
              statusText = "CONNECTED";
              statusTone = "healthy";
            } else {
              statusText = "DISCONNECTED";
              statusTone = "critical";
            }
          }

          return (
            <tr
              key={asset.id}
              style={{
                borderBottom: `1px solid ${theme.colors.border}`,
              }}
            >
              <td style={{ padding: "5px 8px", fontWeight: 500 }}>{asset.name}</td>
              <td style={{ padding: "5px 8px" }}>
                {asset.ip_address}:{asset.port}
              </td>
              <td style={{ padding: "5px 8px" }}>
                <StatusPill 
                  status={statusTone === "healthy" ? "active" : statusTone === "critical" ? "alarm" : "offline"} 
                  label={statusText} 
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ── styles ────────────────────────────────────────────────────────── */

function sectionLabel(theme: any): React.CSSProperties {
  return {
    fontSize: 10,
    letterSpacing: 1.2,
    color: theme.colors.textSecondary ?? "#8fa0b8",
    textTransform: "uppercase",
    marginBottom: 6,
    paddingBottom: 4,
    borderBottom: `1px solid ${theme.colors.border}`,
  };
}

function iconBtn(theme: any): React.CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "4px 8px",
    background: theme.colors.background,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: 4,
    color: "inherit",
    cursor: "pointer",
    fontSize: 10,
    letterSpacing: 0.4,
  };
}
