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

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import {
  pidsAlarms,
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
import LiveAlarmFeed from "../components/LiveAlarmFeed";
import StatusPill from "../components/StatusPill";
import PerimeterMap from "../components/PerimeterMap";
import TopologyDebugControl, {
  TopologyDebugOptions,
} from "../components/layers/TopologyDebugControl";
import ContextInformationPanel from "../components/ContextInformationPanel";

const REFRESH_MS = 15000;

function fmtTime(ts: string | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

interface Props {
  onOpenDevice: (deviceId: string) => void;
  onFocusAlarm?: (alarm: PIDSAlarm) => void;
}

export default function OverviewTab({ onOpenDevice, onFocusAlarm }: Props) {
  const { theme } = useTheme();
  const [summary, setSummary] = useState<PIDSDashboard | null>(null);
  const [alarms, setAlarms] = useState<PIDSAlarm[]>([]);
  const [devices, setDevices] = useState<PIDSDevice[]>([]);
  const [events, setEvents] = useState<PIDSEventItem[]>([]);
  const [health, setHealth] = useState<PIDSModuleHealth | null>(null);
  const [focusDeviceId, setFocusDeviceId] = useState<string | null>(null);

  const { alarmUI, setAlarmUI, triggerMapReset } = usePIDSStore();
  const live = usePIDSStore((s) => s.liveAlarms);

  const load = async () => {
    const [d, a, dev, evts, h] = await Promise.all([
      pidsDashboard(),
      pidsAlarms({ limit: 30, status: "ACTIVE" }),
      pidsDevices({ limit: 500 }),
      pidsEvents({ limit: 20 }),
      pidsHealth(),
    ]);
    setSummary(d.data);
    setAlarms(a.data.items);
    setDevices(dev.data.items);
    setEvents(evts.data.items);
    setHealth(h.data);
  };

  useEffect(() => {
    load();
    const t = window.setInterval(load, REFRESH_MS);
    return () => window.clearInterval(t);
  }, []);

  const handleRefresh = () => {
    load();
    setFocusDeviceId(null);
    setAlarmUI({ focusedAlarmId: null, focusedPoint: null, showAllAlarms: false });
    triggerMapReset();
  };

  const feed = useMemo(() => {
    const ids = new Set(live.map((a) => a.id));
    return [...live, ...alarms.filter((a) => !ids.has(a.id))].slice(0, 60);
  }, [live, alarms]);

  const timelineEvents = usePIDSStore((s) => s.timelineEvents);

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

  const focusedAlarm = useMemo(
    () => (alarmUI.focusedAlarmId ? feed.find((a) => a.id === alarmUI.focusedAlarmId) ?? null : null),
    [alarmUI.focusedAlarmId, feed],
  );

  const topKpis = useMemo<
    { label: string; value: string | number; tone: "healthy" | "warning" | "critical" | "neutral" }[]
  >(() => {
    if (!summary || !health) return [];
    const activeCount = feed.filter(a => a.status === "ACTIVE").length;
    const criticalCount = feed.filter(a => a.status === "ACTIVE" && a.severity === "CRITICAL").length;
    
    const commTone: "healthy" | "warning" | "critical" =
      health.connection.state === "connected"
        ? "healthy"
        : health.connection.state === "reconnecting"
        ? "warning"
        : "critical";
    const activeTone: "critical" | "warning" | "neutral" =
      criticalCount > 0
        ? "critical"
        : activeCount > 0
        ? "warning"
        : "neutral";
    return [
      { label: "PIDS Status", value: health.connection.state.toUpperCase(), tone: commTone },
      { label: "Healthy Devices", value: summary.healthy_sensors, tone: "healthy" },
      { label: "Offline Devices", value: summary.offline_sensors,
        tone: summary.offline_sensors > 0 ? "warning" : "neutral" },
      { label: "Active Alarms", value: activeCount, tone: activeTone },
      { label: "Critical Alarms", value: criticalCount,
        tone: criticalCount > 0 ? "critical" : "neutral" },
      { label: "Communication",
        value: health.connection.state === "connected" ? "ONLINE" : "IMPAIRED",
        tone: health.connection.state === "connected" ? "healthy" : "warning" },
    ];
  }, [summary, health]);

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
          <KPICard
            key={k.label}
            stat={{ label: k.label, value: k.value, trend: null, delta: null, tone: k.tone }}
          />
        ))}
      </div>

      {/* ── 3-column main content ────────────────────────────────────── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "40fr 35fr 25fr",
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
            alarms={feed}
            alarmedDeviceIds={alarmedDeviceIds}
            focusedDevice={focusedDevice}
            focusedAlarm={focusedAlarm}
            onSelectDevice={onOpenDevice}
          />
        </Panel>

        <Panel title="Live Alarm Console">
          <LiveAlarmFeed
            alarms={feed}
            selectedAlarmId={alarmUI.focusedAlarmId}
            onAlarmClick={handleAlarmClick}
            showAllAlarms={alarmUI.showAllAlarms}
            onToggleShowAll={() => setAlarmUI({ showAllAlarms: !alarmUI.showAllAlarms })}
          />
        </Panel>

        <Panel title="Context Information" bodyStyle={{ padding: 0 }}>
          <ContextInformationPanel 
            alarm={focusedAlarm} 
            point={alarmUI.focusedPoint} 
            devices={devices} 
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
        }}
      >
        <Panel title="Recent Alarm Timeline">
          <AlarmTimeline events={timelineEvents.slice(0, 20)} />
        </Panel>

        <Panel title="Device Summary">
          <DeviceSummary devices={devices} onOpenDevice={onOpenDevice} />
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

function AlarmTimeline({ events }: { events: PIDSRecentHistoryEvent[] }) {
  const { theme } = useTheme();
  if (events.length === 0) {
    return (
      <div style={{ fontSize: 11, opacity: 0.6 }}>
        No recent events in the current window.
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {events.map((e) => {
        const color =
          e.severity === "CRITICAL"
            ? "#ff5a5a"
            : e.severity === "MAJOR"
            ? "#ffb03a"
            : e.severity === "MINOR"
            ? "#ffd54a"
            : e.severity === "WARNING"
            ? "#f0c14b"
            : "#8fc7ff";

        const bg = e.event_type === "RAISED" 
          ? `color-mix(in srgb, ${color} 10%, transparent)` 
          : "transparent";

        const borderCol = e.event_type === "RAISED" 
          ? `color-mix(in srgb, ${color} 30%, transparent)`
          : theme.colors.border;

        return (
          <div
            key={e.id}
            style={{
              display: "grid",
              gridTemplateColumns: "75px 8px 1fr auto",
              alignItems: "center",
              gap: 12,
              padding: "6px 8px",
              background: bg,
              border: `1px solid ${borderCol}`,
              borderRadius: 6,
              fontSize: 12,
            }}
          >
            <div
              style={{
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.colors.textSecondary ?? "#8fa0b8",
                fontSize: 11,
              }}
            >
              {fmtTime(e.at)}
            </div>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: e.event_type === "RAISED" ? color : "transparent",
                border: `2px solid ${color}`,
                boxShadow: e.event_type === "RAISED" ? `0 0 6px ${color}` : "none",
              }}
            />
            <div
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontWeight: 600, color: theme.colors.text }}>{e.alarm_type}</span>
                <span style={{ opacity: 0.7, fontSize: 11, color: theme.colors.textSecondary }}>
                  {e.device_name}
                </span>
              </div>
              <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>
                {e.event_type === "RAISED" ? "Alarm Raised" : e.event_type === "CLEARED" ? "Alarm Cleared" : "Acknowledged"}
              </div>
            </div>
            <StatusPill 
              status={e.event_type === "RAISED" ? "active" : e.event_type === "CLEARED" ? "cleared" : "acknowledged"} 
              label={e.event_type === "RAISED" ? "ACTIVE" : e.event_type === "CLEARED" ? "CLEARED" : "ACK"} 
            />
          </div>
        );
      })}
    </div>
  );
}

function DeviceSummary({
  devices,
  onOpenDevice,
}: {
  devices: PIDSDevice[];
  onOpenDevice: (id: string) => void;
}) {
  const { theme } = useTheme();
  const rows = devices.slice(0, 12);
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
          {["Device", "Model", "Zone", "Status"].map((h) => (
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
        {rows.length === 0 && (
          <tr>
            <td
              colSpan={4}
              style={{
                padding: 12,
                textAlign: "center",
                fontSize: 11,
                color: theme.colors.textSecondary ?? "#8fa0b8",
              }}
            >
              No devices registered yet.
            </td>
          </tr>
        )}
        {rows.map((d) => (
          <tr
            key={d.id}
            onClick={() => onOpenDevice(d.id)}
            style={{
              cursor: "pointer",
              borderBottom: `1px solid ${theme.colors.border}`,
            }}
          >
            <td style={{ padding: "5px 8px", fontWeight: 500 }}>{d.name}</td>
            <td style={{ padding: "5px 8px" }}>{d.model}</td>
            <td style={{ padding: "5px 8px" }}>{d.zone_id ?? "—"}</td>
            <td style={{ padding: "5px 8px" }}>
              <StatusPill status={d.status} />
            </td>
          </tr>
        ))}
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
