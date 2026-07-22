/**
 * VMSDashboardPage — Enterprise VMS with Live View / Playback Tabs
 * ================================================================
 * - Stat cards removed (Total Cameras, Active Alerts, Recording, Active Incidents, Provider)
 * - Two tabs: Live View | Playback
 * - Live View: camera grid with camera tree sidebar
 * - Playback: navigates to dedicated /vms/playback page
 * - Camera grid expands to full available height
 */

import { useEffect, useState, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  Square,
  Save,
  RotateCw,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCameras,
  vmsGroups,
  vmsEvents,
  vmsHierarchy,
  vmsSyncCameras,
  type VMSCamera,
  type VMSEvent,
  type VMSHierarchy,
} from "../api";
import { useVmsStore, GridLayout } from "../store/vmsStore";
import CameraTile from "../components/CameraTile";
import CameraTree from "../components/CameraTree";
import PTZPanel from "../components/PTZPanel";
import SnapshotDialog from "../components/SnapshotDialog";
import { useSnapshot } from "../hooks/useSnapshot";
import { useVMSWebSocket } from "../hooks/useVMSWebSocket";

const LAYOUTS: { value: GridLayout; icon: React.ReactNode; cols: number }[] = [
  { value: "1x1", icon: <Square size={16} />, cols: 1 },
  { value: "2x2", icon: <Grid2x2 size={16} />, cols: 2 },
  { value: "3x3", icon: <Grid3x3 size={16} />, cols: 3 },
  { value: "4x4", icon: <LayoutGrid size={16} />, cols: 4 },
  { value: "5x5", icon: <LayoutGrid size={16} />, cols: 5 },
];

