/**
 * Overview — the operator's primary working screen.
 *
 * Layout:
 *  ┌────────────────────────────────────────────────────────────┐
 *  │ KPI strip                                                   │
 *  ├──────────────────────────────┬─────────────────────────────┤
 *  │ PIDS Admin Device Summary    │ Perimeter Map               │
 *  ├──────────────────────────────┴─────────────────────────────┤
 *  │ Recent Alarm Timeline (full width)                         │
 *  └────────────────────────────────────────────────────────────┘
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { RefreshCw } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import {
  pidsAlarms,
  pidsAckAlarm,
  pidsDashboard,
  pidsDevices,
  pidsEvents,
  pidsHealth,
  pidsSync,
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
import TopologyDebugControl, { type TopologyDebugOptions } from "../components/layers/TopologyDebugControl";
import { useZoneConfiguration } from "../hooks/useZoneConfiguration";
import { enrichAlarmWithTopologyCoords } from "../utils/alarmGisMatcher";

const REFRESH_MS = 15000;

function fmtDate(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const seconds = String(d.getSeconds()).padStart(2, "0");
  const ampm = hours >= 12 ? "pm" : "am";
  hours = hours % 12;
  hours = hours ? hours : 12;
  const strHours = String(hours).padStart(2, "0");
  return `${day}/${month}/${year}, ${strHours}:${minutes}:${seconds} ${ampm}`;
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
  headerLeft?: React.ReactNode;
}

export default function OverviewTab({ pidsAssets, allPidsAssets, onOpenDevice, onFocusAlarm, headerLeft }: Props) {
  const { theme } = useTheme();
  const [summary, setSummary] = useState<PIDSDashboard | null>(null);
  const [alarms, setAlarms] = useState<PIDSAlarm[]>([]);
  const [devices, setDevices] = useState<PIDSDevice[]>([]);
  const [events, setEvents] = useState<PIDSEventItem[]>([]);
  const [healthMap, setHealthMap] = useState<Record<string, PIDSModuleHealth>>({});
  const [focusDeviceId, setFocusDeviceId] = useState<string | null>(null);

  const [timelineAlarms, setTimelineAlarms] = useState<PIDSAlarm[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [serverFetchedCount, setServerFetchedCount] = useState(0);
  const [hasMoreTimeline, setHasMoreTimeline] = useState(false);

  const { alarmUI, setAlarmUI, triggerMapReset } = usePIDSStore();
  const live = usePIDSStore((s) => s.liveAlarms);
  const selectedPidsAssetIds = usePIDSStore((s) => s.selectedPidsAssetIds);
  const { config: zoneConfig } = useZoneConfiguration(selectedPidsAssetIds);

  const [debugOptions, setDebugOptions] = useState<TopologyDebugOptions>({
    showPoints: true,
    showLabels: true,
  });

  const selectedAssetIdsKey = useMemo(() => (selectedPidsAssetIds || []).slice().sort().join(","), [selectedPidsAssetIds]);
  const allAssetIdsKey = useMemo(() => (allPidsAssets || []).map(a => a.id).sort().join(","), [allPidsAssets]);

  const load = useCallback(async () => {
    if (selectedPidsAssetIds.length === 0) {
      setSummary(null);
      setAlarms([]);
      setDevices([]);
      setEvents([]);
      setHealthMap({});
      return;
    }
    const targetAssetIds = selectedPidsAssetIds;
    const [d, a, dev, evts, ...hRes] = await Promise.all([
      pidsDashboard(targetAssetIds[0]),
      pidsAlarms({ limit: 30, status: "ACTIVE", asset_ids: targetAssetIds }),
      pidsDevices({ limit: 500, asset_ids: targetAssetIds }),
      pidsEvents({ limit: 20, asset_ids: targetAssetIds }),
      ...(allPidsAssets || []).map(asset => pidsHealth([asset.id])),
    ]);
    setSummary(d.data);
    setAlarms(a.data.items);
    setDevices(dev.data.items);
    setEvents(evts.data.items);
    const newHealthMap: Record<string, PIDSModuleHealth> = {};
    (allPidsAssets || []).forEach((asset, idx) => {
      if (hRes[idx]?.data) {
        newHealthMap[asset.id] = hRes[idx].data;
      }
    });
    setHealthMap(newHealthMap);
  }, [selectedAssetIdsKey, allAssetIdsKey]);

  const realtimeAlarms = usePIDSStore((s) => s.realtimeAlarms);
  const removeRealtimeAlarms = usePIDSStore((s) => s.removeRealtimeAlarms);
  const clearRealtimeAlarms = usePIDSStore((s) => s.clearRealtimeAlarms);

  const loadTimeline = useCallback(async () => {
    if (selectedPidsAssetIds.length === 0) {
      setTimelineAlarms([]);
      setTimelineTotal(0);
      setServerFetchedCount(0);
      setHasMoreTimeline(false);
      clearRealtimeAlarms();
      return;
    }
    setTimelineLoading(true);
    try {
      const params: any = {
        limit: 10,
        offset: 0,
        asset_ids: selectedPidsAssetIds,
      };
      const res = await pidsAlarms(params);
      const items = res.data.items ?? [];
      const total = res.data.meta?.total ?? 0;
      setTimelineAlarms(items);
      setTimelineTotal(total);
      setServerFetchedCount(items.length);
      setHasMoreTimeline(items.length > 0 && items.length < total);
      removeRealtimeAlarms(items.map((a) => a.id));
    } catch (err) {
      console.error("Failed to load initial timeline alarms:", err);
    } finally {
      setTimelineLoading(false);
    }
  }, [selectedAssetIdsKey, removeRealtimeAlarms, clearRealtimeAlarms]);

  const handleLoadMoreTimeline = useCallback(async () => {
    if (timelineLoading || selectedPidsAssetIds.length === 0 || !hasMoreTimeline) return;
    setTimelineLoading(true);
    try {
      const params: any = {
        limit: 10,
        offset: serverFetchedCount,
        asset_ids: selectedPidsAssetIds,
      };
      const res = await pidsAlarms(params);
      const items = res.data.items ?? [];
      const total = res.data.meta?.total ?? timelineTotal;
      setTimelineAlarms((prev) => {
        const existingIds = new Set(prev.map((a) => a.id));
        const incoming = items.filter((a) => !existingIds.has(a.id));
        return [...prev, ...incoming];
      });
      const nextFetchedCount = serverFetchedCount + items.length;
      setServerFetchedCount(nextFetchedCount);
      setTimelineTotal(total);
      setHasMoreTimeline(items.length > 0 && nextFetchedCount < total);
      removeRealtimeAlarms(items.map((a) => a.id));
    } catch (err) {
      console.error("Failed to load more timeline alarms:", err);
    } finally {
      setTimelineLoading(false);
    }
  }, [timelineLoading, selectedPidsAssetIds, hasMoreTimeline, serverFetchedCount, timelineTotal, removeRealtimeAlarms]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const handleSyncAll = useCallback(async () => {
    try {
      if (selectedPidsAssetIds.length > 0) {
        await pidsSync(selectedPidsAssetIds);
      }
    } catch (e) {
      console.error("PIDS sync error:", e);
    }
    await Promise.all([load(), loadTimeline()]);
  }, [selectedPidsAssetIds, load, loadTimeline]);

  const handleRefresh = () => {
    handleSyncAll();
    setFocusDeviceId(null);
    setAlarmUI({ focusedAlarmId: null, focusedPoint: null, showAllAlarms: false });
    triggerMapReset();
  };

  const feed = useMemo(() => {
    if (selectedPidsAssetIds.length === 0) return [];
    const selectedSet = new Set(selectedPidsAssetIds);
    const ids = new Set(live.map((a) => a.id));
    return [...live, ...alarms.filter((a) => !ids.has(a.id))]
      .filter((a) => a.status === "ACTIVE")
      .filter((a) => {
        if (a.asset_id && !selectedSet.has(a.asset_id)) return false;
        return true;
      })
      .slice(0, 60);
  }, [live, alarms, selectedPidsAssetIds]);

  const statusOverrides = usePIDSStore((s) => s.statusOverrides) || {};

  const displayTimelineAlarms = useMemo(() => {
    if (selectedPidsAssetIds.length === 0) return [];
    const selectedSet = new Set(selectedPidsAssetIds);
    const allowedUnitIds = new Set<number>();
    for (const ast of (allPidsAssets || [])) {
      if (selectedSet.has(ast.id) && ast.port) {
        allowedUnitIds.add(ast.port - 849);
      }
    }

    // 1. Update existing timeline alarms with latest state from WebSocket (status, ack, clear)
    const updatedTimeline = timelineAlarms.map((a) => {
      const override = statusOverrides[a.id];
      if (override) {
        return { ...a, ...override };
      }
      return a;
    });

    // 2. Real-time additions: only dynamic alarms received via WebSocket matching active asset selection
    const existingIds = new Set(timelineAlarms.map((a) => a.id));
    const liveAdditions = realtimeAlarms
      .filter((a) => {
        if (existingIds.has(a.id)) return false;
        if (a.asset_id) {
          return selectedSet.has(a.asset_id);
        }
        if (a.network_manager_id != null) {
          return allowedUnitIds.has(a.network_manager_id);
        }
        return true;
      })
      .map((a) => {
        const override = statusOverrides[a.id];
        return override ? { ...a, ...override } : a;
      });

    const allCurrentIds = new Set([...liveAdditions, ...updatedTimeline].map((a) => a.id));
    let focusedAddition: PIDSAlarm[] = [];
    if (alarmUI.focusedAlarmId && !allCurrentIds.has(alarmUI.focusedAlarmId)) {
      const activeAlarm = feed.find((a) => a.id === alarmUI.focusedAlarmId);
      if (activeAlarm) {
        const override = statusOverrides[activeAlarm.id];
        focusedAddition = [override ? { ...activeAlarm, ...override } : activeAlarm];
      }
    }

    const rawAlarms = [...focusedAddition, ...liveAdditions, ...updatedTimeline];
    return rawAlarms.map((alarm) => {
      const device = devices.find((d) => d.id === alarm.device_id);
      return enrichAlarmWithTopologyCoords(
        alarm,
        zoneConfig,
        device?.asset_id || alarm.asset_id,
        device
      );
    });
  }, [
    timelineAlarms,
    realtimeAlarms,
    statusOverrides,
    selectedPidsAssetIds,
    allPidsAssets,
    alarmUI.focusedAlarmId,
    feed,
    zoneConfig,
    devices,
  ]);

  const displayTimelineTotal = useMemo(() => {
    if (selectedPidsAssetIds.length === 0) return 0;
    const selectedSet = new Set(selectedPidsAssetIds);
    const allowedUnitIds = new Set<number>();
    for (const ast of (allPidsAssets || [])) {
      if (selectedSet.has(ast.id) && ast.port) {
        allowedUnitIds.add(ast.port - 849);
      }
    }

    const existingIds = new Set(timelineAlarms.map((a) => a.id));
    const liveAdditionsCount = realtimeAlarms.filter((a) => {
      if (existingIds.has(a.id)) return false;
      if (a.asset_id) return selectedSet.has(a.asset_id);
      if (a.network_manager_id != null) return allowedUnitIds.has(a.network_manager_id);
      return true;
    }).length;
    return timelineTotal + liveAdditionsCount;
  }, [timelineTotal, timelineAlarms, realtimeAlarms, selectedPidsAssetIds, allPidsAssets]);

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
    if (Object.keys(healthMap).length === 0 && selectedPidsAssetIds.length > 0) return [];

    // PIDS Status — based on ACTIVE assets (those with health entries)
    let connectedCount = 0;
    let disconnectedCount = 0;
    const assetStatuses = selectedPidsAssetIds.map((assetId) => {
      const asset = (allPidsAssets || []).find(a => a.id === assetId) || (pidsAssets || []).find(a => a.id === assetId);
      const isConnected = healthMap[assetId]?.connection?.state === "connected";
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
        const asset = (allPidsAssets || []).find(a => a.id === assetId) || (pidsAssets || []).find(a => a.id === assetId);
        return {
          asset,
          isConnected: healthMap[assetId]?.connection?.state === "connected",
        };
      })
      .filter(({ asset, isConnected }) => {
        if (!asset || !isConnected) return false;
        const unitId = asset.port ? asset.port - 849 : 1;
        return !activeAlarmUnitIds.has(unitId);
      });
    const healthyDevicesCount = healthyAssets.length;

    // Total Devices — count all admin-registered assets (both ACTIVE and INACTIVE)
    const totalDevicesCount = (allPidsAssets || []).length;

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
      },
      {
        label: "Total Devices",
        value: totalDevicesCount,
        tone: "neutral",
      },
      { label: "Active Alarms", value: activeCount, tone: activeTone },
      { label: "Critical Alarms", value: criticalCount, tone: criticalCount > 0 ? "critical" : "neutral" },
    ];
  }, [healthMap, selectedPidsAssetIds, pidsAssets, allPidsAssets, feed, devices]);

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

  const handleAcknowledgeAlarm = async (alarmId: string) => {
    try {
      await pidsAckAlarm(alarmId);
      setTimelineAlarms((prev) =>
        prev.map((a) =>
          a.id === alarmId
            ? { ...a, status: "ACKNOWLEDGED", acknowledged_at: new Date().toISOString() }
            : a
        )
      );
      await load();
    } catch (err) {
      console.error("Failed to acknowledge PIDS alarm:", err);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        height: "100%",
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      {/* ── Unified Top Bar: Header (Title + Asset Selector) + 5 KPI Cards ── */}
      <div
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: 6,
          flexShrink: 0,
          width: "100%",
        }}
      >
        <div style={{ flex: "0 0 auto", display: "flex", alignItems: "center" }}>
          {headerLeft}
        </div>

        {topKpis.map((k) => (
          <div
            key={k.label}
            onClick={k.onClick}
            style={{ flex: 1, minWidth: 0, cursor: k.onClick ? "pointer" : "default", height: "100%" }}
            title={k.tooltip}
          >
            <KPICard
              stat={{ label: k.label, value: k.value, trend: null, delta: null, tone: k.tone }}
            />
          </div>
        ))}
      </div>

      {/* ── Top Section: Two-Column Layout (Left: Device Summary, Right: Perimeter Map) ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "clamp(200px, 16vw, 240px) 1fr",
          gap: 8,
          flex: 1,
          minHeight: 0,
        }}
      >
        {/* TOP LEFT: PIDS Admin Device Summary */}
        <Panel
          title="PIDS Admin Device Summary"
          style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}
          bodyStyle={{ display: "flex", flexDirection: "column", minHeight: 0, padding: 0, overflow: "hidden" }}
        >
          <DeviceSummary
            pidsAssets={allPidsAssets}
            selectedPidsAssetIds={selectedPidsAssetIds}
            healthMap={healthMap}
          />
        </Panel>

        {/* TOP RIGHT: Full-Height Perimeter Map */}
        <div
          style={{
            height: "100%",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Panel
            title="Perimeter Map"
            action={
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <TopologyDebugControl options={debugOptions} onChange={setDebugOptions} />
                <button
                  onClick={handleRefresh}
                  title="Refresh and Reset Map"
                  style={iconBtn(theme)}
                >
                  <RefreshCw size={12} />
                </button>
              </div>
            }
            padding={0}
            bodyStyle={{ padding: 0, height: "100%", overflow: "hidden" }}
            style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <PerimeterMap
              devices={devices}
              pidsAssets={pidsAssets}
              alarms={feed}
              alarmedDeviceIds={alarmedDeviceIds}
              focusedDevice={focusedDevice}
              onSelectDevice={onOpenDevice}
              debugOptions={debugOptions}
              config={zoneConfig}
            />
          </Panel>
        </div>
      </div>

      {/* ── Bottom Section: Full-Width Recent Alarm Timeline ── */}
      <Panel
        style={{
          width: "100%",
          height: "clamp(190px, 27vh, 265px)",
          flex: "0 0 auto",
          minHeight: 0,
        }}
        padding={0}
        bodyStyle={{
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          overflow: "hidden",
          padding: 0,
        }}
      >
        <AlarmTimeline
          alarms={displayTimelineAlarms}
          total={displayTimelineTotal}
          hasMore={hasMoreTimeline}
          isLoading={timelineLoading}
          onLoadMore={handleLoadMoreTimeline}
          focusedAlarmId={alarmUI.focusedAlarmId}
          onAlarmClick={handleAlarmClick}
          onAcknowledgeAlarm={handleAcknowledgeAlarm}
          onSync={handleSyncAll}
          allPidsAssets={allPidsAssets}
        />
      </Panel>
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

const PIDS_TIMELINE_COLUMNS = [
  { id: "TIMESTAMP", label: "Timestamp" },
  { id: "SOURCE", label: "Source / Unit" },
  { id: "ALARM", label: "Alarm" },
  { id: "DEVICE", label: "Device / Sensor" },
  { id: "SEVERITY", label: "Severity" },
  { id: "POINT", label: "Point" },
  { id: "LATITUDE", label: "Latitude" },
  { id: "LONGITUDE", label: "Longitude" },
  { id: "ALTITUDE", label: "Altitude" },
  { id: "DISTANCE", label: "Sensor Distance" },
  { id: "STATUS", label: "Status" },
  { id: "ACTION", label: "Action" },
];

const DEFAULT_PIDS_COLUMNS = PIDS_TIMELINE_COLUMNS.reduce(
  (acc, col) => ({ ...acc, [col.id]: true }),
  {} as Record<string, boolean>
);

function AlarmTimeline({
  alarms,
  total,
  hasMore,
  isLoading,
  onLoadMore,
  focusedAlarmId,
  onAlarmClick,
  onAcknowledgeAlarm,
  onSync,
  allPidsAssets,
}: {
  alarms: PIDSAlarm[];
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
  focusedAlarmId: string | null;
  onAlarmClick: (a: PIDSAlarm) => void;
  onAcknowledgeAlarm?: (alarmId: string) => void;
  onSync: () => void;
  allPidsAssets?: any[];
}) {
  const { theme } = useTheme();
  const isDark = theme.mode === "dark";

  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(DEFAULT_PIDS_COLUMNS);
  const [showColMenu, setShowColMenu] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const colors = useMemo(
    () => ({
      bg: isDark ? "#060d1a" : "#f5f7fb",
      border: isDark ? "#0e2a45" : "#d6dee8",
      text: isDark ? "#e2f0ff" : "#111827",
      muted: isDark ? "#8ba3c0" : "#374151",
      headerBg: isDark ? "rgba(0,229,255,0.04)" : "#eef2ff",
      rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f3f4f6",
      primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
    }),
    [isDark, theme]
  );

  useEffect(() => {
    if (focusedAlarmId) {
      const rowEl = document.getElementById(`pids-timeline-row-${focusedAlarmId}`);
      if (rowEl) {
        rowEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }, [focusedAlarmId]);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    const openUp = spaceBelow < 300 && spaceAbove > spaceBelow;

    setPopoverStyle({
      position: "fixed",
      left: Math.max(10, rect.right - 165),
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      zIndex: 9999,
      width: 165,
      background: colors.bg,
      border: `1px solid ${colors.border}`,
      borderRadius: 6,
      padding: 8,
      display: "flex",
      flexDirection: "column",
      gap: 6,
      boxShadow: "0 4px 16px rgba(0,0,0,0.45)",
      maxHeight: "min(400px, 60vh)",
      overflowY: "auto",
    });
  }, [colors]);

  useEffect(() => {
    if (showColMenu) {
      updatePosition();
      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);
      return () => {
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [showColMenu, updatePosition]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setShowColMenu(false);
      }
    };
    if (showColMenu) {
      document.addEventListener("mousedown", handleClick);
    }
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showColMenu]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      {/* Combined Header Row: Left: RECENT ALARM TIMELINE, Right: Filter, Sync */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          background: theme.colors.surfaceAlt ?? "#0c172e",
          borderBottom: `1px solid ${theme.colors.border}`,
          gap: 8,
          flexWrap: "wrap",
          flexShrink: 0,
        }}
      >
        {/* Left: RECENT ALARM TIMELINE Title */}
        <div
          style={{
            fontSize: 10,
            letterSpacing: 1.4,
            fontWeight: 600,
            color: theme.colors.textSecondary ?? "#8fa0b8",
            textTransform: "uppercase",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          Recent Alarm Timeline
        </div>

        {/* Right: Column Visibility Filter Popover + Sync */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>

          {/* Column Visibility / Filter Popover Button (FrequencyTable Pattern) */}
          <div style={{ position: "relative" }}>
            <button
              ref={buttonRef}
              onClick={() => setShowColMenu((p) => !p)}
              title="Filter visible columns"
              style={{
                background: showColMenu
                  ? theme.mode === "light"
                    ? `${colors.primary}15`
                    : "rgba(0, 229, 255, 0.15)"
                  : "#0e182e",
                border: `1px solid ${showColMenu
                    ? theme.mode === "light"
                      ? colors.primary
                      : "#00e5ff"
                    : "rgba(56, 189, 248, 0.2)"
                  }`,
                color: theme.mode === "light" ? colors.primary : "#00e5ff",
                padding: "2px 8px",
                borderRadius: 3,
                cursor: "pointer",
                fontSize: 10,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                transition: "all 0.15s ease",
              }}
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
              </svg>
              Filter {showColMenu ? "⥣" : "⥣"}
            </button>
            {showColMenu &&
              createPortal(
                <div ref={dropdownRef} style={popoverStyle}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: colors.primary,
                      letterSpacing: "0.5px",
                      textTransform: "uppercase",
                      paddingBottom: 4,
                      borderBottom: `1px solid ${colors.border}`,
                    }}
                  >
                    Columns
                  </div>
                  {PIDS_TIMELINE_COLUMNS.map((col) => (
                    <label
                      key={col.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 11,
                        color: visibleCols[col.id] ? colors.text : colors.muted,
                        cursor: "pointer",
                        userSelect: "none",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={!!visibleCols[col.id]}
                        onChange={(e) =>
                          setVisibleCols((prev) => ({
                            ...prev,
                            [col.id]: e.target.checked,
                          }))
                        }
                        style={{ cursor: "pointer", accentColor: "#00e5ff" }}
                      />
                      {col.label}
                    </label>
                  ))}
                  <div
                    style={{
                      borderTop: `1px solid ${colors.border}`,
                      paddingTop: 4,
                      marginTop: 2,
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <button
                      onClick={() => setVisibleCols(DEFAULT_PIDS_COLUMNS)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#38bdf8",
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: "2px 0",
                      }}
                    >
                      Reset Defaults
                    </button>
                    <button
                      onClick={() =>
                        setVisibleCols(
                          PIDS_TIMELINE_COLUMNS.reduce(
                            (acc, col) => ({ ...acc, [col.id]: true }),
                            {} as Record<string, boolean>
                          )
                        )
                      }
                      style={{
                        background: "transparent",
                        border: "none",
                        color: colors.muted,
                        fontSize: 10,
                        cursor: "pointer",
                        padding: "2px 0",
                      }}
                    >
                      Select All
                    </button>
                  </div>
                </div>,
                document.body
              )}
          </div>

          <button
            onClick={onSync}
            title="Sync alarms"
            style={{
              background: "#0e182e",
              border: "1px solid rgba(56, 189, 248, 0.2)",
              borderRadius: 3,
              padding: "2px 6px",
              color: "#94a3b8",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 3,
              fontSize: 10,
            }}
          >
            <RefreshCw size={10} className={isLoading ? "animate-spin" : ""} />
            Sync
          </button>
        </div>
      </div>

      {/* Table Container */}
      <div style={{ flex: 1, overflowY: "auto", overflowX: "auto", minHeight: 0 }}>
        {alarms.length === 0 ? (
          <div style={{ display: "flex", flexDirection: "column", height: "100%", justifyContent: "center", alignItems: "center", padding: "16px 0" }}>
            <div style={{ fontSize: 11, opacity: 0.6, color: "#94a3b8", textAlign: "center" }}>
              {isLoading ? "Loading alarms..." : "No alarms in the current window."}
            </div>
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, textAlign: "left", whiteSpace: "nowrap" }}>
            <thead>
              <tr
                style={{
                  background: "#0a1324",
                  borderBottom: "1px solid rgba(56, 189, 248, 0.15)",
                  color: "#94a3b8",
                  fontSize: 10,
                  fontFamily: "monospace",
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  position: "sticky",
                  top: 0,
                  zIndex: 1,
                }}
              >
                {visibleCols["TIMESTAMP"] && <th style={{ padding: "5px 8px" }}>TIMESTAMP</th>}
                {visibleCols["SOURCE"] && <th style={{ padding: "5px 8px" }}>SOURCE / UNIT</th>}
                {visibleCols["ALARM"] && <th style={{ padding: "5px 8px" }}>ALARM</th>}
                {visibleCols["DEVICE"] && <th style={{ padding: "5px 8px" }}>DEVICE / SENSOR</th>}
                {visibleCols["SEVERITY"] && <th style={{ padding: "5px 8px" }}>SEVERITY</th>}
                {visibleCols["POINT"] && <th style={{ padding: "5px 8px" }}>POINT</th>}
                {visibleCols["LATITUDE"] && <th style={{ padding: "5px 8px" }}>LATITUDE</th>}
                {visibleCols["LONGITUDE"] && <th style={{ padding: "5px 8px" }}>LONGITUDE</th>}
                {visibleCols["ALTITUDE"] && <th style={{ padding: "5px 8px" }}>ALTITUDE</th>}
                {visibleCols["DISTANCE"] && <th style={{ padding: "5px 8px" }}>SENSOR DIST.</th>}
                {visibleCols["STATUS"] && <th style={{ padding: "5px 8px" }}>STATUS</th>}
                {visibleCols["ACTION"] && <th style={{ padding: "5px 8px", textAlign: "right" }}>ACTION</th>}
              </tr>
            </thead>
            <tbody>
              {alarms.map((a) => {
                const isSelected = focusedAlarmId === a.id;
                const isAcked = !!a.acknowledged_at || a.status === "ACKNOWLEDGED";
                const isPhysicallyCleared = !!a.cleared_at || a.status === "CLEARED";

                let showPill = true;
                let pillLabel: string = a.status;
                let pillStatus: "active" | "cleared" | "warning" | "offline" = "active";
                let color = "#8fc7ff";

                if (isPhysicallyCleared && isAcked) {
                  pillLabel = "CLEARED";
                  pillStatus = "cleared";
                  showPill = true;
                  color = "#4dd884";
                } else if (isPhysicallyCleared && !isAcked) {
                  pillLabel = "CLEARED (UNACK)";
                  pillStatus = "warning";
                  showPill = true;
                  color = "#f0c14b";
                } else if (!isPhysicallyCleared && isAcked) {
                  pillLabel = "ACKNOWLEDGED";
                  pillStatus = "warning";
                  showPill = true;
                  color = "#f59e0b";
                } else {
                  pillLabel = "ACTIVE";
                  pillStatus = "active";
                  showPill = true;
                  color =
                    a.severity === "CRITICAL" ? "#ff5a5a" :
                      a.severity === "MAJOR" ? "#ffb03a" :
                        a.severity === "MINOR" ? "#ffd54a" :
                          a.severity === "WARNING" ? "#f0c14b" : "#8fc7ff";
                }

                return (
                  <tr
                    key={a.id}
                    id={`pids-timeline-row-${a.id}`}
                    onClick={() => onAlarmClick(a)}
                    style={{
                      borderBottom: "1px solid rgba(56, 189, 248, 0.08)",
                      background: isSelected ? (isDark ? "rgba(0, 229, 255, 0.16)" : "rgba(2, 132, 199, 0.14)") : "transparent",
                      boxShadow: isSelected ? "inset 3px 0 0 #00e5ff" : "none",
                      cursor: "pointer",
                      transition: "background 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = "rgba(0, 229, 255, 0.04)";
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = isSelected ? (isDark ? "rgba(0, 229, 255, 0.16)" : "rgba(2, 132, 199, 0.14)") : "transparent";
                    }}
                  >
                    {visibleCols["TIMESTAMP"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "'IBM Plex Mono', monospace", color: theme.colors.textSecondary ?? "#8fa0b8", fontSize: 10 }}>
                        {fmtDate(a.raised_at)}
                      </td>
                    )}
                    {visibleCols["SOURCE"] && (
                      <td style={{ padding: "5px 8px", color: theme.colors.textSecondary ?? "#94a3b8", fontSize: 10, fontFamily: "'IBM Plex Mono', monospace" }}>
                        {(() => {
                          if (a.asset_id && allPidsAssets) {
                            const found = allPidsAssets.find((ast: any) => ast.id === a.asset_id);
                            if (found) return `${found.name} (Unit ${a.network_manager_id ?? (found.port ? found.port - 849 : "")})`;
                          }
                          if (a.network_manager_id != null) {
                            if (allPidsAssets) {
                              const found = allPidsAssets.find((ast: any) => (ast.port - 849) === a.network_manager_id);
                              if (found) return `${found.name} (Unit ${a.network_manager_id})`;
                            }
                            return `Unit ${a.network_manager_id}`;
                          }
                          return "—";
                        })()}
                      </td>
                    )}
                    {visibleCols["ALARM"] && (
                      <td style={{ padding: "5px 8px", fontWeight: 700, color: color }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 999,
                              background: isPhysicallyCleared && isAcked ? "transparent" : color,
                              border: `1px solid ${color}`,
                              boxShadow: isPhysicallyCleared && isAcked ? "none" : `0 0 5px ${color}`,
                              flexShrink: 0,
                            }}
                          />
                          {a.alarm_type}
                        </span>
                      </td>
                    )}
                    {visibleCols["DEVICE"] && (
                      <td style={{ padding: "5px 8px", color: "#cbd5e1", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 140 }} title={a.device_name || undefined}>
                        {a.device_name || "—"}
                      </td>
                    )}
                    {visibleCols["SEVERITY"] && (
                      <td style={{ padding: "5px 8px" }}>
                        <span
                          style={{
                            padding: "2px 6px",
                            borderRadius: 3,
                            background: `color-mix(in srgb, ${color} 15%, transparent)`,
                            border: `1px solid color-mix(in srgb, ${color} 35%, transparent)`,
                            color: color,
                            fontSize: 10,
                            fontWeight: 700,
                            fontFamily: "monospace",
                          }}
                        >
                          {a.severity}
                        </span>
                      </td>
                    )}
                    {visibleCols["POINT"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: 10, color: "#cbd5e1" }}>
                        {a.point != null ? `Point ${a.point}` : "—"}
                      </td>
                    )}
                    {visibleCols["LATITUDE"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: 10, color: "#94a3b8" }}>
                        {a.latitude != null ? a.latitude.toFixed(6) : "—"}
                      </td>
                    )}
                    {visibleCols["LONGITUDE"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: 10, color: "#94a3b8" }}>
                        {a.longitude != null ? a.longitude.toFixed(6) : "—"}
                      </td>
                    )}
                    {visibleCols["ALTITUDE"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: 10, color: "#94a3b8" }}>
                        {a.altitude != null ? `${a.altitude.toFixed(1)} m` : "—"}
                      </td>
                    )}
                    {visibleCols["DISTANCE"] && (
                      <td style={{ padding: "5px 8px", fontFamily: "monospace", fontSize: 10, color: "#cbd5e1" }}>
                        {a.location_distance_m != null ? `${a.location_distance_m.toFixed(1)} m` : "—"}
                      </td>
                    )}
                    {visibleCols["STATUS"] && (
                      <td style={{ padding: "5px 8px" }}>
                        {showPill && <StatusPill status={pillStatus} label={pillLabel} />}
                      </td>
                    )}
                    {visibleCols["ACTION"] && (
                      <td style={{ padding: "5px 8px", textAlign: "right" }}>
                        {!isAcked && onAcknowledgeAlarm ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onAcknowledgeAlarm(a.id);
                            }}
                            style={{
                              padding: "2px 8px",
                              borderRadius: 4,
                              border: "1px solid rgba(245, 158, 11, 0.4)",
                              background: "rgba(245, 158, 11, 0.12)",
                              color: "#fbbf24",
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: "pointer",
                              textTransform: "uppercase",
                              letterSpacing: "0.03em",
                            }}
                            title="Acknowledge this alarm"
                          >
                            Acknowledge
                          </button>
                        ) : (
                          <span style={{ fontSize: 10, color: "#64748b", fontFamily: "monospace" }}>—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Load More Controls - Fixed footer matching DF & Alert pattern */}
      {hasMore ? (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            paddingTop: 4,
            marginTop: 2,
            borderTop: `1px solid rgba(56, 189, 248, 0.12)`,
            flexShrink: 0,
          }}
        >
          <button
            disabled={isLoading}
            onClick={onLoadMore}
            style={{
              padding: "3px 14px",
              borderRadius: 3,
              border: "1px solid rgba(56, 189, 248, 0.3)",
              background: "rgba(15, 23, 42, 0.8)",
              color: "#38bdf8",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.4px",
              cursor: isLoading ? "not-allowed" : "pointer",
              opacity: isLoading ? 0.6 : 1,
              transition: "all 0.2s ease",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
            }}
          >
            {isLoading && <RefreshCw size={10} className="animate-spin" />}
            <span>{isLoading ? "LOADING..." : `LOAD MORE (Showing ${alarms.length} of ${Math.max(total, alarms.length)})`}</span>
          </button>
        </div>
      ) : (
        (total > 0 || alarms.length > 0) && (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              paddingTop: 3,
              marginTop: 2,
              borderTop: `1px solid rgba(56, 189, 248, 0.12)`,
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: "0.4px",
              color: theme.colors.textSecondary ?? "#8fa0b8",
              opacity: 0.6,
              flexShrink: 0,
            }}
          >
            ALL ALARMS LOADED ({Math.max(total, alarms.length)})
          </div>
        )
      )}
    </div>
  );
}

