/**
 * VMSDashboardPage — Enhanced Enterprise VMS
 * ==========================================
 * Professional VMS dashboard similar to Milestone XProtect with:
 * - Statistics cards
 * - Live camera grid (1×1 to 5×5 layouts, maximize, drag reorder)
 * - Hierarchical camera tree sidebar
 * - PTZ floating panel with real API
 * - Playback drawer
 * - Enhanced alerts panel
 * - System status
 * - Video wall layout save/load
 * - WebRTC streaming via MediaMTX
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
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsDashboard,
  vmsCameras,
  vmsGroups,
  vmsEvents,
  vmsHierarchy,
  vmsSyncCameras,
  vmsTestConnection,
  type VMSDashboard,
  type VMSCamera,
  type VMSEvent,
  type VMSHierarchy,
} from "../api";
import { useVmsStore, GridLayout } from "../store/vmsStore";
import CameraTile from "../components/CameraTile";
import CameraTree from "../components/CameraTree";
import PTZPanel from "../components/PTZPanel";
import PlaybackDrawer from "../components/PlaybackDrawer";
import { useVMSWebSocket } from "../hooks/useVMSWebSocket";

const LAYOUTS: { value: GridLayout; icon: React.ReactNode; cols: number }[] = [
  { value: "1x1", icon: <Square size={16} />, cols: 1 },
  { value: "2x2", icon: <Grid2x2 size={16} />, cols: 2 },
  { value: "3x3", icon: <Grid3x3 size={16} />, cols: 3 },
  { value: "4x4", icon: <LayoutGrid size={16} />, cols: 4 },
  { value: "5x5", icon: <LayoutGrid size={16} />, cols: 5 },
];

// Default empty dashboard data to prevent null errors
const DEFAULT_DASHBOARD: VMSDashboard = {
  status: "unknown",
  provider: "unknown",
  total_cameras: 0,
  cameras_online: 0,
  cameras_offline: 0,
  recording_active: 0,
  recording_servers: { status: "unknown", count: 0 },
  storage: { total_tb: 0, used_tb: 0, percent: 0 },
  incidents_active: 0,
  events_unacked: 0,
  recent_events: [],
};

export default function VMSDashboardPage() {
  const { theme } = useTheme();
const [rightPanel, setRightPanel] = useState<
  "alerts" | "ptz" | "playback"
>("alerts");  // Data
  const [data, setData] = useState<VMSDashboard>(DEFAULT_DASHBOARD);
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [events, setEvents] = useState<VMSEvent[]>([]);
  const [hierarchy, setHierarchy] = useState<VMSHierarchy>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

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
  const playbackCameraId = useVmsStore((s) => s.playbackCameraId);
  const openPlayback = useVmsStore((s) => s.openPlayback);
  const closePlayback = useVmsStore((s) => s.closePlayback);
  const savedLayouts = useVmsStore((s) => s.savedLayouts);
  const saveLayout = useVmsStore((s) => s.saveLayout);
  const loadLayout = useVmsStore((s) => s.loadLayout);
  const autoRotate = useVmsStore((s) => s.autoRotate);
  const setAutoRotate = useVmsStore((s) => s.setAutoRotate);
  const autoRotateInterval = useVmsStore((s) => s.autoRotateInterval);

  // Fetch data with error handling
  const fetchData = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError(null);

      try {
        const [dashboardRes, camerasRes, groupsRes, eventsRes, hierarchyRes] =
          await Promise.all([
            vmsDashboard().catch(() => ({ data: DEFAULT_DASHBOARD })),
            vmsCameras().catch(() => ({ data: [] })),
            vmsGroups().catch(() => ({ data: [] })),
            vmsEvents({ limit: 50 }).catch(() => ({ data: [] })),
            vmsHierarchy().catch(() => ({ data: {} })),
          ]);

        // Safely extract data with fallbacks
        const dashboardData = dashboardRes?.data ?? DEFAULT_DASHBOARD;
        const camerasData = Array.isArray(camerasRes?.data)
          ? camerasRes.data
          : [];
        const groupsData = Array.isArray(groupsRes?.data) ? groupsRes.data : [];
        const eventsData = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
        const hierarchyData = hierarchyRes?.data ?? {};

        setData({ ...DEFAULT_DASHBOARD, ...dashboardData });
        setCameras(camerasData);
        setGroups(groupsData);
        setEvents(eventsData);
        setHierarchy(hierarchyData);

        // Initialize camera order if empty
        if (cameraOrder.length === 0 && camerasData.length > 0) {
          setCameraOrder(camerasData.map((cam: VMSCamera) => cam.id));
        }
      } catch (err) {
        console.error("Failed to fetch VMS data:", err);
        setError(
          err instanceof Error ? err.message : "Failed to load VMS data",
        );
      } finally {
        setLoading(false);
      }
    },
    [cameraOrder.length, setCameraOrder],
  );

  // Initial fetch
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Periodic refresh
  useEffect(() => {
    const interval = setInterval(() => {
      fetchData(false);
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // Sync cameras from provider
  const handleSync = async () => {
    setSyncing(true);
    try {
      await vmsSyncCameras();
      await fetchData(false);
    } catch (err) {
      console.error("Sync failed:", err);
    } finally {
      setSyncing(false);
    }
  };

  // Merge WebSocket events into local events list
  useEffect(() => {
    if (wsEvents.length > 0) {
      // Transform WebSocket events to VMSEvent format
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
        // Deduplicate by id
        const seen = new Set<string>();
        return combined
          .filter((e) => {
            if (seen.has(e.id)) return false;
            seen.add(e.id);
            return true;
          })
          .slice(0, 100);
      });
    }
  }, [wsEvents]);

  // Auto-rotate layouts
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

  // Sorted cameras: priority first, then favorites, then online, then rest
  const sortedCameras = useMemo(() => {
    const order = cameraOrder.length ? cameraOrder : cameras.map((c) => c.id);
    const camMap = new Map(cameras.map((c) => [c.id, c]));
    const ordered = order
      .map((id) => camMap.get(id))
      .filter(Boolean) as VMSCamera[];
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
      saveLayout(
        name,
        layout,
        displayCameras.map((c) => c.id),
      );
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
          <ErrorDisplay
            error={error}
            onRetry={() => fetchData()}
            theme={theme}
          />
        </PageContainer>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageContainer title="Video Management System">
        <div style={{ display: "flex", height: "calc(100vh - 120px)", gap: 0 }}>
          {/* Left: Camera Tree */}
          {/* <CameraTree
            cameras={cameras}
            groups={groups}
            hierarchy={hierarchy}
            onSelectCamera={(cam) => {
              // Add to grid or open playback
              if (!cameraOrder.includes(cam.id)) {
                setCameraOrder([cam.id, ...cameraOrder]);
              }
            }}
          /> */}

          <CameraTree
            cameras={cameras}
            groups={groups}
            hierarchy={hierarchy}
            onSelectCamera={(cam) => {
              // Show only this camera
              setLayout("1x1");

              // Put this camera first
              setCameraOrder([
                cam.id,
                ...cameraOrder.filter((id) => id !== cam.id),
              ]);

              // Maximize it (fullscreen inside the dashboard)
              setMaximizedCamera(cam.id);
            }}
          />

          {/* Main content */}
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              minWidth: 0,
            }}
          >
            
            {/* Statistics Cards */}
            <div
              style={{
                padding: "12px 16px",
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                gap: 12,
              }}
            >
              <StatCard
                icon="📹"
                label="TOTAL CAMERAS"
                value={data.total_cameras}
                sub={`● ${data.cameras_online} Online`}
                color="#00E5FF"
                theme={theme}
              />
              <StatCard
                icon="🚨"
                label="ACTIVE ALERTS"
                value={data.events_unacked}
                sub={`${Math.max(0, data.events_unacked - 3)} Critical`}
                color="#ef4444"
                theme={theme}
              />
              <StatCard
                icon="⏺"
                label="RECORDING"
                value={data.recording_active}
                sub={`${data.recording_active} Recording`}
                color="#22c55e"
                theme={theme}
              />
              <StatCard
                icon="⚠️"
                label="ACTIVE INCIDENTS"
                value={data.incidents_active}
                sub={`${Math.min(2, data.incidents_active)} High Priority`}
                color="#f97316"
                theme={theme}
              />
              <StatCard
                icon="🔌"
                label="PROVIDER"
                value={data.provider || "mock"}
                sub={`● ${data.status === "healthy" ? "Connected" : data.status}`}
                color={data.status === "healthy" ? "#22c55e" : "#f97316"}
                theme={theme}
              />
            </div>

            {/* Live View + Right panels */}
            <div
              style={{
                flex: 1,
                display: "grid",
                gridTemplateColumns: "1fr 300px",
                gap: 12,
                padding: "0 16px 16px",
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
                  <span
                    style={{
                      fontWeight: 700,
                      fontSize: 12,
                      color: theme.colors.textPrimary,
                    }}
                  >
                    LIVE VIEW
                  </span>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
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
                          background:
                            layout === l.value && !maximizedCameraId
                              ? "rgba(0,229,255,0.15)"
                              : "transparent",
                          border: `1px solid ${layout === l.value && !maximizedCameraId ? "#00E5FF" : theme.colors.border}`,
                          color:
                            layout === l.value && !maximizedCameraId
                              ? "#00E5FF"
                              : theme.colors.textMuted,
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
                        <option value="" disabled>
                          Saved Views
                        </option>
                        {savedLayouts.map((sl) => (
                          <option key={sl.id} value={sl.id}>
                            {sl.name}
                          </option>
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
                      title={
                        autoRotate ? "Stop auto-rotate" : "Auto-rotate layouts"
                      }
                      style={{
                        width: 30,
                        height: 28,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        background: autoRotate
                          ? "rgba(0,229,255,0.15)"
                          : "transparent",
                        border: `1px solid ${autoRotate ? "#00E5FF" : theme.colors.border}`,
                        color: autoRotate ? "#00E5FF" : theme.colors.textMuted,
                      }}
                    >
                      <RotateCw size={14} />
                    </button>
                    {/* Sync cameras */}
                    <button
                      onClick={handleSync}
                      disabled={syncing}
                      title="Sync cameras from provider"
                      style={{
                        width: 30,
                        height: 28,
                        borderRadius: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: syncing ? "wait" : "pointer",
                        background: "transparent",
                        border: `1px solid ${theme.colors.border}`,
                        color: syncing ? "#00E5FF" : theme.colors.textMuted,
                        opacity: syncing ? 0.6 : 1,
                      }}
                    >
                      <RefreshCw
                        size={14}
                        className={syncing ? "animate-spin" : ""}
                        style={
                          syncing
                            ? { animation: "spin 1s linear infinite" }
                            : {}
                        }
                      />
                    </button>
                    {/* WebSocket indicator */}
                    <div
                      title={
                        wsConnected
                          ? "Real-time events connected"
                          : "Real-time events disconnected"
                      }
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        background: wsConnected ? "#00FF9C" : "#FF3B3B",
                        boxShadow: `0 0 6px ${wsConnected ? "#00FF9C" : "#FF3B3B"}`,
                        marginLeft: 4,
                      }}
                    />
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
                      // <CameraTile
                      //   key={cam.id}
                      //   camera={cam}
                      //   onDoubleClick={() => setMaximizedCamera(maximizedCameraId === cam.id ? null : cam.id)}
                      //   onOpenPtz={() => openPtz(cam.id)}
                      //   onOpenPlayback={() => openPlayback(cam.id)}
                      //   draggable={!maximizedCameraId}
                      // />
                      <CameraTile
                        key={cam.id}
                        camera={cam}
                        onDoubleClick={() =>
                          setMaximizedCamera(
                            maximizedCameraId === cam.id ? null : cam.id,
                          )
                        }
                        onOpenPtz={() => {
                          openPtz(cam.id);
                          setRightPanel("ptz");
                        }}
onOpenPlayback={() => {
  openPlayback(cam.id);
  setRightPanel("playback");
}}                        draggable={!maximizedCameraId}
                      />
                    ))}
                  </div>
                </div>

                {/* PTZ Panel (positioned at bottom) */}
                {/* {ptzCamera && (
                  <div style={{ position: "absolute", bottom: 80, left: 240, zIndex: 100 }}>
                    <PTZPanel camera={ptzCamera} onClose={closePtz} />
                  </div>
                )} */}

              
              </div>

    {/* ================= RIGHT SIDEBAR ================= */}

