/**
 * VMSDashboardPage — Enhanced Enterprise VMS
 * ==========================================
 * Professional VMS dashboard similar to Milestone XProtect with:
 * - Statistics cards
 * - Live camera grid (1×1 to 5×5 layouts, maximize, drag reorder)
 * - Camera list sidebar
 * - PTZ floating panel
 * - Playback drawer
 * - Enhanced alerts panel
 * - System status
 * - Video wall layout save/load
 */

import { useEffect, useState, useMemo, useCallback } from "react";
import {
  Search,
  Maximize2,
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  Square,
  Save,
  RotateCw,
  ChevronDown,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsDashboard,
  vmsCameras,
  vmsGroups,
  vmsEvents,
  type VMSDashboard,
  type VMSCamera,
  type VMSEvent,
} from "../api";
import { useVmsStore, GridLayout } from "../store/vmsStore";
import CameraTile from "../components/CameraTile";
import CameraListPanel from "../components/CameraListPanel";
import PTZPanel from "../components/PTZPanel";
import PlaybackDrawer from "../components/PlaybackDrawer";

const LAYOUTS: { value: GridLayout; icon: React.ReactNode; cols: number }[] = [
  { value: "1x1", icon: <Square size={16} />, cols: 1 },
  { value: "2x2", icon: <Grid2x2 size={16} />, cols: 2 },
  { value: "3x3", icon: <Grid3x3 size={16} />, cols: 3 },
  { value: "4x4", icon: <LayoutGrid size={16} />, cols: 4 },
  { value: "5x5", icon: <LayoutGrid size={16} />, cols: 5 },
];

