import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * VMSDashboardPage — Enterprise C4ISR Command Center
 * ===================================================
 * Live camera grid + Operator Intelligence Panel (right sidebar)
 * with real-time WebSocket updates, incident workflow, and
 * investigation workspace drawer.
 *
 * Layout preserved:
 *   [CameraTree 260px] | [Camera Grid flex:1] | [Sidebar 320px]
 *
 * Routing preserved: /vms → live, /vms/playback → playback
 */

import React, { useEffect, useState, useMemo, useCallback, memo } from "react";
import { resolveAlertTitle, isTransportIdentifier, formatLabel, formatAlertTitle } from "../../../utils/alertTitle";
import {
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  Square,
  Save,
  RotateCw,
  AlertCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  WifiOff,
  Camera,
  Bell,
  Clock,
  MapPin,
  ExternalLink,
  Play,
  ChevronRight,
  X,
  CheckCircle,
  XCircle,
  RotateCcw,
  FileText,
  Monitor,
  Activity,
  Image as ImageIcon,
  MessageSquare,
  Target,
  User,
  Hash,
  Zap,
  AlertTriangle,
  Eye,
  Move3d,
} from "lucide-react";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCameras,
  vmsGroups,
  vmsEvents,
  vmsHierarchy,
  vmsSyncCameras,
  vmsIncidents,
  vmsIncident,
  vmsUpdateIncident,
  vmsResolveIncident,
  vmsCloseIncident,
  vmsReopenIncident,
  vmsCreateIncident,
  type VMSCamera,
  type VMSEvent,
  type VMSHierarchy,
  type VMSIncident,
} from "../api";

import { useVmsStore, GridLayout } from "../store/vmsStore";
import CameraTile from "../components/CameraTile";
import { openAlertPlayback } from "../utils/alertPlayback";
import CameraTree from "../components/CameraTree";
import PTZPanel from "../components/PTZPanel";
import SnapshotDialog from "../components/SnapshotDialog";
import BookmarkModal from "../components/BookmarkModal";
import { useSnapshot, type SnapshotResult } from "../hooks/useSnapshot";
import { useVMSWebSocket } from "../hooks/useVMSWebSocket";
import { useMilestoneAlertFrame } from "../hooks/useMilestoneAlertFrame";

// ─── Constants ────────────────────────────────────────────────────────────────

const LAYOUTS: { value: GridLayout; icon: React.ReactNode; cols: number }[] = [
  { value: "1x1", icon: <Square size={14} />, cols: 1 },
  { value: "2x2", icon: <Grid2x2 size={14} />, cols: 2 },
  { value: "3x3", icon: <Grid3x3 size={14} />, cols: 3 },
  { value: "4x4", icon: <LayoutGrid size={14} />, cols: 4 },
  { value: "5x5", icon: <LayoutGrid size={14} />, cols: 5 },
];

const SEV_COLORS: Record<string, string> = {
  critical: "#FF3B3B",
  high: "#FF3B3B",
  medium: "#FFB020",
  low: "#eab308",
  info: "#38bdf8",
};