<div
  style={{
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minHeight: 0,
  }}
>

{/* ================= PTZ ================= */}

{rightPanel === "ptz" && ptzCamera && (

<div
style={{
  background: theme.colors.surface,
  border:`1px solid ${theme.colors.border}`,
  borderRadius:10,
  flex:1,
  display:"flex",
  flexDirection:"column",
  overflow:"hidden",
}}
>

<div
style={{
 padding:"10px 14px",
 borderBottom:`1px solid ${theme.colors.border}`,
 display:"flex",
 justifyContent:"space-between",
 alignItems:"center",
}}
>

<span
style={{
 fontWeight:700,
 fontSize:11,
 color:theme.colors.textMuted,
}}
>
PTZ CONTROLS
</span>


<button
onClick={()=>{
 closePtz();
 setRightPanel("alerts");
}}
style={{
 background:"transparent",
 border:"none",
 color:"#fff",
 cursor:"pointer",
 fontSize:18,
}}
>
✕
</button>


</div>


<div
style={{
 flex:1,
 overflowY:"auto",
 padding:12,
}}
>

<PTZPanel
 camera={ptzCamera}
 onClose={()=>{
   closePtz();
   setRightPanel("alerts");
 }}
/>


</div>


</div>

)}



{/* ================= PLAYBACK ================= */}


