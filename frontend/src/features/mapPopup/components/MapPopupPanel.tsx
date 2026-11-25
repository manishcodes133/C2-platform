import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPin,
  MapPinOff,
  Minimize2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import { useAuth } from "../../../context/AuthContext";
import { acknowledgeAlert } from "../../../api/alerts";
import { acknowledgeAllPopups } from "../../../api/mapPopup";
import { resolveAlert as resolveTrackingAlert } from "../../../api/tracking";
import { useAlertStore } from "../../alertPanel/store/alertStore";
import { resolveAlertTitle } from "../../../utils/alertTitle";
import type { PopupGroup } from "../../../types/mapPopup";
import { useMapPopupStore } from "../store/mapPopupStore";
import { SEVERITY_COLOR, buildGroups, formatTime } from "../utils";
import CameraTile from "./CameraTile";

/** Groups expanded by default (top of the severity/newest order). */
const DEFAULT_EXPANDED = 2;

export default function MapPopupPanel() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const alerts = useMapPopupStore((s) => s.alerts);
  const limits = useMapPopupStore((s) => s.limits);
  const panelOpen = useMapPopupStore((s) => s.panelOpen);
  const expandedOverride = useMapPopupStore((s) => s.expandedOverride);
  const forcedLive = useMapPopupStore((s) => s.forcedLive);
  const audioEnabled = useMapPopupStore((s) => s.audioEnabled);
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => buildGroups(alerts), [alerts]);
  const serverTotal = useMapPopupStore((s) => s.total);
  const [ackingAll, setAckingAll] = useState(false);
  const shown = Object.keys(alerts).length;
  // The list is capped server-side; the count covers every qualifying alert.
  const total = Math.max(serverTotal, shown);
  const unknownCount = groups.filter((g) => g.latest.location_unknown).length;

  const isExpanded = (g: PopupGroup, index: number) =>
    expandedOverride[g.key] ?? index < DEFAULT_EXPANDED;

  /**
   * Which camera tiles may stream: expanded groups only (collapsed or minimised
   * pop-ups hold no connection), operator-forced cameras first, then severity /
   * newest order, one stream per camera, capped at limits.max_live_streams.
   */
  const liveSet = useMemo(() => {
    const picked: string[] = [];
    if (!panelOpen) return new Set<string>();
    const candidates: { tile: string; cameraId: string; forced: boolean }[] = [];
    groups.forEach((g, i) => {
      const open = expandedOverride[g.key] ?? i < DEFAULT_EXPANDED;
      if (!open) return;
      for (const cam of g.latest.cameras) {
        // The server's per-alert live_allowed flag is not used for selection: it
        // counts alerts, not unique cameras, and ignores severity, so it can
        // starve a CRITICAL alert behind a pile of repeated lower ones. The cap
        // is enforced here from limits.max_live_streams instead.
        const forced = forcedLive.includes(cam.camera_id);
        candidates.push({ tile: `${g.key}|${cam.camera_id}`, cameraId: cam.camera_id, forced });
      }
    });
    candidates.sort((a, b) => Number(b.forced) - Number(a.forced));
    const seenCameras = new Set<string>();
    for (const c of candidates) {
      if (picked.length >= limits.max_live_streams) break;
      if (seenCameras.has(c.cameraId)) continue;
      seenCameras.add(c.cameraId);
      picked.push(c.tile);
    }
    return new Set(picked);
  }, [groups, expandedOverride, forcedLive, limits.max_live_streams, panelOpen]);

  const act = async (group: PopupGroup) => {
    const store = useMapPopupStore.getState();
    const tracking = group.latest.source === "tracking_alert";
    setBusy((b) => ({ ...b, [group.key]: true }));
    const results = await Promise.allSettled(
      group.alerts.map((a) =>
        tracking ? resolveTrackingAlert(a.alert_id) : acknowledgeAlert(a.alert_id, user?.id ?? ""),
      ),
    );
    let failed = 0;
    results.forEach((r, i) => {
      const id = group.alerts[i].alert_id;
      // 400/404 = already handled by someone else: the pop-up should go either way.
      const status = r.status === "rejected" && axios.isAxiosError(r.reason) ? r.reason.response?.status : undefined;
      if (r.status === "fulfilled" || status === 400 || status === 404 || status === 409) {
        store.removeAlert(id);
        if (!tracking) useAlertStore.getState().updateAlert(id, { status: "acknowledged" });
      } else {
        failed += 1;
      }
    });
    if (failed > 0) {
      toast.error(tracking ? "Could not resolve the alert" : "Could not acknowledge the alert");
    }
    setBusy((b) => ({ ...b, [group.key]: false }));
  };

  const actAll = async () => {
    const store = useMapPopupStore.getState();
    const ids = Object.keys(store.alerts);
    setAckingAll(true);
    try {
      const { data } = await acknowledgeAllPopups();
      ids.forEach((id) => {
        store.removeAlert(id);
        useAlertStore.getState().updateAlert(id, { status: "acknowledged" });
      });
      useMapPopupStore.setState({ total: Number(data?.failed) || 0 });
      if (data.failed > 0) toast.error(`Could not acknowledge ${data.failed} alert${data.failed === 1 ? "" : "s"}`);
      else toast.success(`Acknowledged ${data.acknowledged} alert${data.acknowledged === 1 ? "" : "s"}`);
    } catch {
      toast.error("Could not acknowledge the alerts");
    } finally {
      setAckingAll(false);
    }
  };

  // `total` can stay > 0 (e.g. server-side failures after "Ack all") while the
  // local list is already empty; rendering then would read groups[0] of [] and
  // crash the whole page. Nothing to show means nothing to render.
  if (total === 0 || groups.length === 0) return null;
  const store = useMapPopupStore.getState();

  // Hidden panel: the header alerts control (AlertsHeaderButton) reopens it.
  if (!panelOpen) return null;

  return (
    <aside
      data-testid="map-popup-panel"
      style={{
        position: "fixed",
        top: 84,
        right: 16,
        width: 380,
        maxWidth: "calc(100vw - 32px)",
        maxHeight: "calc(100vh - 110px)",
        zIndex: 1300,
        display: "flex",
        flexDirection: "column",
        background: theme.colors.surface,
        color: theme.colors.textPrimary,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 12,
        boxShadow: "0 12px 40px rgba(0,0,0,.45)",
        overflow: "hidden",
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 12px",
          borderBottom: `1px solid ${theme.colors.border}`,
        }}
      >
        <Bell size={16} color={SEVERITY_COLOR[groups[0].severity]} />
        <strong style={{ fontSize: 14 }}>Active alerts</strong>
        <span
          data-testid="map-popup-count"
          style={{
            background: SEVERITY_COLOR[groups[0].severity],
            color: "#fff",
            borderRadius: 999,
            padding: "1px 8px",
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          {total}
        </span>
        {unknownCount > 0 && (
          <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>{unknownCount} no location</span>
        )}
        <span style={{ flex: 1 }} />
        <button
          type="button"
          data-testid="map-popup-ack-all"
          title={`Acknowledge all ${total} active alerts`}
          disabled={ackingAll}
          onClick={() => void actAll()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 8px",
            borderRadius: 6,
            border: "none",
            background: theme.colors.primary,
            color: "#fff",
            fontSize: 12,
            fontWeight: 600,
            cursor: ackingAll ? "wait" : "pointer",
            opacity: ackingAll ? 0.7 : 1,
          }}
        >
          <CheckCircle2 size={14} />
          Ack all
        </button>
        <button
          type="button"
          data-testid="map-popup-all-alerts"
          title="View all alerts"
          onClick={() => navigate(user?.role === "ADMIN" ? "/admin/alerts" : "/operator/alerts")}
          style={iconButton(theme.colors.textSecondary)}
        >
          <ExternalLink size={16} />
        </button>
        <button
          type="button"
          title={audioEnabled ? "Disable alert sound" : "Enable alert sound"}
          onClick={() => store.setAudioEnabled(!audioEnabled)}
          style={iconButton(theme.colors.textSecondary)}
        >
          {audioEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
        <button
          type="button"
          title="Hide panel (alerts stay active; reopen from the header)"
          onClick={() => store.setPanelOpen(false)}
          style={iconButton(theme.colors.textSecondary)}
        >
          <Minimize2 size={16} />
        </button>
      </header>

      <div style={{ overflowY: "auto", padding: 10, display: "grid", gap: 10 }}>
        {groups.map((group, index) => {
          const expanded = isExpanded(group, index);
          const alert = group.latest;
          const color = SEVERITY_COLOR[group.severity];
          const tracking = alert.source === "tracking_alert";
          return (
            <section
              key={group.key}
              data-testid="map-popup-group"
              data-alert-id={alert.alert_id}
              style={{
                border: `1px solid ${color}`,
                borderLeftWidth: 4,
                borderRadius: 10,
                background: theme.colors.surfaceAlt,
              }}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  store.toggleExpanded(group.key, expanded);
                  store.requestFocus(group.key);
                }}
                style={{ display: "grid", gap: 4, padding: "8px 10px", cursor: "pointer" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      background: color,
                      color: "#fff",
                      borderRadius: 4,
                      padding: "1px 6px",
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    {group.severity}
                  </span>
                  <strong style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {resolveAlertTitle({
                      alert_name: alert.alert_name ?? undefined,
                      alert_type: alert.alert_type ?? undefined,
                      description: alert.description ?? undefined,
                    })}
                  </strong>
                  {group.count > 1 && (
                    <span
                      data-testid="map-popup-group-count"
                      style={{ fontSize: 12, fontWeight: 700, color }}
                    >
                      ×{group.count}
                    </span>
                  )}
                  {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: theme.colors.textSecondary }}>
                  <span>{formatTime(alert.created_at)}</span>
                  {alert.location_unknown || !alert.location ? (
                    <span
                      data-testid="location-unknown-badge"
                      style={{ display: "inline-flex", alignItems: "center", gap: 3, color: "#f59e0b" }}
                    >
                      <MapPinOff size={12} /> Location unknown
                    </span>
                  ) : (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <MapPin size={12} />
                      {alert.location.lat?.toFixed(5)}, {alert.location.lon?.toFixed(5)}
                    </span>
                  )}
                </div>
              </div>

              {expanded && (
                <div style={{ padding: "0 10px 10px", display: "grid", gap: 8 }}>
                  {alert.cameras.length === 0 ? (
                    <div
                      data-testid="no-camera-nearby"
                      style={{
                        padding: 12,
                        textAlign: "center",
                        fontSize: 12,
                        color: theme.colors.textSecondary,
                        border: `1px dashed ${theme.colors.border}`,
                        borderRadius: 8,
                      }}
                    >
                      No camera nearby
                    </div>
                  ) : (
                    alert.cameras.map((cam) => {
                      const tile = `${group.key}|${cam.camera_id}`;
                      const live = liveSet.has(tile);
                      const duplicate = !live && groups.some((g, gi) => g.key !== group.key && isExpanded(g, gi) && liveSet.has(`${g.key}|${cam.camera_id}`));
                      return (
                        <CameraTile
                          key={cam.camera_id}
                          camera={cam}
                          alertId={alert.alert_id}
                          alertSource={alert.source}
                          live={live}
                          pausedReason={live ? null : duplicate ? "duplicate" : "cap"}
                          onWatch={() => store.forceLive(cam.camera_id)}
                          onAlertClosed={(id) => store.removeAlert(id)}
                        />
                      );
                    })
                  )}
                  <button
                    type="button"
                    data-testid="map-popup-ack"
                    disabled={busy[group.key]}
                    onClick={() => void act(group)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "none",
                      background: theme.colors.primary,
                      color: "#fff",
                      fontWeight: 600,
                      cursor: busy[group.key] ? "wait" : "pointer",
                      opacity: busy[group.key] ? 0.7 : 1,
                    }}
                  >
                    <CheckCircle2 size={16} />
                    {tracking ? "Resolve" : "Acknowledge"}
                    {group.count > 1 ? ` all ${group.count}` : ""}
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </aside>
  );
}

const iconButton = (color: string): React.CSSProperties => ({
  display: "inline-flex",
  padding: 4,
  border: "none",
  background: "transparent",
  color,
  cursor: "pointer",
});