export default function VMSDashboardPage() {
  const { theme } = useTheme();
  const navigate = useNavigate();

  // Active tab
  const [activeTab, setActiveTab] = useState<"live" | "playback">("live");

  const [rightPanel, setRightPanel] = useState<"alerts" | "ptz">("alerts");

  // Data
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [events, setEvents] = useState<VMSEvent[]>([]);
  const [hierarchy, setHierarchy] = useState<VMSHierarchy>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);

  // WebSocket for real-time events
  const { events: wsEvents, connected: wsConnected } = useVMSWebSocket({
    autoConnect: true,
  });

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
  const savedLayouts = useVmsStore((s) => s.savedLayouts);
  const saveLayout = useVmsStore((s) => s.saveLayout);
  const loadLayout = useVmsStore((s) => s.loadLayout);
  const autoRotate = useVmsStore((s) => s.autoRotate);
  const setAutoRotate = useVmsStore((s) => s.setAutoRotate);
  const autoRotateInterval = useVmsStore((s) => s.autoRotateInterval);

  // Snapshot
  const { capture: captureSnapshot, snapshot, reset: resetSnapshot } = useSnapshot();
  const handleSnapshot = useCallback((cameraId: string, cameraName: string) => {
    captureSnapshot(cameraId, cameraName);
  }, [captureSnapshot]);

  const fetchData = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError(null);

      try {
        const [camerasRes, groupsRes, eventsRes, hierarchyRes] =
          await Promise.all([
            vmsCameras().catch(() => ({ data: [] })),
            vmsGroups().catch(() => ({ data: [] })),
            vmsEvents({ limit: 50 }).catch(() => ({ data: [] })),
            vmsHierarchy().catch(() => ({ data: {} })),
          ]);

        const camerasData = Array.isArray(camerasRes?.data) ? camerasRes.data : [];
        const groupsData = Array.isArray(groupsRes?.data) ? groupsRes.data : [];
        const eventsData = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
        const hierarchyData = hierarchyRes?.data ?? {};

        setCameras(camerasData);
        setGroups(groupsData);
        setEvents(eventsData);
        setHierarchy(hierarchyData);

        if (cameraOrder.length === 0 && camerasData.length > 0) {
          setCameraOrder(camerasData.map((cam: VMSCamera) => cam.id));
        }
      } catch (err) {
        console.error("Failed to fetch VMS data:", err);
        setError(err instanceof Error ? err.message : "Failed to load VMS data");
      } finally {
        setLoading(false);
      }
    },
    [cameraOrder.length, setCameraOrder],
  );

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    const interval = setInterval(() => fetchData(false), 10000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const { data } = await vmsSyncCameras();
      await fetchData(false);
      const msg = `Sync complete: ${data.created || 0} created, ${data.updated || 0} updated, ${data.registered || 0} registered`;
      setSyncResult(msg);
      // Auto-clear notification after 5 seconds
      setTimeout(() => setSyncResult(null), 5000);
    } catch (err) {
      console.error("Sync failed:", err);
      setSyncResult("Sync failed. Check connection.");
      setTimeout(() => setSyncResult(null), 5000);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (wsEvents.length > 0) {
      const newEvents = wsEvents.map((e) => ({
        id: e.id,
        type: e.payload.event_type || e.type,
        title: e.payload.title || e.type,
        severity: e.payload.severity || "INFO",
        camera_id: e.payload.camera_id || "",
        camera_name: e.payload.camera_name || "",
        location: "",
        timestamp: e.payload.timestamp || new Date().toISOString(),
        acknowledged: false,
      }));
      setEvents((prev) => {
        const combined = [...newEvents, ...prev];
        const seen = new Set<string>();
        return combined.filter((e) => {
          if (seen.has(e.id)) return false;
          seen.add(e.id);
          return true;
        }).slice(0, 100);
      });
    }
  }, [wsEvents]);

  useEffect(() => {
    if (!autoRotate || savedLayouts.length < 2) return;
    const timer = setInterval(() => {
      const currentIdx = savedLayouts.findIndex(
        (l) => l.id === useVmsStore.getState().activeLayoutId,
      );
      const nextIdx = (currentIdx + 1) % savedLayouts.length;
      loadLayout(savedLayouts[nextIdx].id);
    }, autoRotateInterval * 1000);
    return () => clearInterval(timer);
  }, [autoRotate, savedLayouts, autoRotateInterval, loadLayout]);

  const sortedCameras = useMemo(() => {
    const order = cameraOrder.length ? cameraOrder : cameras.map((c) => c.id);
    const camMap = new Map(cameras.map((c) => [c.id, c]));
    const ordered = order.map((id) => camMap.get(id)).filter(Boolean) as VMSCamera[];
    cameras.forEach((c) => { if (!order.includes(c.id)) ordered.push(c); });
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

  const handleSaveLayout = () => {
    const name = prompt("Layout name:", `View ${savedLayouts.length + 1}`);
    if (name) {
      saveLayout(name, layout, displayCameras.map((c) => c.id));
    }
  };

  // Navigate to playback page when playback tab is clicked
  const handleTabChange = (tab: "live" | "playback") => {
    if (tab === "playback") {
      navigate("/vms/playback");
    } else {
      setActiveTab("live");
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <PageContainer title="VMS">
          <LoadingSkeleton theme={theme} />
        </PageContainer>
      </AppLayout>
    );
  }

  if (error) {
    return (
      <AppLayout>
        <PageContainer title="VMS">
          <ErrorDisplay error={error} onRetry={() => fetchData()} theme={theme} />
        </PageContainer>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageContainer title="Video Management System">
        <div style={{ display: "flex", height: "calc(100vh - 120px)", gap: 0 }}>
          {/* Left: Camera Tree */}
          <CameraTree
            cameras={cameras}
            groups={groups}
            hierarchy={hierarchy}
            onSelectCamera={(cam) => {
              setLayout("1x1");
              setCameraOrder([cam.id, ...cameraOrder.filter((id) => id !== cam.id)]);
              setMaximizedCamera(cam.id);
            }}
          />

          {/* Main content */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
            {/* Tabs: Live View | Playback */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 0,
                padding: "0 16px",
                borderBottom: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
              }}
            >
              <button
                onClick={() => handleTabChange("live")}
                style={{
                  padding: "12px 24px",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: "transparent",
                  border: "none",
                  borderBottom: activeTab === "live" ? "2px solid #00E5FF" : "2px solid transparent",
                  color: activeTab === "live" ? "#00E5FF" : theme.colors.textMuted,
                  transition: "all 0.2s",
                }}
              >
                Live View
              </button>
              <button
                onClick={() => handleTabChange("playback")}
                style={{
                  padding: "12px 24px",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: "transparent",
                  border: "none",
                  borderBottom: "2px solid transparent",
                  color: theme.colors.textMuted,
                  transition: "all 0.2s",
                }}
              >
                Playback
              </button>
            </div>

            {/* Live View + Right panels */}
            <div
              style={{
                flex: 1,
                display: "grid",
                gridTemplateColumns: "1fr 300px",
                gap: 12,
                padding: "12px 16px 16px",
                minHeight: 0,
              }}
            >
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
                  <span style={{ fontWeight: 700, fontSize: 12, color: theme.colors.textPrimary }}>
                    LIVE VIEW
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {LAYOUTS.map((l) => (
                      <button
                        key={l.value}
                        onClick={() => { setLayout(l.value); setMaximizedCamera(null); }}
                        title={l.value}
                        style={{
                          width: 30, height: 28, borderRadius: 6,
                          display: "flex", alignItems: "center", justifyContent: "center",
                          cursor: "pointer",
                          background: layout === l.value && !maximizedCameraId ? "rgba(0,229,255,0.15)" : "transparent",
                          border: `1px solid ${layout === l.value && !maximizedCameraId ? "#00E5FF" : theme.colors.border}`,
                          color: layout === l.value && !maximizedCameraId ? "#00E5FF" : theme.colors.textMuted,
                        }}
                      >
                        {l.icon}
                      </button>
                    ))}
                    {savedLayouts.length > 0 && (
                      <select
                        onChange={(e) => loadLayout(e.target.value)}
                        style={{
                          padding: "5px 8px", borderRadius: 6,
                          background: theme.colors.background,
                          border: `1px solid ${theme.colors.border}`,
                          color: theme.colors.textSecondary, fontSize: 11, cursor: "pointer",
                        }}
                        defaultValue=""
                      >
                        <option value="" disabled>Saved Views</option>
                        {savedLayouts.map((sl) => (
                          <option key={sl.id} value={sl.id}>{sl.name}</option>
                        ))}
                      </select>
                    )}
                    <button onClick={handleSaveLayout} title="Save current layout"
                      style={{ width: 30, height: 28, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", background: "transparent", border: `1px solid ${theme.colors.border}`, color: theme.colors.textMuted }}>
                      <Save size={14} />
                    </button>
                    <button onClick={() => setAutoRotate(!autoRotate)} title={autoRotate ? "Stop auto-rotate" : "Auto-rotate layouts"}
                      style={{ width: 30, height: 28, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", background: autoRotate ? "rgba(0,229,255,0.15)" : "transparent", border: `1px solid ${autoRotate ? "#00E5FF" : theme.colors.border}`, color: autoRotate ? "#00E5FF" : theme.colors.textMuted }}>
                      <RotateCw size={14} />
                    </button>
                    <button onClick={handleSync} disabled={syncing} title="Sync cameras from provider"
                      style={{ width: 30, height: 28, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", cursor: syncing ? "wait" : "pointer", background: "transparent", border: `1px solid ${theme.colors.border}`, color: syncing ? "#00E5FF" : theme.colors.textMuted, opacity: syncing ? 0.6 : 1 }}>
                      <RefreshCw size={14} style={syncing ? { animation: "spin 1s linear infinite" } : {}} />
                    </button>
                    <div
                      title={wsConnected ? "Real-time events connected" : "Real-time events disconnected"}
                      style={{ width: 8, height: 8, borderRadius: "50%", background: wsConnected ? "#00FF9C" : "#FF3B3B", boxShadow: `0 0 6px ${wsConnected ? "#00FF9C" : "#FF3B3B"}`, marginLeft: 4 }}
                    />
                    {maximizedCameraId && (
                      <button onClick={() => setMaximizedCamera(null)} title="Exit fullscreen"
                        style={{ padding: "5px 10px", borderRadius: 6, background: "rgba(255,59,59,0.15)", border: "1px solid #FF3B3B", color: "#FF6B6B", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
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
                        onOpenPtz={() => { openPtz(cam.id); setRightPanel("ptz"); }}
                        onOpenPlayback={() => navigate(`/vms/playback?camera=${cam.id}`)}
                        onSnapshot={handleSnapshot}
                        draggable={!maximizedCameraId}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Sidebar */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
                {/* PTZ */}
                {rightPanel === "ptz" && ptzCamera && (
                  <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                    <div style={{ padding: "10px 14px", borderBottom: `1px solid ${theme.colors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted }}>PTZ CONTROLS</span>
                      <button onClick={() => { closePtz(); setRightPanel("alerts"); }} style={{ background: "transparent", border: "none", color: "#fff", cursor: "pointer", fontSize: 18 }}>✕</button>
                    </div>
                    <div style={{ flex: 1, overflowY: "auto", padding: 12 }}>
                      <PTZPanel camera={ptzCamera} onClose={() => { closePtz(); setRightPanel("alerts"); }} />
                    </div>
                  </div>
                )}

                {/* Alerts (default) */}
                {rightPanel === "alerts" && (
                  <>
                    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
                      <div style={{ padding: "10px 14px", borderBottom: `1px solid ${theme.colors.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted }}>ACTIVE ALERTS</span>
                        <span style={{ color: "#00E5FF", fontSize: 11 }}>View All</span>
                      </div>
                      <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px" }}>
                        {events.slice(0, 8).map((evt) => (
                          <EventRow key={evt.id} event={evt} theme={theme} />
                        ))}
                      </div>
                    </div>

                    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, padding: 12 }}>
                      <div style={{ fontWeight: 700, fontSize: 11, color: theme.colors.textMuted, marginBottom: 10 }}>SYSTEM STATUS</div>
                      <StatusRow label="WebSocket" value={wsConnected ? "Connected" : "Disconnected"} color={wsConnected ? "#22c55e" : "#ef4444"} theme={theme} />
                      <StatusRow label="Cameras Online" value={`${cameras.filter(c => c.status === "online").length}/${cameras.length}`} color="#22c55e" theme={theme} />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </PageContainer>

      {/* Snapshot preview dialog */}
      <SnapshotDialog snapshot={snapshot} onClose={resetSnapshot} />

      {/* Sync notification toast */}
      {syncResult && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            padding: '12px 20px',
            borderRadius: 8,
            background: syncResult.includes('failed') ? 'rgba(255,59,59,0.9)' : 'rgba(0,229,255,0.9)',
            color: '#fff',
            fontSize: 12,
            fontWeight: 600,
            zIndex: 9999,
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {syncResult.includes('failed') ? <AlertCircle size={14} /> : <RefreshCw size={14} />}
          {syncResult}
        </div>
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </AppLayout>
  );
}

/* ── Sub-components ─────────────────────────────────────────────────────────── */

function LoadingSkeleton({ theme }: { theme: any }) {
  return (
    <div style={{ padding: 40, textAlign: "center", color: theme.colors.textMuted }}>
      <RefreshCw size={24} style={{ animation: "spin 1s linear infinite", marginBottom: 12 }} />
      <div>Loading VMS...</div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function ErrorDisplay({ error, onRetry, theme }: { error: string; onRetry: () => void; theme: any }) {
  return (
    <div style={{ padding: 40, textAlign: "center" }}>
      <AlertCircle size={48} color="#FF3B3B" style={{ marginBottom: 16 }} />
      <div style={{ fontSize: 16, fontWeight: 600, color: theme.colors.textPrimary, marginBottom: 8 }}>Failed to load VMS data</div>
      <div style={{ fontSize: 13, color: theme.colors.textMuted, marginBottom: 20 }}>{error}</div>
      <button onClick={onRetry} style={{ padding: "10px 24px", borderRadius: 8, background: "rgba(0,229,255,0.15)", border: "1px solid #00E5FF", color: "#00E5FF", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8 }}>
        <RefreshCw size={14} /> Retry
      </button>
    </div>
  );
}

function EventRow({ event, theme }: { event: VMSEvent; theme: any }) {
  const colors: Record<string, string> = { HIGH: "#ef4444", MEDIUM: "#f97316", LOW: "#eab308", INFO: "#38bdf8", CRITICAL: "#FF3B3B" };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 0", borderBottom: `1px solid ${theme.colors.border}` }}>
      <div style={{ width: 32, height: 32, borderRadius: 8, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <span style={{ fontSize: 14 }}>{event.type === "intrusion_detected" ? "🚨" : event.type === "camera_offline" ? "📵" : "🔔"}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: theme.colors.textPrimary }}>{event.title}</div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>{event.camera_name}</div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>{time}</div>
        <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 4, fontWeight: 700, background: `${color}20`, color }}>{event.severity}</span>
      </div>
    </div>
  );
}

function StatusRow({ label, value, color, theme }: { label: string; value: string; color: string; theme: any }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${theme.colors.border}` }}>
      <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 600, color }}>{value} ●</span>
    </div>
  );
}