function sevColor(s?: string) {
  return SEV_COLORS[(s || "info").toLowerCase()] ?? "#38bdf8";
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function VMSDashboardPage() {
  const { theme } = useTheme();

  const [activeTab, setActiveTab] = useState<"live" | "playback">("live");
  const [rightPanel, setRightPanel] = useState<"alerts" | "ptz">("alerts");
  const [alertSubTab, setAlertSubTab] = useState<"alerts" | "incidents">("alerts");

  // Store
  const storeCameras = useVmsStore((s) => s.cameras);
  const setStoreCameras = useVmsStore((s) => s.setCameras);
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

  // Data
  const [cameras, setCameras] = useState<VMSCamera[]>(() => useVmsStore.getState().cameras || []);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [events, setEvents] = useState<VMSEvent[]>([]);
  const [incidents, setIncidents] = useState<VMSIncident[]>([]);
  const [hierarchy, setHierarchy] = useState<VMSHierarchy>({});

  // Incident drawer
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [loading, setLoading] = useState(() => (useVmsStore.getState().cameras || []).length === 0);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [cameraRefreshKey, setCameraRefreshKey] = useState(0);

  // Bookmark modal state
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
  const [bookmarkModalCamera, setBookmarkModalCamera] = useState<VMSCamera | null>(null);
  const [bookmarkModalTrigger, setBookmarkModalTrigger] = useState<Date>(new Date());

  const handleOpenLiveBookmark = useCallback((camera: VMSCamera) => {
    setBookmarkModalCamera(camera);
    setBookmarkModalTrigger(new Date());
    setBookmarkModalOpen(true);
  }, []);

  // Selection / Highlight state
  const [selectedGridCameraId, setSelectedGridCameraId] = useState<string | null>(null);

  // Alert Filters
  const [filterSeverity, setFilterSeverity] = useState<string>("ALL");
  const [filterEventType, setFilterEventType] = useState<string>("ALL");

  // Evidence Preview Zoom
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // WebSocket
  const { events: wsEvents, connected: wsConnected } = useVMSWebSocket({ autoConnect: true });

  // Sync state when store cameras update
  useEffect(() => {
    if (storeCameras && storeCameras.length > 0) {
      setCameras(storeCameras);
      if (cameraOrder.length === 0) {
        setCameraOrder(storeCameras.map((cam: VMSCamera) => cam.id));
      }
      setLoading(false);
    }
  }, [storeCameras, cameraOrder.length, setCameraOrder]);

  // Snapshot
  const { capture: captureSnapshot, setDirectSnapshot, snapshot, reset: resetSnapshot } = useSnapshot();
  const handleSnapshot = useCallback(
    (cameraId: string, cameraName: string, directSnap?: SnapshotResult) => {
      if (directSnap) {
        setDirectSnapshot(directSnap);
      } else {
        captureSnapshot(cameraId, cameraName);
      }
    },
    [captureSnapshot, setDirectSnapshot]
  );

  // ── Derived metrics ───────────────────────────────────────────────────────

  const incidentCameraIds = useMemo(() => {
    const ids = new Set<string>();
    incidents.forEach((inc) => {
      if (inc.status !== "resolved" && inc.status !== "closed") {
        if (inc.camera_id) ids.add(inc.camera_id);
        if ((inc as any).camera_ids) {
          (inc as any).camera_ids.forEach((cid: string) => ids.add(cid));
        }
      }
    });
    return ids;
  }, [incidents]);

  const alertCountByCameraId = useMemo(() => {
    const counts: Record<string, number> = {};
    events.forEach((e) => {
      if (e.camera_id && !e.acknowledged) {
        counts[e.camera_id] = (counts[e.camera_id] ?? 0) + 1;
      }
    });
    return counts;
  }, [events]);

  const incidentCountByCameraId = useMemo(() => {
    const counts: Record<string, number> = {};
    incidents.forEach((inc) => {
      if (inc.status !== "resolved" && inc.status !== "closed" && inc.camera_id) {
        counts[inc.camera_id] = (counts[inc.camera_id] ?? 0) + 1;
      }
    });
    return counts;
  }, [incidents]);

  const criticalIncidents = useMemo(
    () => incidents.filter((i) => i.severity?.toLowerCase() === "critical").length,
    [incidents]
  );

  const onlineCameras = useMemo(
    () => cameras.filter((c) => c.status === "online").length,
    [cameras]
  );

  const activeAlerts = useMemo(
    () => events.filter((e) => !e.acknowledged).length,
    [events]
  );

  // ── Progressive Hydration Loaders ─────────────────────────────────────────

  const fetchCamerasAndGroups = useCallback(
    async (forceRefresh = false) => {
      const existingCams = useVmsStore.getState().cameras;
      const needCamerasFetch = forceRefresh || !existingCams || existingCams.length === 0;

      try {
        const [camerasRes, groupsRes] = await Promise.all([
          needCamerasFetch ? vmsCameras().catch(() => ({ data: [] })) : Promise.resolve({ data: existingCams }),
          vmsGroups().catch(() => ({ data: [] })),
        ]);

        const camerasData = Array.isArray(camerasRes?.data) ? camerasRes.data : existingCams || [];
        const groupsData = Array.isArray(groupsRes?.data) ? groupsRes.data : [];

        setCameras(camerasData);
        setStoreCameras(camerasData);
        setGroups(groupsData);

        if (cameraOrder.length === 0 && camerasData.length > 0) {
          setCameraOrder(camerasData.map((cam: VMSCamera) => cam.id));
        }
      } catch (err) {
        console.error("[VMSDashboardPage] Failed to fetch cameras/groups:", err);
      } finally {
        setLoading(false);
      }
    },
    [cameraOrder.length, setCameraOrder, setStoreCameras]
  );

  const fetchEvents = useCallback(async () => {
    try {
      const eventsRes = await vmsEvents({ limit: 50 }).catch(() => ({ data: [] }));
      const eventsData = Array.isArray(eventsRes?.data) ? eventsRes.data : [];
      setEvents(
        eventsData.map((ev: any, idx: number) => {
          const rawTitle =
            ev.title && !ev.title.toLowerCase().includes("alarm definition")
              ? ev.title
              : (ev.payload?.message || ev.type || ev.event_name || "Security Alert");
          return {
            ...ev,
            id: String(
              ev.id ||
                ev.event_id ||
                ev.alert_id ||
                (ev.payload && (ev.payload.id || ev.payload.event_id)) ||
                `evt_${ev.timestamp || Date.now()}_${idx}`
            ),
            title: formatAlertTitle(rawTitle),
            payload: ev.payload || {},
          };
        })
      );
    } catch (err) {
      console.error("[VMSDashboardPage] Failed to fetch events:", err);
    }
  }, []);

  const fetchIncidents = useCallback(async () => {
    try {
      const incidentsRes = await vmsIncidents({ status: "open", limit: 50 }).catch(() => ({ data: [] }));
      const incidentsData = Array.isArray(incidentsRes?.data) ? incidentsRes.data : [];
      setIncidents(
        incidentsData.map((inc: VMSIncident, idx: number) => ({
          ...inc,
          id: String(inc.id || `inc_${idx}`),
          title: resolveAlertTitle({
            title: inc.title,
          }),
        }))
      );
    } catch (err) {
      console.error("[VMSDashboardPage] Failed to fetch incidents:", err);
    }
  }, []);

  const fetchData = useCallback(
    async (showLoading = true, forceRefresh = false) => {
      if (showLoading && useVmsStore.getState().cameras.length === 0) {
        setLoading(true);
      }
      setError(null);

      // Progressive hydration:
      // 1. Critical path: Load cameras & groups and render shell immediately
      fetchCamerasAndGroups(forceRefresh);

      // 2. Non-critical path: Independent alert and incident streams
      fetchEvents();
      fetchIncidents();
    },
    [fetchCamerasAndGroups, fetchEvents, fetchIncidents]
  );

  const handleCreateIncident = useCallback(
    async (evt: VMSEvent) => {
      try {
        await vmsCreateIncident({
          title: evt.title,
          description: `Manual incident escalated from alert: ${evt.title} (Type: ${evt.type}) on camera: ${evt.camera_name || "Unknown"}.`,
          severity: evt.severity || "MEDIUM",
          camera_ids: evt.camera_id ? [evt.camera_id] : [],
        });
        await fetchData(false);
      } catch (err) {
        console.error("Failed to escalate event to incident:", err);
        window.alert("Failed to escalate event to incident.");
      }
    },
    [fetchData]
  );

  const handleOpenCameraForCam = useCallback(
    (cameraId?: string) => {
      if (!cameraId) return;
      const cam = cameras.find(
        (c) => c.id === cameraId || (c.provider_camera_id && c.provider_camera_id === cameraId)
      );
      if (cam) {
        setLayout("1x1");
        setCameraOrder([cam.id, ...cameraOrder.filter((id) => id !== cam.id)]);
        setMaximizedCamera(cam.id);
      }
    },
    [cameras, cameraOrder, setCameraOrder, setLayout, setMaximizedCamera]
  );

  const handleOpenPlaybackForCam = useCallback(
    (cameraId?: string, alertTime?: string, alertTitle?: string) => {
      if (!cameraId) return;
      const cam = cameras.find(
        (c) => c.id === cameraId || (c.provider_camera_id && c.provider_camera_id === cameraId)
      );
      const targetId = cam ? cam.id : cameraId;
      if (!targetId) return;
      // From an alert: 3-hour window, playing from the alert time (shared with the Alerts page).
      openAlertPlayback(targetId, alertTime, alertTitle);
    },
    [cameras]
  );

  const handleAlertClickForCam = useCallback(
    (cameraId?: string) => {
      if (!cameraId) return;
      const cam = cameras.find(
        (c) => c.id === cameraId || (c.provider_camera_id && c.provider_camera_id === cameraId)
      );
      const targetId = cam ? cam.id : cameraId;
      if (targetId) {
        setSelectedGridCameraId(targetId);
        const el = document.getElementById(`cam-tile-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    },
    [cameras]
  );


  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const interval = setInterval(() => fetchData(false), 10000);
    return () => clearInterval(interval);
  }, [fetchData]);

  // ── Restore normal VMS layout & clean up PTZ when exiting fullscreen ────────
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        closePtz();
        setRightPanel("alerts");
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [closePtz]);

  // ── Keep rightPanel in sync with PTZ state ─────────────────────────────────
  useEffect(() => {
    if (!ptzCameraId && rightPanel === "ptz") {
      setRightPanel("alerts");
    }
  }, [ptzCameraId, rightPanel]);

  // ── WebSocket event handling ──────────────────────────────────────────────

  useEffect(() => {
    if (wsEvents.length === 0) return;

    wsEvents.forEach((e: any) => {
      const eventType = e.event || e.type;
      if (
        eventType &&
        (eventType.startsWith("incident_") ||
          eventType === "incident_created" ||
          eventType === "incident_updated")
      ) {
        const incident = e.incident || e.payload?.incident;
        if (incident) {
          // Sanitize incident title – never expose transport identifiers
          const sanitizedIncident = {
            ...incident,
            id: String(incident.id || `inc_${Date.now()}`),
            title: resolveAlertTitle({ title: incident.title }),
          };
          setIncidents((prev) => {
            if (
              sanitizedIncident.status === "resolved" ||
              sanitizedIncident.status === "closed" ||
              eventType === "incident_resolved" ||
              eventType === "incident_closed"
            ) {
              return prev.filter((i) => i.id !== sanitizedIncident.id);
            }
            const idx = prev.findIndex((i) => i.id === sanitizedIncident.id);
            if (idx > -1) {
              const copy = [...prev];
              copy[idx] = sanitizedIncident;
              return copy;
            }
            return [sanitizedIncident, ...prev];
          });
        }
      }
    });

    const filteredWs = wsEvents.filter(
      (e: any) => !(e.event || e.type || "").startsWith("incident_")
    );

    if (filteredWs.length > 0) {
      const newEvents: VMSEvent[] = filteredWs.map((e, idx) => {
        const payloadDict = (e.payload || {}) as any;
        const evtId = String(
          e.id ||
            payloadDict.id ||
            payloadDict.event_id ||
            `ws_evt_${payloadDict.timestamp || Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`
        );
        return {
          id: evtId,
          type: payloadDict.event_type || e.type,
          title: formatAlertTitle(payloadDict.title || payloadDict.event_name || e.type),
          severity: (((e as any).severity || payloadDict.severity || "INFO") as string).toUpperCase(),
          camera_id: payloadDict.camera_id || "",
          camera_name: payloadDict.camera_name || "",
          location: payloadDict.zone_id || "",
          timestamp: payloadDict.timestamp || new Date().toISOString(),
          acknowledged: false,
          payload: payloadDict,
        };
      });
      setEvents((prev) => {
        const combined = [...newEvents, ...prev];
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

  // ── Auto-rotate ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (!autoRotate || savedLayouts.length < 2) return;
    const timer = setInterval(() => {
      const currentIdx = savedLayouts.findIndex(
        (l) => l.id === useVmsStore.getState().activeLayoutId
      );
      const nextIdx = (currentIdx + 1) % savedLayouts.length;
      loadLayout(savedLayouts[nextIdx].id);
    }, autoRotateInterval * 1000);
    return () => clearInterval(timer);
  }, [autoRotate, savedLayouts, autoRotateInterval, loadLayout]);

  // ── Camera grid ───────────────────────────────────────────────────────────

  const sortedCameras = useMemo(() => {
    const order = cameraOrder.length ? cameraOrder : cameras.map((c) => c.id);
    const camMap = new Map(cameras.map((c) => [c.id, c]));
    const ordered = order.map((id) => camMap.get(id)).filter(Boolean) as VMSCamera[];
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
      const aInc = incidentCameraIds.has(a.id) ? 0 : 1;
      const bInc = incidentCameraIds.has(b.id) ? 0 : 1;
      if (aInc !== bInc) return aInc - bInc;
      const aOn = a.status === "online" ? 0 : 1;
      const bOn = b.status === "online" ? 0 : 1;
      return aOn - bOn;
    });
  }, [cameras, cameraOrder, favoriteIds, priorityIds, incidentCameraIds]);

  const layoutConfig = LAYOUTS.find((l) => l.value === layout) || LAYOUTS[3];
  const gridCols = maximizedCameraId ? 1 : layoutConfig.cols;
  const gridRows = maximizedCameraId ? 1 : layoutConfig.cols;
  const maxTiles = gridCols * gridCols;
  const displayCameras = maximizedCameraId
    ? sortedCameras.filter((c) => c.id === maximizedCameraId)
    : sortedCameras.slice(0, maxTiles);

  const ptzCamera = cameras.find((c) => c.id === ptzCameraId);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleSaveLayout = () => {
    const name = prompt("Layout name:", `View ${savedLayouts.length + 1}`);
    if (name) saveLayout(name, layout, displayCameras.map((c) => c.id));
  };

  const handleTabChange = (tab: "live" | "playback") => {
    useVmsStore.getState().setActiveMode(tab);
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const { data } = await vmsSyncCameras();
      await fetchData(false, true);

      setCameraRefreshKey((prev) => prev + 1);

      const msg = `Sync complete: ${data.created || 0} created, ${data.updated || 0} updated`;
      setSyncResult(msg);
      setTimeout(() => setSyncResult(null), 5000);
    } catch {
      setSyncResult("Sync failed. Check connection.");
      setTimeout(() => setSyncResult(null), 5000);
    } finally {
      setSyncing(false);
    }
  };

  const handleSelectIncident = useCallback(
    (incident: VMSIncident) => {
      if (incident.camera_id) {
        const cam = cameras.find((c) => c.id === incident.camera_id);
        if (cam) {
          setLayout("1x1");
          setCameraOrder([cam.id, ...cameraOrder.filter((id) => id !== cam.id)]);
          setMaximizedCamera(cam.id);
        }
      } else if ((incident as any).camera_ids?.length > 0) {
        const cam = cameras.find((c) => c.id === (incident as any).camera_ids[0]);
        if (cam) {
          setLayout("1x1");
          setCameraOrder([cam.id, ...cameraOrder.filter((id) => id !== cam.id)]);
          setMaximizedCamera(cam.id);
        }
      }
      setSelectedIncidentId(incident.id);
      setIsDrawerOpen(true);
    },
    [cameras, cameraOrder, setCameraOrder, setLayout, setMaximizedCamera]
  );

  const uniqueEventTypes = useMemo(() => {
    const types = new Set<string>();
    events.forEach((e) => {
      if (e.type) types.add(e.type);
    });
    return ["ALL", ...Array.from(types)];
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      const matchSev = filterSeverity === "ALL" || e.severity?.toLowerCase() === filterSeverity.toLowerCase();
      const matchType = filterEventType === "ALL" || e.type === filterEventType;
      return matchSev && matchType;
    });
  }, [events, filterSeverity, filterEventType]);

  // ── Loading / Error states ────────────────────────────────────────────────

  if (loading && cameras.length === 0) {
    return <LoadingSkeleton theme={theme} />;
  }

  if (error && cameras.length === 0) {
    return <ErrorDisplay error={error} onRetry={() => fetchData()} theme={theme} />;
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", flex: 1, minHeight: 0, gap: 0 }}>
          {/* ── Left: Camera Tree ── */}
          <CameraTree
            cameras={cameras}
            groups={groups}
            hierarchy={hierarchy}
            incidentCameraIds={incidentCameraIds}
            alertCountByCameraId={alertCountByCameraId}
            incidentCountByCameraId={incidentCountByCameraId}
            onSelectCamera={(cam) => {
              setMaximizedCamera(cam.id);
              useVmsStore.getState().setSelectedCameraId(cam.id);
            }}
          />

          {/* ── Main content ── */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, overflow: "hidden" }}>
            {/* Live View Sub-header / Status Strip */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                padding: "8px 16px",
                borderBottom: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                flexShrink: 0,
              }}
            >
              {/* ── Compact Status Strip ── */}
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <StatusPill
                  icon={<ShieldAlert size={10} />}
                  label="INCIDENTS"
                  value={incidents.length}
                  color={incidents.length > 0 ? "#FF3B3B" : "#4F6B85"}
                />
                <StatusPill
                  icon={<Zap size={10} />}
                  label="CRITICAL"
                  value={criticalIncidents}
                  color={criticalIncidents > 0 ? "#FF3B3B" : "#4F6B85"}
                  flash={criticalIncidents > 0}
                />
                <StatusPill
                  icon={<Bell size={10} />}
                  label="ALERTS"
                  value={activeAlerts}
                  color={activeAlerts > 0 ? "#FFB020" : "#4F6B85"}
                />
                <StatusPill
                  icon={<Camera size={10} />}
                  label="ONLINE"
                  value={`${onlineCameras}/${cameras.length}`}
                  color="#00FF9C"
                />
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "3px 8px",
                    borderRadius: 4,
                    background: "rgba(0,0,0,0.15)",
                    border: `1px solid ${theme.colors.border}`,
                  }}
                  title={wsConnected ? "WebSocket Connected" : "WebSocket Disconnected"}
                >
                  {wsConnected ? (
                    <Wifi size={10} color="#00FF9C" />
                  ) : (
                    <WifiOff size={10} color="#FF3B3B" />
                  )}
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: wsConnected ? "#00FF9C" : "#FF3B3B",
                      letterSpacing: 0.8,
                    }}
                  >
                    {wsConnected ? "WS" : "DISC"}
                  </span>
                </div>
              </div>
            </div>

            {/* ── Live Grid + Right Sidebar ── */}
            <div
              style={{
                flex: 1,
                display: "grid",
                gridTemplateColumns: "1fr 320px",
                gap: 10,
                padding: "10px 14px 14px",
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              {/* ── Camera Grid Panel ── */}
              <div
                style={{
                  background: theme.colors.surface,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: 10,
                  display: "flex",
                  flexDirection: "column",
                  minHeight: 0,
                  overflow: "hidden",
                }}
              >
                {/* Grid toolbar */}
                <div
                  style={{
                    padding: "8px 12px",
                    borderBottom: `1px solid ${theme.colors.border}`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    background: "rgba(0,0,0,0.12)",
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#00E5FF",
                        letterSpacing: 1.5,
                      }}
                    >
                      LIVE VIEW
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        color: theme.colors.textMuted,
                        background: "rgba(0,0,0,0.2)",
                        padding: "1px 6px",
                        borderRadius: 3,
                      }}
                    >
                      {displayCameras.length} cameras
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {LAYOUTS.map((l) => (
                      <button
                        key={l.value}
                        onClick={() => {
                          setLayout(l.value);
                          setMaximizedCamera(null);
                        }}
                        title={l.value}
                        style={{
                          width: 28,
                          height: 26,
                          borderRadius: 5,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          background:
                            layout === l.value && !maximizedCameraId
                              ? "rgba(0,229,255,0.15)"
                              : "transparent",
                          border: `1px solid ${
                            layout === l.value && !maximizedCameraId
                              ? "#00E5FF"
                              : theme.colors.border
                          }`,
                          color:
                            layout === l.value && !maximizedCameraId
                              ? "#00E5FF"
                              : theme.colors.textMuted,
                        }}
                      >
                        {l.icon}
                      </button>
                    ))}
                    {savedLayouts.length > 0 && (
                      <select
                        onChange={(e) => loadLayout(e.target.value)}
                        style={{
                          padding: "4px 7px",
                          borderRadius: 5,
                          background: theme.colors.background,
                          border: `1px solid ${theme.colors.border}`,
                          color: theme.colors.textSecondary,
                          fontSize: 10,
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
                    <IconBtn
                      icon={<Save size={12} />}
                      title="Save current layout"
                      onClick={handleSaveLayout}
                    />
                    <IconBtn
                      icon={<RotateCw size={12} style={autoRotate ? { animation: "spin 2s linear infinite" } : {}} />}
                      title={autoRotate ? "Stop auto-rotate" : "Auto-rotate layouts"}
                      onClick={() => setAutoRotate(!autoRotate)}
                      active={autoRotate}
                    />
                    <IconBtn
                      icon={
                        <RefreshCw
                          size={12}
                          style={syncing ? { animation: "spin 1s linear infinite" } : {}}
                        />
                      }
                      title="Sync cameras from provider"
                      onClick={handleSync}
                      disabled={syncing}
                    />
                    {maximizedCameraId && (
                      <button
                        onClick={() => setMaximizedCamera(null)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 5,
                          background: "rgba(255,59,59,0.15)",
                          border: "1px solid #FF3B3B",
                          color: "#FF6B6B",
                          fontSize: 10,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <X size={10} /> Exit
                      </button>
                    )}
                  </div>
                </div>

                {/* Camera grid */}
                <div
                  className="vms-scroll"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    padding: 10,
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
                      gridTemplateRows: `repeat(${gridRows}, minmax(0, 1fr))`,
                      gap: 10,
                      height: "100%",
                      width: "100%",
                      minHeight: 0,
                      flex: 1,
                    }}
                  >
                    {displayCameras.map((cam) => (
                      <CameraTile
                        // key={cam.id}
                        key={`${cam.id}-${cameraRefreshKey}`}
                        camera={cam}
                        isSelected={selectedGridCameraId === cam.id}
                        hasActiveIncident={incidentCameraIds.has(cam.id)}
                        alertCount={alertCountByCameraId[cam.id] ?? 0}
                        incidentCount={incidentCountByCameraId[cam.id] ?? 0}
                        incidentSeverity={
                          incidents.find(
                            (i) =>
                              i.camera_id === cam.id &&
                              i.status !== "resolved" &&
                              i.status !== "closed"
                          )?.severity
                        }
                        onDoubleClick={() =>
                          setMaximizedCamera(maximizedCameraId === cam.id ? null : cam.id)
                        }
                        onOpenPtz={() => {
                          openPtz(cam.id);
                          setRightPanel("ptz");
                        }}
                        onClosePtz={() => {
                          closePtz();
                          setRightPanel("alerts");
                        }}
                        onOpenPlayback={() => useVmsStore.getState().openPlayback(cam.id)}
                        onBookmark={handleOpenLiveBookmark}
                        onSnapshot={handleSnapshot}
                        draggable={!maximizedCameraId}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Right Sidebar ── */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 0 }}>
                {/* PTZ Panel */}
                {rightPanel === "ptz" && ptzCamera ? (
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
                        padding: "8px 12px",
                        borderBottom: `1px solid ${theme.colors.border}`,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: "rgba(0,0,0,0.12)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <Move3d size={12} color="#00E5FF" />
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: "#00E5FF",
                            letterSpacing: 1,
                          }}
                        >
                          PTZ CONTROLS
                        </span>
                      </div>
                      <button
                        onClick={() => {
                          closePtz();
                          setRightPanel("alerts");
                        }}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: theme.colors.textMuted,
                          cursor: "pointer",
                        }}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="vms-scroll" style={{ flex: 1, overflowY: "auto", padding: 12 }}>
                      <PTZPanel
                        camera={ptzCamera}
                        onClose={() => {
                          closePtz();
                          setRightPanel("alerts");
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        background: theme.colors.surface,
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: 10,
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        overflow: "hidden",
                        minHeight: 0,
                      }}
                    >
                      {/* Panel header with tabs */}
                      <div
                        style={{
                          display: "flex",
                          borderBottom: `1px solid ${theme.colors.border}`,
                          background: "rgba(0,0,0,0.15)",
                        }}
                      >
                        <SidebarTab
                          label="Alerts"
                          count={activeAlerts}
                          active={alertSubTab === "alerts"}
                          onClick={() => setAlertSubTab("alerts")}
                          color="#FFB020"
                          theme={theme}
                        />
                        <SidebarTab
                          label="Incidents"
                          count={incidents.length}
                          active={alertSubTab === "incidents"}
                          onClick={() => setAlertSubTab("incidents")}
                          color="#FF3B3B"
                          theme={theme}
                        />
                      </div>

                      {/* Tab content */}
                      <div className="vms-scroll" style={{ flex: 1, overflowY: "auto" }}>
                        {alertSubTab === "alerts" ? (
                          <div style={{ padding: "6px 0" }}>
                            {/* Alert Filters Panel */}
                            <div
                              style={{
                                padding: "6px 10px 10px",
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr",
                                gap: 6,
                                borderBottom: `1px solid ${theme.colors.border}`,
                                marginBottom: 6,
                              }}
                            >
                              <div>
                                <div style={{ fontSize: 8, color: theme.colors.textMuted, marginBottom: 2, letterSpacing: 0.5 }}>SEVERITY</div>
                                <select
                                  value={filterSeverity}
                                  onChange={(e) => setFilterSeverity(e.target.value)}
                                  style={{
                                    width: "100%",
                                    background: theme.colors.surface,
                                    border: `1px solid ${theme.colors.border}`,
                                    color: theme.colors.textPrimary,
                                    fontSize: 10,
                                    borderRadius: 4,
                                    padding: "3px 4px",
                                    outline: "none",
                                  }}
                                >
                                  <option value="ALL">All Severities</option>
                                  <option value="CRITICAL">Critical</option>
                                  <option value="HIGH">High</option>
                                  <option value="MEDIUM">Medium</option>
                                  <option value="LOW">Low</option>
                                  <option value="INFO">Info</option>
                                </select>
                              </div>
                              <div>
                                <div style={{ fontSize: 8, color: theme.colors.textMuted, marginBottom: 2, letterSpacing: 0.5 }}>EVENT TYPE</div>
                                <select
                                  value={filterEventType}
                                  onChange={(e) => setFilterEventType(e.target.value)}
                                  style={{
                                    width: "100%",
                                    background: theme.colors.surface,
                                    border: `1px solid ${theme.colors.border}`,
                                    color: theme.colors.textPrimary,
                                    fontSize: 10,
                                    borderRadius: 4,
                                    padding: "3px 4px",
                                    outline: "none",
                                  }}
                                >
                                  {uniqueEventTypes.map((t) => (
                                    <option key={t} value={t}>
                                      {t === "ALL" ? "All Types" : formatLabel(t)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {filteredEvents.length === 0 ? (
                              <EmptyState
                                icon={<Bell size={20} />}
                                label={events.length === 0 ? "No alerts" : "No alerts match filters"}
                                theme={theme}
                              />
                            ) : (
                              filteredEvents.map((evt) => (
                                <AlertCard
                                  key={evt.id}
                                  event={evt}
                                  camera={cameras.find(
                                    (c) =>
                                      c.id === evt.camera_id ||
                                      (c.provider_camera_id &&
                                        (c.provider_camera_id === evt.camera_id ||
                                          c.provider_camera_id === (evt as any).provider_camera_id))
                                  )}
                                  onOpenCamera={() => handleOpenCameraForCam(evt.camera_id)}
                                  onOpenPlayback={() =>
                                    handleOpenPlaybackForCam(evt.camera_id, evt.timestamp, evt.title)
                                  }
                                  onCreateIncident={() => handleCreateIncident(evt)}
                                  onAlertClick={() => handleAlertClickForCam(evt.camera_id)}
                                  onPreviewImage={setPreviewImage}
                                  theme={theme}
                                />
                              ))
                            )}
                          </div>
                        ) : (
                          <div style={{ padding: "6px 0" }}>
                            {incidents.length === 0 ? (
                              <EmptyState
                                icon={<ShieldCheck size={20} />}
                                label="No active incidents"
                                theme={theme}
                              />
                            ) : (
                              incidents.map((inc) => (
                                <IncidentCard
                                  key={inc.id}
                                  incident={inc}
                                  camera={cameras.find((c) => c.id === inc.camera_id)}
                                  onClick={() => handleSelectIncident(inc)}
                                  onResolveIncident={async (id) => {
                                    try {
                                      await vmsResolveIncident(id);
                                      await fetchData(false);
                                    } catch (err) {
                                      console.error("Failed to resolve incident:", err);
                                      window.alert("Failed to resolve incident.");
                                    }
                                  }}
                                  onOpenCamera={() => {
                                    const cam = cameras.find((c) => c.id === inc.camera_id);
                                    if (cam) {
                                      setLayout("1x1");
                                      setCameraOrder([
                                        cam.id,
                                        ...cameraOrder.filter((id) => id !== cam.id),
                                      ]);
                                      setMaximizedCamera(cam.id);
                                    }
                                  }}
                                  onOpenPlayback={() =>
                                    useVmsStore.getState().openPlayback(inc.camera_id)
                                  }
                                  theme={theme}
                                />
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* System Status mini-panel */}
                    <div
                      style={{
                        background: theme.colors.surface,
                        border: `1px solid ${theme.colors.border}`,
                        borderRadius: 10,
                        padding: "10px 12px",
                      }}
                    >
                      <div
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: theme.colors.textMuted,
                          letterSpacing: 1.5,
                          marginBottom: 8,
                        }}
                      >
                        SYSTEM STATUS
                      </div>
                      {/* <SystemStatusRow
                        label="WebSocket"
                        status={wsConnected ? "CONNECTED" : "DISCONNECTED"}
                        ok={wsConnected}
                        theme={theme}
                      /> */}
                      <SystemStatusRow
                        label="Cameras Online"
                        status={`${onlineCameras} / ${cameras.length}`}
                        ok={onlineCameras === cameras.length}
                        theme={theme}
                      />
                      <SystemStatusRow
                        label="Active Incidents"
                        status={incidents.length > 0 ? String(incidents.length) : "CLEAR"}
                        ok={incidents.length === 0}
                        theme={theme}
                      />
                      <SystemStatusRow
                        label="Active Alerts"
                        status={activeAlerts > 0 ? String(activeAlerts) : "CLEAR"}
                        ok={activeAlerts === 0}
                        theme={theme}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

      {/* Snapshot dialog */}
      <SnapshotDialog snapshot={snapshot} onClose={resetSnapshot} />

      {/* Bookmark Dialog */}
      <BookmarkModal
        isOpen={bookmarkModalOpen}
        onClose={() => {
          setBookmarkModalOpen(false);
          setBookmarkModalCamera(null);
        }}
        cameras={cameras}
        initialData={
          bookmarkModalCamera
            ? {
                camera_id: bookmarkModalCamera.id,
                header: `Live Bookmark - ${bookmarkModalCamera.name}`,
                time_triggered: bookmarkModalTrigger,
                time_begin: new Date(bookmarkModalTrigger.getTime() - 15000),
                time_end: new Date(bookmarkModalTrigger.getTime() + 15000),
              }
            : undefined
        }
        onSuccess={() => {
          setBookmarkModalOpen(false);
          setBookmarkModalCamera(null);
        }}
      />

      {/* Incident Investigation Drawer */}
      <IncidentInvestigationDrawer
        incidentId={selectedIncidentId}
        isOpen={isDrawerOpen}
        onClose={() => {
          setIsDrawerOpen(false);
          setSelectedIncidentId(null);
        }}
        onIncidentChange={() => fetchData(false)}
        cameras={cameras}
        events={events}
        onOpenCamera={(camId) => {
          const cam = cameras.find((c) => c.id === camId);
          if (cam) {
            setLayout("1x1");
            setCameraOrder([cam.id, ...cameraOrder.filter((id) => id !== cam.id)]);
            setMaximizedCamera(cam.id);
          }
        }}
        onOpenPlayback={(camId) => useVmsStore.getState().openPlayback(camId)}
        theme={theme}
      />

      {/* Sync toast */}
      {syncResult && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            right: 24,
            padding: "10px 16px",
            borderRadius: 8,
            background: syncResult.includes("failed")
              ? "rgba(255,59,59,0.92)"
              : "rgba(0,229,255,0.92)",
            color: "#fff",
            fontSize: 11,
            fontWeight: 600,
            zIndex: 9999,
            boxShadow: "0 4px 16px rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {syncResult.includes("failed") ? <AlertCircle size={12} /> : <CheckCircle size={12} />}
          {syncResult}
        </div>
      )}

      {/* Evidence Zoom Modal Overlay */}
      {previewImage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99999,
            background: "rgba(0,0,0,0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "zoom-out",
          }}
          onClick={() => setPreviewImage(null)}
        >
          <img
            src={previewImage}
            alt="Evidence Zoomed"
            style={{
              maxHeight: "90%",
              maxWidth: "90%",
              objectFit: "contain",
              borderRadius: 8,
              boxShadow: "0 8px 32px rgba(0,0,0,0.8)",
              border: `1px solid ${theme.colors.border}`,
            }}
          />
        </div>
      )}


      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes status-flash { 0%,100% { opacity:1 } 50% { opacity:0.3 } }
      `}</style>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Sub-components
// ═══════════════════════════════════════════════════════════════════════════════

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
      <div style={{ fontSize: 16, fontWeight: 600, color: theme.colors.textPrimary, marginBottom: 8 }}>
        Failed to load VMS data
      </div>
      <div style={{ fontSize: 13, color: theme.colors.textMuted, marginBottom: 20 }}>{error}</div>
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
        <RefreshCw size={14} /> Retry
      </button>
    </div>
  );
}

// ── IconBtn ──────────────────────────────────────────────────────────────────

function IconBtn({
  icon,
  title,
  onClick,
  active,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      disabled={disabled}
      style={{
        width: 28,
        height: 26,
        borderRadius: 5,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: disabled ? "wait" : "pointer",
        background: active ? "rgba(0,229,255,0.15)" : "transparent",
        border: `1px solid ${active ? "#00E5FF" : "rgba(255,255,255,0.08)"}`,
        color: active ? "#00E5FF" : "#64748b",
        opacity: disabled ? 0.5 : 1,
        transition: "all 0.15s",
      }}
    >
      {icon}
    </button>
  );
}

// ── StatusPill ───────────────────────────────────────────────────────────────

function StatusPill({
  icon,
  label,
  value,
  color,
  flash,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: string;
  flash?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "3px 8px",
        borderRadius: 4,
        background: "rgba(0,0,0,0.15)",
        border: `1px solid ${value !== 0 && value !== "0/0" ? `${color}30` : "rgba(255,255,255,0.06)"}`,
        animation: flash ? "status-flash 1.5s ease-in-out infinite" : undefined,
      }}
    >
      <span style={{ color }}>{icon}</span>
      <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color }}>{value}</span>
        <span style={{ fontSize: 7, color: "#4F6B85", letterSpacing: 0.8 }}>{label}</span>
      </div>
    </div>
  );
}