const DEVICE_PALETTE = [
  "#f59e0b", // Amber / Orange
  "#a855f7", // Purple
  "#10b981", // Emerald / Green
  "#3b82f6", // Blue
  "#f97316", // Coral
  "#06b6d4", // Cyan
  "#ec4899", // Pink
  "#eab308", // Golden Yellow
];

function DeviceSummary({
  pidsAssets,
  selectedPidsAssetIds,
  healthMap,
}: {
  pidsAssets: any[];
  selectedPidsAssetIds: string[];
  healthMap: Record<string, PIDSModuleHealth>;
}) {
  const { theme } = useTheme();

  if (pidsAssets.length === 0) {
    return (
      <div
        style={{
          padding: "20px 12px",
          textAlign: "center",
          fontSize: 11,
          color: theme.colors.textSecondary ?? "#8fa0b8",
        }}
      >
        No PIDS devices registered.
      </div>
    );
  }

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: "auto",
        overflowX: "hidden",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: 8,
      }}
    >
      {pidsAssets.map((asset, index) => {
        const deviceColor = DEVICE_PALETTE[index % DEVICE_PALETTE.length];
        let statusText = "OFFLINE";
        let pillStatus = "offline";
        let dotColor = "#8f97a8";

        const health = healthMap[asset.id];

        // If asset is INACTIVE in admin, always show as Offline
        if (asset.status === "INACTIVE") {
          statusText = "OFFLINE (INACTIVE)";
          pillStatus = "offline";
          dotColor = "#8f97a8";
        } else if (health) {
          const state = health.connection?.state;
          if (state === "connected") {
            statusText = "CONNECTED";
            pillStatus = "connected";
            dotColor = "#4dd884";
          } else if (state === "reconnecting") {
            statusText = "DISCONNECTED";
            pillStatus = "disconnected";
            dotColor = "#ff6a6a";
          } else if (state === "connecting") {
            statusText = "CONNECTING";
            pillStatus = "connecting";
            dotColor = "#ffc74a";
          } else {
            statusText = "DISCONNECTED";
            pillStatus = "disconnected";
            dotColor = "#ff6a6a";
          }
        }

        return (
          <div
            key={asset.id}
            style={{
              background: "rgba(15, 23, 42, 0.65)",
              border: `1px solid ${deviceColor}80`,
              borderRadius: 8,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              boxShadow: `0 0 10px ${deviceColor}18`,
              transition: "all 0.2s ease",
            }}
          >
            {/* Card Header: Device Name styled like DF Intelligence + Status Dot */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div
                title={asset.name}
                style={{
                  fontWeight: 700,
                  fontSize: 13,
                  color: deviceColor,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  letterSpacing: "0.02em",
                }}
              >
                {asset.name}
              </div>
              <span
                title={statusText}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  background: dotColor,
                  boxShadow: `0 0 6px ${dotColor}`,
                  flexShrink: 0,
                }}
              />
            </div>

            {/* Card Body: IP, Port, Status */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "48px 1fr",
                alignItems: "center",
                rowGap: 4,
                columnGap: 4,
                fontSize: 11,
                lineHeight: 1.4,
              }}
            >
              <span
                style={{
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  fontSize: 11,
                  fontWeight: 500,
                }}
              >
                IP:
              </span>
              <span
                style={{
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontSize: 11,
                  color: theme.colors.textPrimary,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {asset.ip_address || "—"}
              </span>

              <span
                style={{
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  fontSize: 11,
                  fontWeight: 500,
                }}
              >
                Port:
              </span>
              <span
                style={{
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontSize: 11,
                  color: theme.colors.textPrimary,
                }}
              >
                {asset.port ?? "—"}
              </span>

              <span
                style={{
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  fontSize: 11,
                  fontWeight: 500,
                }}
              >
                Status:
              </span>
              <div style={{ display: "flex", alignItems: "center" }}>
                <StatusPill status={pillStatus} label={statusText} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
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