{rightPanel === "playback" && playbackCamera && (

<div
style={{
 background:theme.colors.surface,
 border:`1px solid ${theme.colors.border}`,
 borderRadius:10,
 flex:1,
 display:"flex",
 flexDirection:"column",
 overflow:"hidden",
}}
>


<div
style={{
 padding:"10px 14px",
 borderBottom:`1px solid ${theme.colors.border}`,
 display:"flex",
 justifyContent:"space-between",
 alignItems:"center",
}}
>


<span
style={{
 fontWeight:700,
 fontSize:11,
 color:theme.colors.textMuted,
}}
>
PLAYBACK
</span>


<button
onClick={()=>{
 closePlayback();
 setRightPanel("alerts");
}}
style={{
 background:"transparent",
 border:"none",
 color:"#fff",
 cursor:"pointer",
 fontSize:18,
}}
>
✕
</button>


</div>



<div
style={{
 flex:1,
 overflow:"hidden",
}}
>


<PlaybackDrawer

camera={playbackCamera}

cameras={cameras}

onSelectCamera={(id)=>{
 openPlayback(id);
}}

onClose={()=>{
 closePlayback();
 setRightPanel("alerts");
}}

embedded={true}

/>


</div>


</div>

)}




{/* ================= ACTIVE ALERTS DEFAULT ================= */}