// ── SidebarTab ───────────────────────────────────────────────────────────────

function SidebarTab({
  label,
  count,
  active,
  onClick,
  color,
  theme,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  color: string;
  theme: any;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1,
        padding: "10px 0",
        fontSize: 10,
        fontWeight: 700,
        border: "none",
        background: "transparent",
        borderBottom: active ? `2px solid ${color}` : "2px solid transparent",
        color: active ? color : theme.colors.textMuted,
        cursor: "pointer",
        transition: "all 0.2s",
        letterSpacing: 0.8,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
      }}
    >
      {label.toUpperCase()}
      {count > 0 && (
        <span
          style={{
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            background: active ? color : "rgba(255,255,255,0.1)",
            color: active ? (color === "#FFB020" ? "#000" : "#fff") : theme.colors.textMuted,
            fontSize: 8,
            fontWeight: 800,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 4px",
          }}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

// ── EmptyState ───────────────────────────────────────────────────────────────

function EmptyState({
  icon,
  label,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  theme: any;
}) {
  return (
    <div
      style={{
        padding: 32,
        textAlign: "center",
        color: theme.colors.textMuted,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div style={{ opacity: 0.3 }}>{icon}</div>
      <span style={{ fontSize: 11 }}>{label}</span>
    </div>
  );
}

// ── AlertCard ────────────────────────────────────────────────────────────────

const AlertCard = memo(function AlertCard({
  event,
  camera,
  onOpenCamera,
  onOpenPlayback,
  onCreateIncident,
  onAlertClick,
  onPreviewImage,
  theme,
}: {
  event: VMSEvent;
  camera?: VMSCamera;
  onOpenCamera: () => void;
  onOpenPlayback: () => void;
  onCreateIncident: () => void;
  onAlertClick?: () => void;
  onPreviewImage?: (url: string) => void;
  theme: any;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = sevColor(event.severity);

  const formattedTime = useMemo(() => {
    if (!event.timestamp) return "—";
    const d = new Date(event.timestamp);
    if (isNaN(d.getTime())) return "—";

    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    const timeStr = d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    if (isToday) {
      return timeStr;
    }

    const dateStr = d.toLocaleDateString([], {
      day: "numeric",
      month: "short",
    });
    return `${dateStr} · ${timeStr}`;
  }, [event.timestamp]);

  const cameraDisplayName =
    camera?.name ||
    event.camera_name ||
    (event.camera_id ? `Camera ${event.camera_id.slice(0, 8)}` : "Unknown Camera");

  const alertTypeIcon = () => {
    const t = ((event.title || "") + " " + (event.type || "")).toLowerCase();
    if (t.includes("intrusion") || t.includes("motion") || t.includes("line")) return <Target size={11} color={color} />;
    if (t.includes("camera") || t.includes("offline") || t.includes("device")) return <Camera size={11} color={color} />;
    return <Bell size={11} color={color} />;
  };

  // Deferred heavy parsing — ONLY executed when expanded
  const details = useMemo(() => {
    if (!expanded) {
      return {
        envelope: null,
        activeConditions: [],
        detectionAttributes: [],
        showEventData: false,
        isMessageValid: false,
        rawMsg: "",
        images: [],
      };
    }

    const isBase64Image = (val: any): boolean => {
      if (typeof val !== "string") return false;
      if (val.startsWith("data:image/")) return true;
      if (val.length > 500 && /^[A-Za-z0-9+/=]+$/.test(val.replace(/\s/g, ""))) {
        const prefix = val.substring(0, 15);
        if (
          prefix.includes("/9j/") ||
          prefix.includes("iVBORw0KGgo") ||
          prefix.includes("R0lGODlh")
        ) {
          return true;
        }
      }
      return false;
    };

    const imageKeys = [
      "snapshot",
      "snapshoturl",
      "snapshotapacheurl",
      "plateimgpath",
      "violationimgpath",
      "driverimgpath",
      "plateimg",
      "violationimg",
      "driverimg",
      "image",
      "img",
    ];

    const isImageEntry = (key: string, val: any): boolean => {
      if (typeof val !== "string" || val.trim() === "") return false;
      const kLower = key.toLowerCase();
      if (kLower.includes("playback")) return false; // video link, not an image
      const isImgKey = imageKeys.some((ik) => kLower.includes(ik));
      return isImgKey || isBase64Image(val) || val.startsWith("http") || val.startsWith("/");
    };

    const resolveEvidenceUrl = (url: string): string => {
      if (!url) return url;
      const trimmed = url.trim();
      if (trimmed.startsWith("data:")) return trimmed;

      const configuredBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
      const base =
        configuredBase && configuredBase.trim().length > 0
          ? configuredBase
          : getApiBaseUrl();

      if (trimmed.startsWith("/api/")) {
        return `${base}${trimmed}`;
      }

      return `${base}/api/vms/image-proxy?url=${encodeURIComponent(trimmed)}`;
    };

    const extractImages = (p: any, m: any): { label: string; url: string }[] => {
      const images: { label: string; url: string }[] = [];
      const seenUrls = new Set<string>();
      const allData = { ...p, ...m };

      for (const [key, val] of Object.entries(allData)) {
        if (isImageEntry(key, val)) {
          const isBase64 = isBase64Image(val);
          const rawSrc =
            isBase64 && !(val as string).startsWith("data:")
              ? `data:image/jpeg;base64,${(val as string).trim()}`
              : (val as string).trim();
          const src = resolveEvidenceUrl(rawSrc);
          if (seenUrls.has(src)) continue;
          seenUrls.add(src);
          images.push({
            label: formatLabel(key),
            url: src,
          });
        }
      }
      return images;
    };

    const payload = event.payload || {};
    const envelope = {
      eventName: payload.event_name || event.title || "—",
      alertType: payload.alert_type || event.type || "—",
      cameraName: cameraDisplayName,
      cameraId: camera?.id || payload.camera_id || event.camera_id || "—",
      alertTime: (() => {
        const rawT = payload.alert_time || event.timestamp;
        if (!rawT) return "—";
        const d = new Date(rawT);
        if (isNaN(d.getTime())) return "—";
        return d.toLocaleString([], {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
      })(),
      severity: (event.severity || payload.severity || "—").toUpperCase(),
      deviceIp: payload.device_ip || "—",
      taskName: payload.task_name || "—",
      zoneId: payload.zone_id || event.location || "—",
      message: payload.message || (event as any).message || "—",
    };

    const metadata = payload.metadata || {};
    const activeConditions: string[] = [];
    const detectionAttributes: { label: string; value: any }[] = [];

    const isRawJson = (val: any): boolean => {
      if (typeof val !== "string") return false;
      const trimmed = val.trim();
      return (
        (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
        (trimmed.startsWith("[") && trimmed.endsWith("]"))
      );
    };

    for (const [key, val] of Object.entries(metadata)) {
      if (isImageEntry(key, val)) continue;
      const kLower = key.toLowerCase();
      if (kLower === "plateid" || kLower === "plate_id") continue;
      if (
        val === null ||
        val === undefined ||
        val === "" ||
        val === -1 ||
        String(val).toLowerCase() === "unknown" ||
        String(val) === "-1" ||
        val === false ||
        String(val).toLowerCase() === "false" ||
        (key.toLowerCase() === "categorydataid" && String(val) === "0")
      ) {
        continue;
      }

      if (val === true || String(val).toLowerCase() === "true") {
        activeConditions.push(formatLabel(key));
      } else {
        let renderedVal = "";
        const numVal = Number(val);
        if (kLower === "confidence" && !isNaN(numVal)) {
          renderedVal = `${(numVal * 100).toFixed(1)}%`;
        } else if (kLower === "frametimestamp" && !isNaN(numVal)) {
          renderedVal = new Date(numVal).toLocaleTimeString();
        } else if (typeof val === "object") {
          renderedVal = JSON.stringify(val);
        } else {
          renderedVal = String(val);
        }
        detectionAttributes.push({
          label: formatLabel(key),
          value: renderedVal,
        });
      }
    }

    const images = extractImages(payload, metadata);

    const rawMsg = payload.message || (event as any).message || "";
    const isMessageValid =
      rawMsg &&
      !isRawJson(rawMsg) &&
      String(rawMsg).toLowerCase() !== "unknown" &&
      String(rawMsg) !== "-1" &&
      String(rawMsg) !== "—";

    const showEventData =
      detectionAttributes.length > 0 ||
      (envelope.deviceIp && envelope.deviceIp !== "—") ||
      (envelope.taskName && envelope.taskName !== "—") ||
      (envelope.zoneId && envelope.zoneId !== "—" && envelope.zoneId !== "VMS Alert") ||
      isMessageValid;

    return {
      envelope,
      activeConditions,
      detectionAttributes,
      showEventData,
      isMessageValid,
      rawMsg,
      images,
    };
  }, [expanded, event, formattedTime, cameraDisplayName]);

  // Milestone alarms carry no snapshot — capture one recorded frame at the alarm time.
  const isMilestoneAlert =
    String(camera?.provider || event.payload?.source || "").toLowerCase() === "milestone";
  const needsRecordedFrame = expanded && isMilestoneAlert && details.images.length === 0;
  const { frameUrl: recordedFrameUrl, status: recordedFrameStatus } = useMilestoneAlertFrame(
    needsRecordedFrame ? camera?.id || event.camera_id || null : null,
    event.payload?.alert_time || event.timestamp,
    event.id,
  );

  const renderEnvelopeItem = (label: string, val: any) => {
    if (
      val === null ||
      val === undefined ||
      val === "" ||
      String(val).toLowerCase() === "unknown" ||
      val === "-1" ||
      val === false ||
      String(val).toLowerCase() === "false" ||
      val === "—"
    ) {
      return null;
    }
    return <MetaItem label={label} value={String(val)} theme={theme} />;
  };

  return (
    <div
      style={{
        margin: "0 8px 4px",
        borderRadius: 7,
        background: expanded ? `${color}08` : "rgba(255,255,255,0.02)",
        border: `1px solid ${expanded ? `${color}30` : theme.colors.border}`,
        overflow: "hidden",
        transition: "all 0.2s",
        cursor: "pointer",
      }}
      onClick={() => {
        const nextExpanded = !expanded;
        setExpanded(nextExpanded);
        if (nextExpanded && onAlertClick) {
          onAlertClick();
        }
      }}
    >
      {/* Alert row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 10px",
          borderLeft: `3px solid ${color}`,
        }}
      >
        {/* Icon */}
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            background: `${color}15`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {alertTypeIcon()}
        </div>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: theme.colors.textPrimary,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {event.title}
          </div>
          <div
            style={{ fontSize: 9, color: theme.colors.textMuted, marginTop: 2 }}
          >
            {cameraDisplayName} · {formattedTime}
          </div>
        </div>

        {/* Severity badge + chevron */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 3,
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: 8,
              padding: "1px 5px",
              borderRadius: 3,
              fontWeight: 800,
              background: `${color}20`,
              color,
              letterSpacing: 0.8,
            }}
          >
            {event.severity}
          </span>
          <ChevronRight
            size={10}
            color={theme.colors.textMuted}
            style={{
              transform: expanded ? "rotate(90deg)" : "rotate(0deg)",
              transition: "transform 0.2s",
            }}
          />
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && details.envelope && (
        <div
          style={{
            padding: "8px 10px",
            borderTop: `1px solid ${theme.colors.border}`,
            background: "rgba(0,0,0,0.15)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Section 1: Alert Details */}
          <div style={{ fontSize: 9, fontWeight: 700, color: color, marginBottom: 6, letterSpacing: 0.5 }}>ALERT DETAILS</div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
              gap: "6px 12px",
              marginBottom: 10,
            }}
          >
            {renderEnvelopeItem("EVENT", details.envelope.eventName)}
            {renderEnvelopeItem("ALERT TYPE", details.envelope.alertType)}
            {renderEnvelopeItem("CAMERA", details.envelope.cameraName)}
            {renderEnvelopeItem("CAMERA ID", details.envelope.cameraId)}
            {renderEnvelopeItem("TIME", details.envelope.alertTime)}
            {renderEnvelopeItem("SEVERITY", details.envelope.severity)}
          </div>

          {/* Section 2: Event Data */}
          {details.showEventData && (
            <div style={{ marginTop: 10, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: color, marginBottom: 6, letterSpacing: 0.5 }}>EVENT DATA</div>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: "6px 12px" }}>
                {details.detectionAttributes.map((attr, idx) => (
                  <MetaItem key={`${attr.label}-${idx}`} label={attr.label.toUpperCase()} value={attr.value} theme={theme} />
                ))}
                {renderEnvelopeItem("TASK", details.envelope.taskName)}
                {renderEnvelopeItem("ZONE", details.envelope.zoneId)}
              </div>
              {details.isMessageValid && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 8, color: theme.colors.textMuted, letterSpacing: 0.8 }}>MESSAGE</div>
                  <div style={{ fontSize: 10, color: theme.colors.textPrimary, fontWeight: 500, marginTop: 2, lineHeight: "14px" }}>
                    {String(details.rawMsg)}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 3: Active Conditions */}
          {details.activeConditions.length > 0 && (
            <div style={{ marginTop: 10, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: color, marginBottom: 6, letterSpacing: 0.5 }}>ACTIVE CONDITIONS</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {details.activeConditions.map((cond, idx) => (
                  <div key={`${cond}-${idx}`} style={{ fontSize: 10, color: theme.colors.textPrimary, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: "#FF3B3B", display: "inline-flex", alignItems: "center" }}>🔴</span> {cond}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 4: Evidence */}
          {details.images.length > 0 && (
            <div style={{ marginTop: 10, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 8, marginBottom: 10 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: color, marginBottom: 6, letterSpacing: 0.5 }}>EVIDENCE</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                {details.images.map((img, idx) => (
                  <div key={`${img.label}-${idx}`} style={{ display: "flex", flexDirection: "column" }}>
                    <div style={{ fontSize: 7, color: theme.colors.textMuted, marginBottom: 2 }}>{img.label}</div>
                    <img
                      src={img.url}
                      alt={img.label}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                      style={{
                        width: 80,
                        height: 50,
                        objectFit: "cover",
                        borderRadius: 4,
                        border: `1px solid ${theme.colors.border}`,
                        cursor: "pointer",
                      }}
                      onClick={() => onPreviewImage && onPreviewImage(img.url)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 4b: Evidence — recorded frame for Milestone alarms (no snapshot from VMS) */}
          {needsRecordedFrame && (
            <div style={{ marginTop: 10, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 8, marginBottom: 10 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: color, marginBottom: 6, letterSpacing: 0.5 }}>EVIDENCE</div>
              <div style={{ fontSize: 7, color: theme.colors.textMuted, marginBottom: 2 }}>Recorded Frame</div>
              {recordedFrameStatus === "ready" && recordedFrameUrl ? (
                <img
                  src={recordedFrameUrl}
                  alt="Recorded frame at alarm time"
                  style={{
                    width: 160,
                    height: 90,
                    objectFit: "cover",
                    borderRadius: 4,
                    border: `1px solid ${theme.colors.border}`,
                    cursor: "pointer",
                  }}
                  onClick={() => onPreviewImage && onPreviewImage(recordedFrameUrl)}
                />
              ) : (
                <div
                  style={{
                    width: 160,
                    height: 90,
                    borderRadius: 4,
                    border: `1px dashed ${theme.colors.border}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 9,
                    color: theme.colors.textMuted,
                    textAlign: "center",
                    padding: 6,
                  }}
                >
                  {recordedFrameStatus === "unavailable"
                    ? "No recording at alarm time"
                    : "Loading frame…"}
                </div>
              )}
            </div>
          )}

          {/* Section 5: Actions */}
          <div style={{ display: "flex", gap: 5, marginTop: 10, borderTop: `1px solid ${theme.colors.border}`, paddingTop: 8 }}>
            <QuickActionBtn
              icon={<Eye size={10} />}
              label="Live"
              onClick={onOpenCamera}
              theme={theme}
            />
            <QuickActionBtn
              icon={<Play size={10} />}
              label="Playback"
              onClick={onOpenPlayback}
              theme={theme}
            />
            <QuickActionBtn
              icon={<ShieldAlert size={10} />}
              label="Incident"
              onClick={onCreateIncident}
              accent
              theme={theme}
            />
          </div>
        </div>
      )}
    </div>
  );
});

// ── IncidentCard ─────────────────────────────────────────────────────────────

function IncidentCard({
  incident,
  camera,
  onClick,
  onResolveIncident,
  onOpenCamera,
  onOpenPlayback,
  theme,
}: {
  incident: VMSIncident;
  camera?: VMSCamera;
  onClick: () => void;
  onResolveIncident?: (id: string) => Promise<void>;
  onOpenCamera: () => void;
  onOpenPlayback: () => void;
  theme: any;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = sevColor(incident.severity);
  const isCritical = incident.severity?.toLowerCase() === "critical";
  const time = new Date(incident.created_at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const date = new Date(incident.created_at).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });

  return (
    <div
      style={{
        margin: "0 8px 4px",
        borderRadius: 7,
        background: expanded ? `${color}06` : "rgba(255,255,255,0.02)",
        border: `1px solid ${expanded ? `${color}35` : theme.colors.border}`,
        overflow: "hidden",
        transition: "all 0.2s",
        cursor: "pointer",
      }}
      onClick={() => setExpanded((v) => !v)}
    >
      {/* Main row */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 8,
          padding: "8px 10px",
          borderLeft: `3px solid ${color}`,
        }}
      >
        {/* Icon */}
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            background: `${color}15`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <ShieldAlert size={13} color={color} />
        </div>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: theme.colors.textPrimary,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {incident.title}
          </div>
          <div style={{ fontSize: 9, color: theme.colors.textMuted, marginTop: 2 }}>
            {camera?.name || incident.camera_name || "Unknown"} · {date} {time}
          </div>
        </div>

        {/* Badges */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 3,
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: 8,
              padding: "1px 5px",
              borderRadius: 3,
              fontWeight: 800,
              background: `${color}20`,
              color,
              letterSpacing: 0.8,
              animation: isCritical ? "status-flash 1.5s infinite" : undefined,
            }}
          >
            {incident.severity?.toUpperCase()}
          </span>
          <span
            style={{
              fontSize: 8,
              padding: "1px 5px",
              borderRadius: 3,
              background: "rgba(0,229,255,0.1)",
              color: "#00E5FF",
              fontWeight: 700,
              letterSpacing: 0.8,
            }}
          >
            {incident.status?.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div
          style={{
            padding: "8px 10px",
            borderTop: `1px solid ${theme.colors.border}`,
            background: "rgba(0,0,0,0.15)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 5,
              marginBottom: 8,
            }}
          >
            <MetaItem label="PRIORITY" value={(incident as any).priority || "—"} theme={theme} />
            <MetaItem label="OPERATOR" value={incident.assigned_to || "Unassigned"} theme={theme} />
            <MetaItem label="OCCURRENCES" value={String((incident as any).occurrence_count || 1)} theme={theme} />
            <MetaItem label="CAMERA" value={camera?.name || incident.camera_name || "—"} theme={theme} />
          </div>
          <div style={{ display: "flex", gap: 5 }}>
            <QuickActionBtn
              icon={<Eye size={10} />}
              label="Live"
              onClick={onOpenCamera}
              theme={theme}
            />
            <QuickActionBtn
              icon={<Play size={10} />}
              label="Playback"
              onClick={onOpenPlayback}
              theme={theme}
            />
            {incident.status === "open" && onResolveIncident && (
              <QuickActionBtn
                icon={<CheckCircle size={10} />}
                label="Resolve"
                onClick={() => {
                  onResolveIncident(incident.id);
                }}
                theme={theme}
              />
            )}
            <QuickActionBtn
              icon={<FileText size={10} />}
              label="Investigate"
              onClick={onClick}
              accent
              theme={theme}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── MetaItem ──────────────────────────────────────────────────────────────────

function MetaItem({ label, value, theme }: { label: string; value: string; theme: any }) {
  return (
    // minWidth 0 lets the grid cell shrink so long values ellipsize instead of overflowing the panel.
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 8, color: theme.colors.textMuted, letterSpacing: 0.8 }}>{label}</div>
      <div
        title={value}
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: theme.colors.textSecondary,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {value}
      </div>
    </div>
  );
}

// ── QuickActionBtn ────────────────────────────────────────────────────────────

function QuickActionBtn({
  icon,
  label,
  onClick,
  accent,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  accent?: boolean;
  theme: any;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "4px 8px",
        borderRadius: 5,
        background: accent ? "rgba(0,229,255,0.12)" : "rgba(255,255,255,0.04)",
        border: `1px solid ${accent ? "#00E5FF40" : theme.colors.border}`,
        color: accent ? "#00E5FF" : theme.colors.textSecondary,
        fontSize: 9,
        fontWeight: 600,
        cursor: "pointer",
        transition: "all 0.15s",
        letterSpacing: 0.5,
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = accent
          ? "rgba(0,229,255,0.2)"
          : "rgba(255,255,255,0.08)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = accent
          ? "rgba(0,229,255,0.12)"
          : "rgba(255,255,255,0.04)";
      }}
    >
      {icon}
      {label}
    </button>
  );
}

// ── SystemStatusRow ──────────────────────────────────────────────────────────

function SystemStatusRow({
  label,
  status,
  ok,
  theme,
}: {
  label: string;
  status: string;
  ok: boolean;
  theme: any;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "5px 0",
        borderBottom: `1px solid ${theme.colors.border}`,
      }}
    >
      <span style={{ fontSize: 10, color: theme.colors.textSecondary }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: ok ? "#00FF9C" : "#FF3B3B",
            display: "inline-block",
            boxShadow: `0 0 4px ${ok ? "#00FF9C" : "#FF3B3B"}80`,
          }}
        />
        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: ok ? "#00FF9C" : "#FF3B3B",
          }}
        >
          {status}
        </span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Incident Investigation Drawer
// ═══════════════════════════════════════════════════════════════════════════════

type DrawerTab = "overview" | "camera" | "timeline" | "alerts" | "evidence" | "notes" | "actions";

const DRAWER_TABS: { id: DrawerTab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Overview", icon: <Activity size={12} /> },
  { id: "camera", label: "Camera", icon: <Camera size={12} /> },
  { id: "timeline", label: "Timeline", icon: <Clock size={12} /> },
  { id: "alerts", label: "Alerts", icon: <Bell size={12} /> },
  { id: "evidence", label: "Evidence", icon: <ImageIcon size={12} /> },
  { id: "notes", label: "Notes", icon: <MessageSquare size={12} /> },
  { id: "actions", label: "Actions", icon: <Zap size={12} /> },
];

function IncidentInvestigationDrawer({
  incidentId,
  isOpen,
  onClose,
  onIncidentChange,
  cameras,
  events,
  onOpenCamera,
  onOpenPlayback,
  theme,
}: {
  incidentId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onIncidentChange: () => void;
  cameras: VMSCamera[];
  events: VMSEvent[];
  onOpenCamera: (camId: string) => void;
  onOpenPlayback: (camId: string) => void;
  theme: any;
}) {
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<DrawerTab>("overview");
  const [noteText, setNoteText] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  const fetchIncidentDetail = useCallback(async () => {
    if (!incidentId) return;
    setLoading(true);
    try {
      const { data } = await vmsIncident(incidentId);
      // Sanitize title in the incident detail
      if (data?.incident) {
        data.incident.title = resolveAlertTitle({ title: data.incident.title });
      }
      setDetail(data);
    } catch (err) {
      console.error("Failed to fetch incident detail:", err);
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    if (isOpen && incidentId) {
      fetchIncidentDetail();
      setActiveTab("overview");
    } else {
      setDetail(null);
    }
  }, [isOpen, incidentId, fetchIncidentDetail]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;
    setSubmittingNote(true);
    try {
      await vmsUpdateIncident(incidentId!, { notes: noteText.trim() });
      setNoteText("");
      await fetchIncidentDetail();
    } catch (err) {
      console.error("Failed to add note:", err);
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleAction = async (action: "resolve" | "close" | "reopen" | "acknowledge") => {
    try {
      if (action === "resolve") await vmsResolveIncident(incidentId!);
      else if (action === "close") await vmsCloseIncident(incidentId!);
      else if (action === "reopen") await vmsReopenIncident(incidentId!);
      else if (action === "acknowledge") await vmsUpdateIncident(incidentId!, { acknowledged: true });
      await fetchIncidentDetail();
      onIncidentChange();
    } catch (err) {
      console.error(`Failed to perform ${action}:`, err);
    }
  };

  if (!isOpen) return null;

  const inc = detail?.incident;
  const linkedCameras: VMSCamera[] = detail?.cameras
    ? detail.cameras.map((c: any) => cameras.find((cam) => cam.id === c.id) || c)
    : inc?.camera_id
    ? [cameras.find((c) => c.id === inc.camera_id)].filter(Boolean)
    : [];
  const incColor = sevColor(inc?.severity);
  const linkedAlerts = events.filter(
    (e) => linkedCameras.some((c: VMSCamera) => c?.id === e.camera_id)
  );

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9990,
        display: "flex",
        justifyContent: "flex-end",
        background: "rgba(0,0,0,0.55)",
        backdropFilter: "blur(4px)",
      }}
      onClick={onClose}
    >
      <div
        className="vms-drawer"
        style={{
          width: 460,
          height: "100%",
          background: theme.colors.surface,
          borderLeft: `1px solid ${theme.colors.border}`,
          boxShadow: "-8px 0 40px rgba(0,0,0,0.7)",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Drawer Header ── */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: "rgba(0,0,0,0.2)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  color: "#00E5FF",
                  letterSpacing: 2,
                  marginBottom: 4,
                }}
              >
                INCIDENT INVESTIGATION
              </div>
              {inc && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: theme.colors.textPrimary,
                      letterSpacing: 0.5,
                    }}
                  >
                    {inc.incident_number || `INC-${incidentId?.slice(-6)}`}
                  </span>
                  <span
                    style={{
                      fontSize: 8,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: `${incColor}20`,
                      color: incColor,
                      fontWeight: 800,
                      letterSpacing: 1,
                    }}
                  >
                    {inc.severity?.toUpperCase()}
                  </span>
                  <span
                    style={{
                      fontSize: 8,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: "rgba(0,229,255,0.1)",
                      color: "#00E5FF",
                      fontWeight: 700,
                      letterSpacing: 1,
                    }}
                  >
                    {inc.status?.toUpperCase()}
                  </span>
                </div>
              )}
            </div>
            <button
              onClick={onClose}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: `1px solid ${theme.colors.border}`,
                borderRadius: 6,
                color: theme.colors.textMuted,
                cursor: "pointer",
                padding: "4px 8px",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10,
              }}
            >
              <X size={12} /> Close
            </button>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div
          style={{
            display: "flex",
            overflowX: "auto",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: "rgba(0,0,0,0.12)",
          }}
        >
          {DRAWER_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "9px 12px",
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: 0.8,
                border: "none",
                background: "transparent",
                borderBottom:
                  activeTab === tab.id ? "2px solid #00E5FF" : "2px solid transparent",
                color: activeTab === tab.id ? "#00E5FF" : theme.colors.textMuted,
                cursor: "pointer",
                whiteSpace: "nowrap",
                transition: "all 0.2s",
              }}
            >
              {tab.icon}
              {tab.label.toUpperCase()}
            </button>
          ))}
        </div>

        {/* ── Content ── */}
        <div className="vms-scroll" style={{ flex: 1, overflowY: "auto" }}>
          {loading ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: 200,
                color: theme.colors.textMuted,
                gap: 10,
              }}
            >
              <RefreshCw size={16} style={{ animation: "spin 1s linear infinite" }} />
              Loading investigation data...
            </div>
          ) : !detail ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                height: 200,
                color: theme.colors.textMuted,
              }}
            >
              Failed to load incident details.
            </div>
          ) : (
            <div style={{ padding: 18 }}>
              {/* ── OVERVIEW TAB ── */}
              {activeTab === "overview" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: theme.colors.textPrimary,
                        marginBottom: 6,
                      }}
                    >
                      {inc.title}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: theme.colors.textSecondary,
                        lineHeight: 1.6,
                      }}
                    >
                      {inc.description || "No description provided."}
                    </div>
                  </div>

                  {/* Stats grid */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    {[
                      { label: "STATUS", value: inc.status, color: "#00E5FF" },
                      { label: "SEVERITY", value: inc.severity, color: incColor },
                      { label: "PRIORITY", value: inc.priority || "MEDIUM", color: "#FFB020" },
                      {
                        label: "OCCURRENCES",
                        value: String(inc.occurrence_count || 1),
                        color: theme.colors.textPrimary,
                      },
                      {
                        label: "OPERATOR",
                        value: inc.assigned_to || "Unassigned",
                        color: theme.colors.textSecondary,
                      },
                      {
                        label: "STARTED",
                        value: new Date(inc.created_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        }),
                        color: theme.colors.textSecondary,
                      },
                    ].map(({ label, value, color }) => (
                      <div
                        key={label}
                        style={{
                          padding: "10px 12px",
                          borderRadius: 8,
                          background: "rgba(255,255,255,0.02)",
                          border: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 8,
                            color: theme.colors.textMuted,
                            letterSpacing: 1.2,
                            marginBottom: 4,
                          }}
                        >
                          {label}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color,
                            textTransform: "uppercase",
                          }}
                        >
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── CAMERA TAB ── */}
              {activeTab === "camera" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {linkedCameras.length === 0 ? (
                    <EmptyState icon={<Camera size={20} />} label="No cameras linked" theme={theme} />
                  ) : (
                    linkedCameras.map((cam: VMSCamera) => (
                      <div
                        key={cam?.id}
                        style={{
                          padding: 14,
                          borderRadius: 10,
                          background: "rgba(255,255,255,0.02)",
                          border: `1px solid ${theme.colors.border}`,
                        }}
                      >
                        {/* Camera header */}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 12,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Camera size={14} color="#00E5FF" />
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 700,
                                color: theme.colors.textPrimary,
                              }}
                            >
                              {cam?.name || "Unknown Camera"}
                            </span>
                          </div>
                          <span
                            style={{
                              fontSize: 9,
                              padding: "2px 7px",
                              borderRadius: 4,
                              background:
                                cam?.status === "online"
                                  ? "rgba(0,255,156,0.12)"
                                  : "rgba(255,59,59,0.12)",
                              color: cam?.status === "online" ? "#00FF9C" : "#FF3B3B",
                              fontWeight: 700,
                              letterSpacing: 0.8,
                            }}
                          >
                            {(cam?.status || "UNKNOWN").toUpperCase()}
                          </span>
                        </div>

                        {/* Camera details */}
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: 8,
                            marginBottom: 12,
                          }}
                        >
                          <CamDetail
                            icon={<Hash size={10} />}
                            label="Camera ID"
                            value={cam?.id || "—"}
                            theme={theme}
                          />
                          <CamDetail
                            icon={<Monitor size={10} />}
                            label="IP Address"
                            value={(cam as any)?.ip || (cam as any)?.address || "—"}
                            theme={theme}
                          />
                          <CamDetail
                            icon={<MapPin size={10} />}
                            label="Location"
                            value={cam?.location || "—"}
                            theme={theme}
                          />
                          <CamDetail
                            icon={<Move3d size={10} />}
                            label="PTZ"
                            value={cam?.is_ptz ? "Enabled" : "Disabled"}
                            valueColor={cam?.is_ptz ? "#00E5FF" : theme.colors.textMuted}
                            theme={theme}
                          />
                          {(cam?.lat && cam?.lon) && (
                            <>
                              <CamDetail
                                icon={<MapPin size={10} />}
                                label="Latitude"
                                value={cam.lat.toFixed(6)}
                                theme={theme}
                              />
                              <CamDetail
                                icon={<MapPin size={10} />}
                                label="Longitude"
                                value={cam.lon.toFixed(6)}
                                theme={theme}
                              />
                            </>
                          )}
                        </div>

                        {/* Camera actions */}
                        <div style={{ display: "flex", gap: 6 }}>
                          <QuickActionBtn
                            icon={<Eye size={10} />}
                            label="Open Live"
                            onClick={() => onOpenCamera(cam?.id)}
                            accent
                            theme={theme}
                          />
                          <QuickActionBtn
                            icon={<Play size={10} />}
                            label="Playback"
                            onClick={() => onOpenPlayback(cam?.id)}
                            theme={theme}
                          />
                          {cam?.lat && cam?.lon && (
                            <QuickActionBtn
                              icon={<MapPin size={10} />}
                              label="View on Map"
                              onClick={() =>
                                window.open(
                                  `/operator/map?lat=${cam.lat}&lon=${cam.lon}&cam=${cam.id}`,
                                  "_blank"
                                )
                              }
                              theme={theme}
                            />
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* ── TIMELINE TAB ── */}
              {activeTab === "timeline" && (
                <div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: theme.colors.textMuted,
                      letterSpacing: 1.2,
                      marginBottom: 14,
                    }}
                  >
                    INVESTIGATION TIMELINE
                  </div>
                  {detail.timeline && detail.timeline.length > 0 ? (
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 0,
                        paddingLeft: 0,
                      }}
                    >
                      {detail.timeline.map((t: any, index: number) => (
                        <TimelineEntry key={index} entry={t} isLast={index === detail.timeline.length - 1} theme={theme} />
                      ))}
                    </div>
                  ) : (
                    <EmptyState
                      icon={<Clock size={20} />}
                      label="No timeline events recorded"
                      theme={theme}
                    />
                  )}
                </div>
              )}

              {/* ── ALERTS TAB ── */}
              {activeTab === "alerts" && (
                <div>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: theme.colors.textMuted,
                      letterSpacing: 1.2,
                      marginBottom: 12,
                    }}
                  >
                    LINKED ALERTS ({linkedAlerts.length})
                  </div>
                  {linkedAlerts.length === 0 ? (
                    <EmptyState icon={<Bell size={20} />} label="No alerts linked" theme={theme} />
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {linkedAlerts.map((alert) => {
                        const aColor = sevColor(alert.severity);
                        const aTime = new Date(alert.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        });
                        return (
                          <div
                            key={alert.id}
                            style={{
                              padding: "10px 12px",
                              borderRadius: 7,
                              background: "rgba(255,255,255,0.02)",
                              border: `1px solid ${theme.colors.border}`,
                              borderLeft: `3px solid ${aColor}`,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                              }}
                            >
                              <div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: theme.colors.textPrimary,
                                  }}
                                >
                                  {alert.title}
                                </div>
                                <div style={{ fontSize: 9, color: theme.colors.textMuted, marginTop: 2 }}>
                                  {alert.camera_name} · {aTime}
                                </div>
                              </div>
                              <span
                                style={{
                                  fontSize: 8,
                                  padding: "1px 5px",
                                  borderRadius: 3,
                                  background: `${aColor}20`,
                                  color: aColor,
                                  fontWeight: 800,
                                  letterSpacing: 0.8,
                                }}
                              >
                                {alert.severity}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ── EVIDENCE TAB ── */}
              {activeTab === "evidence" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: theme.colors.textMuted,
                      letterSpacing: 1.2,
                      marginBottom: 4,
                    }}
                  >
                    EVIDENCE
                  </div>
                  {linkedCameras.map((cam: VMSCamera) => (
                    <div
                      key={cam?.id}
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        background: "rgba(255,255,255,0.02)",
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: theme.colors.textSecondary,
                          marginBottom: 8,
                        }}
                      >
                        {cam?.name}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <EvidenceLink
                          icon={<ImageIcon size={10} />}
                          label="Latest Snapshot"
                          href={`/api/vms/cameras/${cam?.id}/snapshot`}
                          theme={theme}
                        />
                        <EvidenceLink
                          icon={<Play size={10} />}
                          label="Open Playback"
                          onClick={() => onOpenPlayback(cam?.id)}
                          theme={theme}
                        />
                        <EvidenceLink
                          icon={<Eye size={10} />}
                          label="Live Feed"
                          onClick={() => onOpenCamera(cam?.id)}
                          theme={theme}
                        />
                      </div>
                    </div>
                  ))}
                  {linkedCameras.length === 0 && (
                    <EmptyState icon={<ImageIcon size={20} />} label="No evidence linked" theme={theme} />
                  )}
                </div>
              )}

              {/* ── NOTES TAB ── */}
              {activeTab === "notes" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {/* Existing notes from timeline */}
                  {detail.timeline?.filter((t: any) => t.type === "note").length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {detail.timeline
                        .filter((t: any) => t.type === "note")
                        .map((t: any, i: number) => (
                          <div
                            key={i}
                            style={{
                              padding: "10px 12px",
                              borderRadius: 7,
                              background: "rgba(0,229,255,0.04)",
                              border: `1px solid rgba(0,229,255,0.15)`,
                            }}
                          >
                            <div
                              style={{
                                fontSize: 11,
                                color: theme.colors.textSecondary,
                                lineHeight: 1.5,
                              }}
                            >
                              {t.details}
                            </div>
                            <div style={{ fontSize: 9, color: theme.colors.textMuted, marginTop: 6 }}>
                              {t.actor || "Operator"} ·{" "}
                              {new Date(t.timestamp).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: 16,
                        textAlign: "center",
                        color: theme.colors.textMuted,
                        fontSize: 11,
                        background: "rgba(255,255,255,0.01)",
                        borderRadius: 8,
                        border: `1px dashed ${theme.colors.border}`,
                      }}
                    >
                      No operator notes yet. Add the first note below.
                    </div>
                  )}

                  {/* Add note form */}
                  <form onSubmit={handleAddNote}>
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: theme.colors.textMuted,
                        letterSpacing: 1,
                        marginBottom: 6,
                      }}
                    >
                      ADD OPERATOR NOTE
                    </div>
                    <textarea
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Document findings, actions taken, or relevant observations..."
                      rows={4}
                      style={{
                        width: "100%",
                        borderRadius: 7,
                        background: theme.colors.background,
                        border: `1px solid ${noteText.trim() ? "#00E5FF40" : theme.colors.border}`,
                        color: theme.colors.textPrimary,
                        fontSize: 11,
                        padding: 10,
                        outline: "none",
                        resize: "vertical",
                        boxSizing: "border-box",
                        lineHeight: 1.5,
                        transition: "border-color 0.2s",
                        fontFamily: "inherit",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={submittingNote || !noteText.trim()}
                      style={{
                        marginTop: 8,
                        width: "100%",
                        padding: "9px 0",
                        borderRadius: 7,
                        background: noteText.trim()
                          ? "rgba(0,229,255,0.15)"
                          : "rgba(255,255,255,0.03)",
                        border: `1px solid ${noteText.trim() ? "#00E5FF" : theme.colors.border}`,
                        color: noteText.trim() ? "#00E5FF" : theme.colors.textMuted,
                        fontWeight: 600,
                        fontSize: 11,
                        cursor: noteText.trim() ? "pointer" : "default",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        letterSpacing: 0.8,
                      }}
                    >
                      <MessageSquare size={12} />
                      {submittingNote ? "Submitting Note..." : "Add Note"}
                    </button>
                  </form>
                </div>
              )}

              {/* ── ACTIONS TAB ── */}
              {activeTab === "actions" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: theme.colors.textMuted,
                      letterSpacing: 1.2,
                      marginBottom: 4,
                    }}
                  >
                    INCIDENT WORKFLOW
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {inc?.status === "open" && (
                      <ActionButton
                        icon={<Eye size={14} />}
                        label="Acknowledge"
                        description="Mark this incident as acknowledged by an operator"
                        color="#00E5FF"
                        onClick={() => handleAction("acknowledge")}
                        theme={theme}
                      />
                    )}
                    {(inc?.status === "open" || inc?.status === "investigating" || inc?.status === "acknowledged") && (
                      <ActionButton
                        icon={<CheckCircle size={14} />}
                        label="Resolve Incident"
                        description="Mark this incident as resolved — all threats mitigated"
                        color="#00FF9C"
                        onClick={() => handleAction("resolve")}
                        theme={theme}
                      />
                    )}
                    {inc?.status === "resolved" && (
                      <>
                        <ActionButton
                          icon={<XCircle size={14} />}
                          label="Close Incident"
                          description="Permanently close this incident record"
                          color="#64748b"
                          onClick={() => handleAction("close")}
                          theme={theme}
                        />
                        <ActionButton
                          icon={<RotateCcw size={14} />}
                          label="Reopen Incident"
                          description="Reopen if the threat has recurred"
                          color="#FFB020"
                          onClick={() => handleAction("reopen")}
                          theme={theme}
                        />
                      </>
                    )}
                    {inc?.status === "closed" && (
                      <ActionButton
                        icon={<RotateCcw size={14} />}
                        label="Reopen Incident"
                        description="Reopen this closed incident"
                        color="#FFB020"
                        onClick={() => handleAction("reopen")}
                        theme={theme}
                      />
                    )}
                  </div>

                  {/* Incident metadata */}
                  <div
                    style={{
                      marginTop: 8,
                      padding: 12,
                      borderRadius: 8,
                      background: "rgba(255,255,255,0.02)",
                      border: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: theme.colors.textMuted,
                        letterSpacing: 1,
                        marginBottom: 10,
                      }}
                    >
                      METADATA
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {[
                        { label: "Incident ID", value: incidentId || "—" },
                        {
                          label: "Created",
                          value: inc?.created_at
                            ? new Date(inc.created_at).toLocaleString()
                            : "—",
                        },
                        {
                          label: "Last Updated",
                          value: inc?.updated_at
                            ? new Date(inc.updated_at).toLocaleString()
                            : "—",
                        },
                        { label: "Source", value: inc?.source || "System" },
                      ].map(({ label, value }) => (
                        <div
                          key={label}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "4px 0",
                            borderBottom: `1px solid ${theme.colors.border}`,
                          }}
                        >
                          <span style={{ fontSize: 10, color: theme.colors.textMuted }}>
                            {label}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              color: theme.colors.textSecondary,
                              fontFamily: "monospace",
                              maxWidth: 200,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Timeline Entry ────────────────────────────────────────────────────────────

function TimelineEntry({
  entry,
  isLast,
  theme,
}: {
  entry: any;
  isLast: boolean;
  theme: any;
}) {
  const tColors: Record<string, string> = {
    event: "#FF3B3B",
    alert: "#FFB020",
    incident: "#FF3B3B",
    acknowledged: "#00E5FF",
    resolved: "#00FF9C",
    closed: "#64748b",
    note: "#00E5FF",
    assigned: "#a78bfa",
    default: "#00E5FF",
  };
  const dotColor = tColors[entry.type] ?? tColors.default;
  const tTime = new Date(entry.timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const tDate = new Date(entry.timestamp).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });

  const typeIcon = () => {
    switch (entry.type) {
      case "event": return <AlertTriangle size={10} />;
      case "alert": return <Bell size={10} />;
      case "acknowledged": return <Eye size={10} />;
      case "resolved": return <CheckCircle size={10} />;
      case "closed": return <XCircle size={10} />;
      case "note": return <MessageSquare size={10} />;
      case "assigned": return <User size={10} />;
      default: return <Activity size={10} />;
    }
  };

  return (
    <div style={{ display: "flex", gap: 12, position: "relative" }}>
      {/* Vertical line */}
      {!isLast && (
        <div
          style={{
            position: "absolute",
            left: 15,
            top: 28,
            bottom: -8,
            width: 1,
            background: theme.colors.border,
          }}
        />
      )}

      {/* Icon dot */}
      <div
        style={{
          width: 30,
          height: 30,
          borderRadius: "50%",
          background: `${dotColor}15`,
          border: `2px solid ${dotColor}50`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          color: dotColor,
          zIndex: 1,
        }}
      >
        {typeIcon()}
      </div>

      {/* Content */}
      <div style={{ flex: 1, paddingBottom: 16 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: theme.colors.textPrimary,
            }}
          >
            {entry.title}
          </div>
          <div
            style={{
              fontSize: 9,
              color: theme.colors.textMuted,
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            {tDate} · {tTime}
          </div>
        </div>
        {entry.details && (
  <div
    style={{
      fontSize: 10,
      color: theme.colors.textSecondary,
      marginTop: 3,
      lineHeight: 1.5,
    }}
  >
    {(() => {
      try {
        const data =
          typeof entry.details === "string"
            ? JSON.parse(entry.details)
            : entry.details;

        return (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <div><strong>Camera:</strong> {data.cameraName}</div>
            <div><strong>Task:</strong> {data.taskName}</div>
            <div><strong>Confidence:</strong> {data.properties?.confidence}</div>
            <div><strong>Time:</strong> {data.eventValue}</div>
          </div>
        );
      } catch {
        return entry.details;
      }
    })()}
  </div>
)}
        {entry.actor && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              marginTop: 4,
            }}
          >
            <User size={9} color={theme.colors.textMuted} />
            <span style={{ fontSize: 9, color: theme.colors.textMuted }}>{entry.actor}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── CamDetail ─────────────────────────────────────────────────────────────────

function CamDetail({
  icon,
  label,
  value,
  valueColor,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  valueColor?: string;
  theme: any;
}) {
  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          marginBottom: 3,
          color: theme.colors.textMuted,
        }}
      >
        {icon}
        <span style={{ fontSize: 8, letterSpacing: 0.8 }}>{label}</span>
      </div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: valueColor || theme.colors.textSecondary,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {value}
      </div>
    </div>
  );
}

// ── ActionButton ──────────────────────────────────────────────────────────────

function ActionButton({
  icon,
  label,
  description,
  color,
  onClick,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  color: string;
  onClick: () => void;
  theme: any;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width: "100%",
        padding: "12px 14px",
        borderRadius: 8,
        background: `${color}0a`,
        border: `1px solid ${color}30`,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: 12,
        textAlign: "left",
        transition: "all 0.2s",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = `${color}18`;
        (e.currentTarget as HTMLButtonElement).style.borderColor = `${color}60`;
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = `${color}0a`;
        (e.currentTarget as HTMLButtonElement).style.borderColor = `${color}30`;
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 8,
          background: `${color}20`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color,
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color, marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted, lineHeight: 1.4 }}>
          {description}
        </div>
      </div>
      <ChevronRight size={14} color={color} style={{ marginLeft: "auto", opacity: 0.5 }} />
    </button>
  );
}

// ── EvidenceLink ──────────────────────────────────────────────────────────────

function EvidenceLink({
  icon,
  label,
  href,
  onClick,
  theme,
}: {
  icon: React.ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  theme: any;
}) {
  const style: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 5,
    padding: "5px 10px",
    borderRadius: 5,
    background: "rgba(255,255,255,0.04)",
    border: `1px solid ${theme.colors.border}`,
    color: theme.colors.textSecondary,
    fontSize: 10,
    fontWeight: 500,
    cursor: "pointer",
    textDecoration: "none",
    transition: "all 0.15s",
  };

  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" style={style}>
        {icon}
        {label}
        <ExternalLink size={8} />
      </a>
    );
  }
  return (
    <button onClick={onClick} style={style}>
      {icon}
      {label}
    </button>
  );
}