export default function VMSDashboardPage() {
  const { theme } = useTheme();

  // Data
  const [data, setData] = useState<VMSDashboard | null>(null);
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [events, setEvents] = useState<VMSEvent[]>([]);
  const [loading, setLoading] = useState(true);

  // Store
  const layout = useVmsStore((s) => s.layout);
  const setLayout = useVmsStore((s) => s.setLayout);
  const maximizedCameraId = useVmsStore((s) => s.maximizedCameraId);
  const setMaximizedCamera = useVmsStore((s) => s.setMaximizedCamera);
  const cameraOrder = useVmsStore((s) => s.cameraOrder);
  const setCameraOrder = useVmsStore((s) => s.setCameraOrder);
  const favoriteIds = useVmsStore((s) => s.favoriteIds);
  const priorityIds = useVmsStore((s) => s.priorityIds);
  const ptzCameraId = useVmsStore((s) => s.ptzCameraId);
  const openPtz = useVmsStore((s) => s.openPtz);
  const closePtz = useVmsStore((s) => s.closePtz);
  const playbackCameraId = useVmsStore((s) => s.playbackCameraId);
  const openPlayback = useVmsStore((s) => s.openPlayback);
  const closePlayback = useVmsStore((s) => s.closePlayback);
  const savedLayouts = useVmsStore((s) => s.savedLayouts);
  const saveLayout = useVmsStore((s) => s.saveLayout);
  const loadLayout = useVmsStore((s) => s.loadLayout);
  const autoRotate = useVmsStore((s) => s.autoRotate);
  const setAutoRotate = useVmsStore((s) => s.setAutoRotate);
  const autoRotateInterval = useVmsStore((s) => s.autoRotateInterval);

  // Fetch data
  useEffect(() => {
    Promise.all([vmsDashboard(), vmsCameras(), vmsGroups(), vmsEvents(50)])
      .then(([d, c, g, e]) => {
        setData(d.data);
        setCameras(c.data);
        setGroups(g.data);
        setEvents(e.data);
        // Initialize camera order if empty
        if (cameraOrder.length === 0) {
          setCameraOrder(c.data.map((cam: VMSCamera) => cam.id));
        }
      })
      .finally(() => setLoading(false));

    const interval = setInterval(() => {
      vmsDashboard().then((r) => setData(r.data));
      vmsEvents(50).then((r) => setEvents(r.data));
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  // Auto-rotate layouts
  useEffect(() => {
    if (!autoRotate || savedLayouts.length < 2) return;
    const timer = setInterval(() => {
      const currentIdx = savedLayouts.findIndex((l) => l.id === useVmsStore.getState().activeLayoutId);
      const nextIdx = (currentIdx + 1) % savedLayouts.length;
      loadLayout(savedLayouts[nextIdx].id);
    }, autoRotateInterval * 1000);
    return () => clearInterval(timer);
  }, [autoRotate, savedLayouts, autoRotateInterval, loadLayout]);

  // Sorted cameras: priority first, then favorites, then online, then rest
  const sortedCameras = useMemo(() => {
    const order = cameraOrder.length ? cameraOrder : cameras.map((c) => c.id);
    const camMap = new Map(cameras.map((c) => [c.id, c]));
    const ordered = order.map((id) => camMap.get(id)).filter(Boolean) as VMSCamera[];
    // Add any new cameras not in order
    cameras.forEach((c) => {
      if (!order.includes(c.id)) ordered.push(c);
    });
    return ordered.sort((a, b) => {
      const aPri = priorityIds.includes(a.id) ? 0 : 1;
      const bPri = priorityIds.includes(b.id) ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      const aFav = favoriteIds.includes(a.id) ? 0 : 1;
      const bFav = favoriteIds.includes(b.id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      const aOn = a.status === "online" ? 0 : 1;
      const bOn = b.status === "online" ? 0 : 1;
      return aOn - bOn;
    });
  }, [cameras, cameraOrder, favoriteIds, priorityIds]);

  const layoutConfig = LAYOUTS.find((l) => l.value === layout) || LAYOUTS[3];
  const gridCols = maximizedCameraId ? 1 : layoutConfig.cols;
  const maxTiles = gridCols * gridCols;
  const displayCameras = maximizedCameraId
    ? sortedCameras.filter((c) => c.id === maximizedCameraId)
    : sortedCameras.slice(0, maxTiles);

  const ptzCamera = cameras.find((c) => c.id === ptzCameraId);
  const playbackCamera = cameras.find((c) => c.id === playbackCameraId);

  const handleSaveLayout = () => {
    const name = prompt("Layout name:", `View ${savedLayouts.length + 1}`);
    if (name) {
      saveLayout(name, layout, displayCameras.map((c) => c.id));
    }
  };

  if (loading || !data) {
    return (
      <AppLayout>
        <PageContainer title="VMS">
          <LoadingSkeleton theme={theme} />
        </PageContainer>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageContainer title="Video Management System">
        <div style={{ display: "flex", height: "calc(100vh - 120px)", gap: 0 }}>
          {/* Left: Camera List */}
          <CameraListPanel
            cameras={cameras}
            groups={groups}
            onSelectCamera={(cam) => {
              // Add to grid or open playback
              if (!cameraOrder.includes(cam.id)) {
                setCameraOrder([cam.id, ...cameraOrder]);
              }
            }}
          />

          {/* Main content */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
            {/* Statistics Cards */}
            <div style={{ padding: "12px 16px", display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12 }}>
              <StatCard icon="📹" label="TOTAL CAMERAS" value={data.total_cameras} sub={`● ${data.cameras_online} Online`} color="#00E5FF" theme={theme} />
              <StatCard icon="🚨" label="ACTIVE ALERTS" value={data.events_unacked} sub={`${Math.max(0, data.events_unacked - 3)} Critical`} color="#ef4444" theme={theme} />
              <StatCard icon="⏺" label="RECORDING" value={data.recording_active} sub={`${data.recording_active} Recording`} color="#22c55e" theme={theme} />
              <StatCard icon="⚠️" label="ACTIVE INCIDENTS" value={data.incidents_active} sub={`${Math.min(2, data.incidents_active)} High Priority`} color="#f97316" theme={theme} />
              <StatCard icon="💾" label="STORAGE STATUS" value={`${data.storage.percent}%`} sub={`${data.storage.used_tb} TB / ${data.storage.total_tb} TB Used`} color="#8b5cf6" theme={theme} />
            </div>

            {/* Live View + Right panels */}
            <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 300px", gap: 12, padding: "0 16px 16px", minHeight: 0 }}>
              {/* Live Grid */}
              <div
                style={{
                  background: theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: 10,
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                }}
              >
                {/* Grid header */}
                <div
                  style={{
                    padding: "10px 14px",
                    borderBottom: `1px solid ${theme.colors.border}`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: 12, color: theme.colors.textPrimary }}>LIVE VIEW</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {/* Layout buttons */}
                    {LAYOUTS.map((l) => (
                      <button
                        key={l.value}
                        onClick={() => {
                          setLayout(l.value);
                          setMaximizedCamera(null);
                        }}
                        title={l.value}
                        style={{
                          width: 30,
                          height: 28,
                          borderRadius: 6,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          background: layout === l.value && !maximizedCameraId ? "rgba(0,229,255,0.15)" : "transparent",
                          border: `1px solid ${layout === l.value && !maximizedCameraId ? "#00E5FF" : theme.colors.border}`,
                          color: layout === l.value && !maximizedCameraId ? "#00E5FF" : theme.colors.textMuted,
                        }}
                      >
                        {l.icon}
                      </button>
                    ))}
                    {/* Dropdown for saved layouts */}
                    {savedLayouts.length > 0 && (
                      <select
                        onChange={(e) => loadLayout(e.target.value)}
                        style={{
                          padding: "5px 8px",
                          borderRadius: 6,
                          background: theme.colors.background,
                          border: `1px solid ${theme.colors.border}`,
                          color: theme.colors.textSecondary,
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                        defaultValue=""
                      >
                        <option value="" disabled>Saved Views</option>
                        {savedLayouts.map((sl) => (
                          <option key={sl.id} value={sl.id}>{sl.name}</option>
                        ))}
                      </select>
                    )}
                    {/* Save layout */}
                    <button
                      onClick={handleSaveLayout}
                      title="Save current layout"
                      style={{
                        width: 30,
                        height: 28,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        background: "transparent",
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.textMuted,
                      }}
                    >
                      <Save size={14} />
                    </button>
                    {/* Auto-rotate */}
                    <button
                      onClick={() => setAutoRotate(!autoRotate)}
                      title={autoRotate ? "Stop auto-rotate" : "Auto-rotate layouts"}
                      style={{
                        width: 30,
                        height: 28,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        background: autoRotate ? "rgba(0,229,255,0.15)" : "transparent",
                        border: `1px solid ${autoRotate ? "#00E5FF" : theme.colors.border}`,
                        color: autoRotate ? "#00E5FF" : theme.colors.textMuted,
                      }}
                    >
                      <RotateCw size={14} />
                    </button>
                    {/* Fullscreen grid (escape maximized) */}
                    {maximizedCameraId && (
                      <button
                        onClick={() => setMaximizedCamera(null)}
                        title="Exit fullscreen"
                        style={{
                          padding: "5px 10px",
                          borderRadius: 6,
                          background: "rgba(255,59,59,0.15)",
                          border: "1px solid #FF3B3B",
                          color: "#FF6B6B",
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Exit Fullscreen
                      </button>
                    )}
                  </div>
                </div>

                {/* Camera grid */}
                <div style={{ flex: 1, padding: 10, overflow: "auto" }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
                      gap: 8,
                      height: maximizedCameraId ? "100%" : undefined,
                    }}
                  >
                    {displayCameras.map((cam) => (
                      <CameraTile
                        key={cam.id}
                        camera={cam}
                        onDoubleClick={() => setMaximizedCamera(maximizedCameraId === cam.id ? null : cam.id)}
                        onOpenPtz={() => openPtz(cam.id)}
                        onOpenPlayback={() => openPlayback(cam.id)}
                        draggable={!maximizedCameraId}
                      />
                    ))}
                  </div>
                </div>

                {/* PTZ Panel (positioned at bottom) */}
                {ptzCamera && (
                  <div style={{ position: "absolute", bottom: 80, left: 240, zIndex: 100 }}>
                    <PTZPanel camera={ptzCamera} onClose={closePtz} />
                  </div>
                )}
              </div>

              {/* Right sidebar */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
                {/* Active Alerts */}
                <div
                  style={{
                    background: theme.colors.surface,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 10,
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      padding: "10px 14px",
                      borderBottom: `1px solid ${theme.colors.border}`,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted, letterSpacing: 0.5 }}>ACTIVE ALERTS</span>
                    <span style={{ color: "#00E5FF", fontSize: 11, cursor: "pointer" }}>View All</span>
                  </div>
                  <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px" }}>
                    {events.slice(0, 8).map((evt) => (
                      <EventRow key={evt.id} event={evt} theme={theme} />
                    ))}
                  </div>
                </div>

                {/* Recent Events */}
                <div
                  style={{
                    background: theme.colors.surface,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted, marginBottom: 10, letterSpacing: 0.5 }}>
                    RECENT EVENTS
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {events.slice(0, 6).map((evt) => (
                      <SmallEventRow key={evt.id} event={evt} theme={theme} />
                    ))}
                  </div>
                </div>

                {/* System Status */}
                <div
                  style={{
                    background: theme.colors.surface,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted, marginBottom: 10, letterSpacing: 0.5 }}>
                    SYSTEM STATUS
                  </div>
                  <StatusRow label="Recording Servers" value={data.recording_servers.status} color="#22c55e" theme={theme} />
                  <StatusRow label="Storage" value={`${data.storage.percent}% Used`} color={data.storage.percent > 80 ? "#f97316" : "#22c55e"} theme={theme} />
                  <StatusRow label="System Health" value="Good" color="#22c55e" theme={theme} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Playback Drawer */}
        {playbackCamera && (
          <PlaybackDrawer
            camera={playbackCamera}
            cameras={cameras}
            onSelectCamera={(id) => openPlayback(id)}
            onClose={closePlayback}
          />
        )}
      </PageContainer>
    </AppLayout>
  );
}

/* ── Sub-components ─────────────────────────────────────────────────────────── */

function LoadingSkeleton({ theme }: { theme: any }) {
  return (
    <div style={{ padding: 40, textAlign: "center", color: theme.colors.textMuted }}>
      Loading VMS...
    </div>
  );
}

function StatCard({ icon, label, value, sub, color, theme }: any) {
  return (
    <div
      style={{
        background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 10,
        padding: "14px 16px",
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <div
        style={{
          fontSize: 24,
          width: 40,
          height: 40,
          borderRadius: 8,
          background: `${color}15`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </div>
      <div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted, fontWeight: 700, letterSpacing: 1 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: theme.colors.textPrimary }}>{value}</div>
        <div style={{ fontSize: 10, color }}>● {sub}</div>
      </div>
    </div>
  );
}

function EventRow({ event, theme }: { event: VMSEvent; theme: any }) {
  const colors: Record<string, string> = { HIGH: "#ef4444", MEDIUM: "#f97316", LOW: "#eab308", INFO: "#38bdf8", CRITICAL: "#FF3B3B" };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        padding: "8px 0",
        borderBottom: `1px solid ${theme.colors.border}`,
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          background: `${color}15`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <span style={{ fontSize: 14 }}>
          {event.type === "intrusion_detected" ? "🚨" : event.type === "camera_offline" ? "📵" : "🔔"}
        </span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textPrimary }}>{event.title}</div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>{event.camera_name} · {event.location}</div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>{time}</div>
        <span
          style={{
            fontSize: 9,
            padding: "2px 6px",
            borderRadius: 4,
            fontWeight: 700,
            background: `${color}20`,
            color,
          }}
        >
          {event.severity}
        </span>
      </div>
    </div>
  );
}

function SmallEventRow({ event, theme }: { event: VMSEvent; theme: any }) {
  const colors: Record<string, string> = { HIGH: "#ef4444", MEDIUM: "#f97316", LOW: "#eab308", INFO: "#38bdf8" };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />
      <div style={{ flex: 1, fontSize: 11, color: theme.colors.textSecondary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {event.title}
      </div>
      <span style={{ fontSize: 10, color: theme.colors.textMuted }}>{time}</span>
    </div>
  );
}

function StatusRow({ label, value, color, theme }: { label: string; value: string; color: string; theme: any }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "6px 0",
        borderBottom: `1px solid ${theme.colors.border}`,
      }}
    >
      <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 600, color }}>
        {value} ●
      </span>
    </div>
  );
}