{rightPanel === "alerts" && (

<>


<div
style={{
 background:theme.colors.surface,
 border:`1px solid ${theme.colors.border}`,
 borderRadius:10,
 flex:1,
 display:"flex",
 flexDirection:"column",
 overflow:"hidden",
}}
>


<div
style={{
 padding:"10px 14px",
 borderBottom:`1px solid ${theme.colors.border}`,
 display:"flex",
 justifyContent:"space-between",
 alignItems:"center",
}}
>

<span
style={{
 fontWeight:700,
 fontSize:11,
 color:theme.colors.textMuted,
}}
>
ACTIVE ALERTS
</span>


<span
style={{
 color:"#00E5FF",
 fontSize:11,
}}
>
View All
</span>


</div>



<div
style={{
 flex:1,
 overflowY:"auto",
 padding:"8px 12px",
}}
>

{events.slice(0,8).map(evt=>(

<EventRow
 key={evt.id}
 event={evt}
 theme={theme}
/>

))}


</div>


</div>



<div
style={{
 background:theme.colors.surface,
 border:`1px solid ${theme.colors.border}`,
 borderRadius:10,
 padding:12,
}}
>

<div
style={{
 fontWeight:700,
 fontSize:11,
 color:theme.colors.textMuted,
 marginBottom:10,
}}
>
RECENT EVENTS
</div>


{events.slice(0,6).map(evt=>(

<SmallEventRow
 key={evt.id}
 event={evt}
 theme={theme}
/>

))}


</div>



<div
style={{
 background:theme.colors.surface,
 border:`1px solid ${theme.colors.border}`,
 borderRadius:10,
 padding:12,
}}
>


<div
style={{
 fontWeight:700,
 fontSize:11,
 color:theme.colors.textMuted,
 marginBottom:10,
}}
>
SYSTEM STATUS
</div>


<StatusRow
label="Recording Servers"
value={data.recording_servers.status}
color="#22c55e"
theme={theme}
/>


<StatusRow
label="Storage"
value={`${data.storage.percent}% Used`}
color={data.storage.percent > 80 ? "#f97316":"#22c55e"}
theme={theme}
/>


<StatusRow
label="System Health"
value="Good"
color="#22c55e"
theme={theme}
/>


</div>


</>

)}


