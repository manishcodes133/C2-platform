/**
 * PIDS Workspace — the single page mounted at /pids.
 *
 * The C2 sidebar exposes only one PIDS entry (Perimeter Security). All
 * sub-views are tabs inside this workspace, matching the operational C4ISR
 * pattern the platform uses elsewhere.
 *
 * The workspace also owns:
 *   - the singleton WebSocket subscription (via usePIDSWebSocket)
 *   - the device drawer (opened by any tab through onOpenDevice)
 *   - the store bridge that fans WS events into the shared Zustand slice
 */

import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Server,
  ShieldAlert,
  History as HistoryIcon,
  Network,
  Settings as SettingsIcon,
} from "lucide-react";

import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import usePIDSWebSocket from "../hooks/usePIDSWebSocket";
import { usePIDSStore } from "../store/pidsStore";
import type { PIDSAlarm } from "../api";

import TabBar, { TabDef } from "../components/TabBar";
import DeviceDetailsDrawer from "../components/DeviceDetailsDrawer";
import OverviewTab from "../tabs/OverviewTab";
import DevicesTab from "../tabs/DevicesTab";
import AlarmsTab from "../tabs/AlarmsTab";
import HistoryTab from "../tabs/HistoryTab";
import TopologyTab from "../tabs/TopologyTab";
import SettingsTab from "../tabs/SettingsTab";

type TabId =
  | "overview"
  | "devices"
  | "alarms"
  | "history"
  | "topology"
  | "settings";

const TABS_BASE: readonly TabDef<TabId>[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard size={13} /> },
  { id: "devices",  label: "Devices",  icon: <Server size={13} /> },
  { id: "alarms",   label: "Alarms",   icon: <ShieldAlert size={13} /> },
  { id: "history",  label: "History",  icon: <HistoryIcon size={13} /> },
  { id: "topology", label: "Topology", icon: <Network size={13} /> },
  { id: "settings", label: "Settings", icon: <SettingsIcon size={13} /> },
];

const TAB_STORAGE_KEY = "pids.workspace.active-tab";

export default function PIDSWorkspacePage() {
  const { theme } = useTheme();

  // Persist the active tab so a reload lands the operator where they were.
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (typeof window === "undefined") return "overview";
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY);
    if (
      stored === "overview" ||
      stored === "devices" ||
      stored === "alarms" ||
      stored === "history" ||
      stored === "topology" ||
      stored === "settings"
    ) {
      return stored;
    }
    return "overview";
  });

  useEffect(() => {
    window.localStorage.setItem(TAB_STORAGE_KEY, activeTab);
  }, [activeTab]);

  // Single WebSocket connection for the whole workspace.
  const { events, connected } = usePIDSWebSocket({ autoConnect: true });
  const pushLiveAlarm = usePIDSStore((s) => s.pushLiveAlarm);
  const markAlarmCleared = usePIDSStore((s) => s.markAlarmCleared);
  const markAlarmAcknowledged = usePIDSStore((s) => s.markAlarmAcknowledged);
  const live = usePIDSStore((s) => s.liveAlarms);
  const selectedDeviceId = usePIDSStore((s) => s.selectedDeviceId);
  const setSelectedDeviceId = usePIDSStore((s) => s.setSelectedDeviceId);
  const setSelectedAlarmId = usePIDSStore((s) => s.setSelectedAlarmId);

  useEffect(() => {
    const evt = events[0];
    if (!evt) return;
    if (evt.type === "pids.alarm.raised") {
      pushLiveAlarm(evt.payload as PIDSAlarm);
    } else if (evt.type === "pids.alarm.cleared") {
      const id = evt.payload?.id as string | undefined;
      if (id) markAlarmCleared(id);
    } else if (evt.type === "pids.alarm.acknowledged") {
      const id = evt.payload?.id as string | undefined;
      if (id) markAlarmAcknowledged(id);
    }
  }, [events, pushLiveAlarm, markAlarmCleared, markAlarmAcknowledged]);

  // Alarm-count badge on the Alarms tab.
  const activeAlarmCount = useMemo(
    () => live.filter((a) => a.status === "ACTIVE").length,
    [live],
  );

  const tabs = useMemo<readonly TabDef<TabId>[]>(
    () =>
      TABS_BASE.map((t) =>
        t.id === "alarms"
          ? { ...t, badge: activeAlarmCount || undefined }
          : t,
      ),
    [activeAlarmCount],
  );

  const openDevice = (id: string) => setSelectedDeviceId(id);
  const focusAlarm = (a: PIDSAlarm) => {
    setSelectedAlarmId(a.id);
  };

  return (
    <AppLayout>
      <PageContainer title="Perimeter Security">
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
          }}
        >
          {/* ── Workspace header ─────────────────────────────────────── */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 16,
              paddingBottom: 8,
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 10,
                  letterSpacing: 2,
                  color: theme.colors.textSecondary ?? "#8fa0b8",
                  textTransform: "uppercase",
                  marginBottom: 4,
                }}
              >
                Perimeter Intrusion Detection
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 0.4 }}>
                PIDS Workspace
              </div>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 11,
                letterSpacing: 0.5,
                color: theme.colors.textSecondary ?? "#8fa0b8",
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: connected ? "#4dd884" : "#8f97a8",
                  boxShadow: connected ? "0 0 6px #4dd884" : "none",
                }}
              />
              {connected ? "Live · WebSocket connected" : "Realtime channel offline"}
            </div>
          </div>

          <TabBar<TabId>
            tabs={tabs}
            activeId={activeTab}
            onChange={setActiveTab}
          />

          {/* ── Tab body ─────────────────────────────────────────────── */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              paddingTop: 12,
              display: "flex",
              flexDirection: "column",
            }}
          >
            {activeTab === "overview" && (
              <OverviewTab onOpenDevice={openDevice} onFocusAlarm={focusAlarm} />
            )}
            {activeTab === "devices" && <DevicesTab onOpenDevice={openDevice} />}
            {activeTab === "alarms" && <AlarmsTab onOpenDevice={openDevice} />}
            {activeTab === "history" && <HistoryTab />}
            {activeTab === "topology" && <TopologyTab onOpenDevice={openDevice} />}
            {activeTab === "settings" && <SettingsTab />}
          </div>
        </div>

        <DeviceDetailsDrawer
          deviceId={selectedDeviceId}
          onClose={() => setSelectedDeviceId(null)}
        />
      </PageContainer>
    </AppLayout>
  );
}