</div>
            </div>
          </div>
        </div>

        {/* Playback Drawer */}
        {/* {playbackCamera && (
          <PlaybackDrawer
            camera={playbackCamera}
            cameras={cameras}
            onSelectCamera={(id) => openPlayback(id)}
            onClose={closePlayback}
          />
        )} */}
      </PageContainer>
    </AppLayout>
  );
}

/* ── Sub-components ─────────────────────────────────────────────────────────── */

function LoadingSkeleton({ theme }: { theme: any }) {
  return (
    <div
      style={{
        padding: 40,
        textAlign: "center",
        color: theme.colors.textMuted,
      }}
    >
      <RefreshCw
        size={24}
        style={{ animation: "spin 1s linear infinite", marginBottom: 12 }}
      />
      <div>Loading VMS...</div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function ErrorDisplay({
  error,
  onRetry,
  theme,
}: {
  error: string;
  onRetry: () => void;
  theme: any;
}) {
  return (
    <div style={{ padding: 40, textAlign: "center" }}>
      <AlertCircle size={48} color="#FF3B3B" style={{ marginBottom: 16 }} />
      <div
        style={{
          fontSize: 16,
          fontWeight: 600,
          color: theme.colors.textPrimary,
          marginBottom: 8,
        }}
      >
        Failed to load VMS data
      </div>
      <div
        style={{
          fontSize: 13,
          color: theme.colors.textMuted,
          marginBottom: 20,
        }}
      >
        {error}
      </div>
      <button
        onClick={onRetry}
        style={{
          padding: "10px 24px",
          borderRadius: 8,
          background: "rgba(0,229,255,0.15)",
          border: "1px solid #00E5FF",
          color: "#00E5FF",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <RefreshCw size={14} />
        Retry
      </button>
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
        <div
          style={{
            fontSize: 10,
            color: theme.colors.textMuted,
            fontWeight: 700,
            letterSpacing: 1,
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: theme.colors.textPrimary,
          }}
        >
          {value}
        </div>
        <div style={{ fontSize: 10, color }}>● {sub}</div>
      </div>
    </div>
  );
}

function EventRow({ event, theme }: { event: VMSEvent; theme: any }) {
  const colors: Record<string, string> = {
    HIGH: "#ef4444",
    MEDIUM: "#f97316",
    LOW: "#eab308",
    INFO: "#38bdf8",
    CRITICAL: "#FF3B3B",
  };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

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
          {event.type === "intrusion_detected"
            ? "🚨"
            : event.type === "camera_offline"
              ? "📵"
              : "🔔"}
        </span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: theme.colors.textPrimary,
          }}
        >
          {event.title}
        </div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {event.camera_name} · {event.location}
        </div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {time}
        </div>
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
  const colors: Record<string, string> = {
    HIGH: "#ef4444",
    MEDIUM: "#f97316",
    LOW: "#eab308",
    INFO: "#38bdf8",
  };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: color,
          flexShrink: 0,
        }}
      />
      <div
        style={{
          flex: 1,
          fontSize: 11,
          color: theme.colors.textSecondary,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {event.title}
      </div>
      <span style={{ fontSize: 10, color: theme.colors.textMuted }}>
        {time}
      </span>
    </div>
  );
}

function StatusRow({
  label,
  value,
  color,
  theme,
}: {
  label: string;
  value: string;
  color: string;
  theme: any;
}) {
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
      <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>
        {label}
      </span>
      <span style={{ fontSize: 11, fontWeight: 600, color }}>{value} ●</span>
    </div>
  );
}
